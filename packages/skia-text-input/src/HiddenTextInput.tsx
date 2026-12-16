import {
	type Ref,
	useCallback,
	useEffect,
	useImperativeHandle,
	useLayoutEffect,
	useRef,
} from "react";
import {
	BackHandler,
	findNodeHandle,
	Keyboard,
	type KeyboardTypeOptions,
	Platform,
	type ReturnKeyTypeOptions,
	type StyleProp,
	StyleSheet,
	type SubmitBehavior,
	TextInput,
	type TextInputInstance,
	type TextInputProps,
	type TextStyle,
	UIManager,
	View,
	type ViewStyle,
} from "react-native";
import type { CaretLayout } from "./caretLayout.ts";
import {
	leaveGraphemes,
	type PendingSelectionSync,
	resolvePendingSelectionSync,
	stripNewlinesWithSelection,
} from "./hiddenInputState.ts";
import { type NavigationPlatform, navigateSelection } from "./navigation.ts";
import {
	clampSelection,
	type SelectionDirection,
	selectionsEqual,
	type TextSelection,
} from "./selection.ts";

export type CompositionRange = {
	start: number;
	end: number;
	text: string;
};

export type HiddenTextInputHandle = {
	focus: () => void;
	blur: () => void;
	select: (selection: TextSelection) => void;
	selectAll: () => void;
	applyEdit: (text: string, selection: TextSelection) => void;
	isFocused: () => boolean;
	getSelection: () => TextSelection;
};

export type HiddenTextInputProps = {
	ref?: Ref<HiddenTextInputHandle>;
	value: string;
	initialSelection?: TextSelection;
	onChangeText: (text: string) => void;
	onSelectionChange: (selection: TextSelection) => void;
	onFocusChange?: (focused: boolean) => void;
	onCompositionChange?: (composition: CompositionRange | null) => void;
	onDone?: () => void;
	onSubmitEditing?: () => void;
	layout?: CaretLayout | null;
	autoFocus?: boolean;
	multiline?: boolean;
	editable?: boolean;
	readOnly?: boolean;
	maxLength?: number;
	returnKeyType?: ReturnKeyTypeOptions;
	submitBehavior?: SubmitBehavior;
	autoCorrect?: boolean;
	autoCapitalize?: "none" | "sentences" | "words" | "characters";
	autoComplete?: TextInputProps["autoComplete"];
	spellCheck?: boolean;
	keyboardType?: KeyboardTypeOptions;
	keyboardAppearance?: "default" | "light" | "dark";
	accessibilityLabel?: string;
	style?: StyleProp<ViewStyle>;
};

// Wait past a React commit (including async clipboard/permission promises on iOS)
// before reverting `liveValueRef` and `pendingSyncRef` for an ignored edit.
const STALE_RESET_MS = 150;

const webPlatform: NavigationPlatform =
	Platform.OS === "web" &&
	typeof navigator !== "undefined" &&
	/Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent)
		? "mac"
		: "other";

/**
 * Hidden native/DOM input that owns keyboard entry, autocorrect, IME, undo,
 * and clipboard while Skia renders the text, caret, and selection. Selection
 * stays uncontrolled so React never fights native typing or composition.
 */
export function HiddenTextInput({
	ref,
	value,
	initialSelection,
	onChangeText,
	onSelectionChange,
	onFocusChange,
	onCompositionChange,
	onDone,
	onSubmitEditing,
	layout = null,
	autoFocus = true,
	multiline = true,
	editable = true,
	readOnly = false,
	maxLength,
	returnKeyType,
	submitBehavior,
	autoCorrect,
	autoCapitalize,
	autoComplete,
	spellCheck,
	keyboardType,
	keyboardAppearance,
	accessibilityLabel = "Text",
	style,
}: HiddenTextInputProps) {
	const isEditable = editable && !readOnly;
	const input = useRef<TextInputInstance>(null);
	const placed = useRef(false);
	const focusedRef = useRef(false);
	const composingRef = useRef(false);
	const compositionStartRef = useRef(0);
	const preferredXRef = useRef<number | null>(null);
	const fallbackInitial: TextSelection = initialSelection ?? {
		start: value.length,
		end: value.length,
	};
	const selectionRef = useRef<TextSelection>(
		clampSelection(fallbackInitial, value),
	);
	// Updated synchronously on text entry so same-tick `onSelectionChange`
	// never clamps the new caret index to the previous render's `value.length`.
	const liveValueRef = useRef(value);
	// Android's last selection as it reported it, and the text it was in.
	const nativeRef = useRef({ text: value, selection: selectionRef.current });
	const pendingSyncRef = useRef<PendingSelectionSync | null>(null);
	const changeSeqRef = useRef(0);
	const staleResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

	const latest = useRef({
		value,
		layout,
		multiline,
		isEditable,
		initialSelection: fallbackInitial,
		onChangeText,
		onSelectionChange,
		onFocusChange,
		onCompositionChange,
		onDone,
		onSubmitEditing,
		submitBehavior,
	});
	useLayoutEffect(() => {
		latest.current = {
			value,
			layout,
			multiline,
			isEditable,
			initialSelection: fallbackInitial,
			onChangeText,
			onSelectionChange,
			onFocusChange,
			onCompositionChange,
			onDone,
			onSubmitEditing,
			submitBehavior,
		};
	});

	// Re-sync live value and apply any deferred programmatic selection after React
	// commits the updated `value` to the underlying native/DOM input.
	useLayoutEffect(() => {
		changeSeqRef.current++;
		if (staleResetTimerRef.current !== null) {
			clearTimeout(staleResetTimerRef.current);
			staleResetTimerRef.current = null;
		}
		liveValueRef.current = value;
		const pending = pendingSyncRef.current;
		if (!pending) return;
		pendingSyncRef.current = null;
		const resolved = resolvePendingSelectionSync(pending, value);
		if (input.current && !composingRef.current) {
			setInputSelection(input.current, resolved);
		}
		if (!selectionsEqual(selectionRef.current, resolved)) {
			selectionRef.current = resolved;
			latest.current.onSelectionChange(resolved);
		}
	}, [value]);

	useEffect(
		() => () => {
			if (staleResetTimerRef.current !== null) {
				clearTimeout(staleResetTimerRef.current);
				staleResetTimerRef.current = null;
			}
		},
		[],
	);

	// Reverts `liveValueRef` if the controlled parent ignores `onChangeText` without re-rendering.
	const scheduleStaleReset = useCallback((seq: number) => {
		if (staleResetTimerRef.current !== null) {
			clearTimeout(staleResetTimerRef.current);
		}
		staleResetTimerRef.current = setTimeout(() => {
			staleResetTimerRef.current = null;
			if (changeSeqRef.current !== seq) return;
			pendingSyncRef.current = null;
			liveValueRef.current = latest.current.value;
			const clamped = clampSelection(
				selectionRef.current,
				liveValueRef.current,
			);
			if (!selectionsEqual(selectionRef.current, clamped)) {
				selectionRef.current = clamped;
				latest.current.onSelectionChange(clamped);
			}
		}, STALE_RESET_MS);
	}, []);

	const reportSelection = useCallback((next: TextSelection) => {
		const clamped = clampSelection(next, liveValueRef.current);
		if (selectionsEqual(selectionRef.current, clamped)) return;
		selectionRef.current = clamped;
		latest.current.onSelectionChange(clamped);
	}, []);

	const reportFocus = useCallback((focused: boolean) => {
		if (focusedRef.current === focused) return;
		focusedRef.current = focused;
		latest.current.onFocusChange?.(focused);
	}, []);

	const place = useCallback(
		(selection: TextSelection, keepPreferredX = false) => {
			placed.current = true;
			if (!keepPreferredX) preferredXRef.current = null;
			const clamped = clampSelection(selection, liveValueRef.current);
			if (input.current && !composingRef.current) {
				setInputSelection(input.current, clamped);
			}
			// iOS skips `onSelectionChange` after programmatic `setSelection`, so report directly.
			if (!selectionsEqual(selectionRef.current, clamped)) {
				selectionRef.current = clamped;
				latest.current.onSelectionChange(clamped);
			}
		},
		[],
	);

	const applyEdit = useCallback(
		(nextText: string, nextSelection: TextSelection) => {
			placed.current = true;
			preferredXRef.current = null;
			const normalized = latest.current.multiline
				? nextText
				: nextText.replace(/\r?\n/g, "");
			const clamped = clampSelection(nextSelection, normalized);
			if (normalized === latest.current.value) {
				place(clamped);
				return;
			}
			const seq = ++changeSeqRef.current;
			pendingSyncRef.current = {
				expectedValue: normalized,
				selection: clamped,
			};
			liveValueRef.current = normalized;
			if (!selectionsEqual(selectionRef.current, clamped)) {
				selectionRef.current = clamped;
				latest.current.onSelectionChange(clamped);
			}
			latest.current.onChangeText(normalized);
			if (changeSeqRef.current === seq) scheduleStaleReset(seq);
		},
		[place, scheduleStaleReset],
	);

	useImperativeHandle(
		ref,
		() => ({
			focus: () => {
				input.current?.focus();
				if (focusedRef.current) showKeyboard(input.current);
			},
			blur: () => input.current?.blur(),
			select: (selection) => {
				// Mark placed before `focus()` so synchronous web `onFocus` doesn't jump to `initialSelection`.
				placed.current = true;
				if (input.current && !focusedRef.current) input.current.focus();
				place(selection);
			},
			selectAll: () => {
				placed.current = true;
				if (input.current && !focusedRef.current) input.current.focus();
				const len = liveValueRef.current.length;
				place({
					start: 0,
					end: len,
					direction: len > 0 ? "forward" : "none",
				});
			},
			applyEdit,
			isFocused: () => focusedRef.current,
			getSelection: () => selectionRef.current,
		}),
		[place, applyEdit],
	);

	// Mount effect instead of RN's `autoFocus` prop: on web, React's `autoFocus`
	// fires before `onFocus` can place `initialSelection`.
	useEffect(() => {
		if (autoFocus) input.current?.focus();
	}, [autoFocus]);

	// Web IME composition lifecycle: report marked text range and prevent
	// programmatic selection updates or shortcut keys from aborting composition.
	useEffect(() => {
		// Re-attach when `multiline` swaps `<textarea>` and `<input>` on web.
		void multiline;
		if (Platform.OS !== "web") return;
		const node = input.current as unknown as
			| HTMLTextAreaElement
			| HTMLInputElement
			| null;
		if (!node || typeof node.addEventListener !== "function") return;

		const handleCompositionStart = () => {
			composingRef.current = true;
			compositionStartRef.current =
				node.selectionStart ?? selectionRef.current.start;
		};
		const handleCompositionUpdate = (event: Event) => {
			const data = (event as CompositionEvent).data ?? "";
			const start = compositionStartRef.current;
			latest.current.onCompositionChange?.({
				start,
				end: start + data.length,
				text: data,
			});
		};
		const handleCompositionEnd = () => {
			composingRef.current = false;
			latest.current.onCompositionChange?.(null);
		};

		node.addEventListener("compositionstart", handleCompositionStart);
		node.addEventListener("compositionupdate", handleCompositionUpdate);
		node.addEventListener("compositionend", handleCompositionEnd);
		return () => {
			node.removeEventListener("compositionstart", handleCompositionStart);
			node.removeEventListener("compositionupdate", handleCompositionUpdate);
			node.removeEventListener("compositionend", handleCompositionEnd);
			if (composingRef.current) {
				composingRef.current = false;
				latest.current.onCompositionChange?.(null);
			}
		};
	}, [multiline]);

	// Android hardware back finishes editing only while this input owns focus.
	const hasDone = Boolean(onDone);
	useEffect(() => {
		if (Platform.OS !== "android" || !hasDone) return;
		const subscription = BackHandler.addEventListener(
			"hardwareBackPress",
			() => {
				if (!focusedRef.current) return false;
				latest.current.onDone?.();
				return true;
			},
		);
		return () => subscription.remove();
	}, [hasDone]);

	const handleChangeText = useCallback(
		(nextText: string) => {
			preferredXRef.current = null;
			const seq = ++changeSeqRef.current;
			if (Platform.OS === "web" && input.current) {
				const node = input.current as unknown as
					| HTMLTextAreaElement
					| HTMLInputElement;
				const rawStart = node.selectionStart;
				const rawEnd = node.selectionEnd;
				const needsStrip = !latest.current.multiline && /\r?\n/.test(nextText);
				const stripped = needsStrip
					? stripNewlinesWithSelection(
							nextText,
							rawStart ?? nextText.length,
							rawEnd ?? nextText.length,
						)
					: null;
				const normalized = stripped ? stripped.text : nextText;
				liveValueRef.current = normalized;

				let nextSel: TextSelection | null = null;
				if (rawStart !== null && rawEnd !== null) {
					const start = stripped ? stripped.start : rawStart;
					const end = stripped ? stripped.end : rawEnd;
					const domDir = node.selectionDirection;
					const direction: SelectionDirection | undefined =
						domDir === "forward" || domDir === "backward" || domDir === "none"
							? start === end
								? "none"
								: domDir
							: undefined;
					nextSel = {
						start,
						end,
						...(direction !== undefined ? { direction } : {}),
					};
				}
				if (needsStrip && nextSel) {
					if (normalized !== latest.current.value) {
						pendingSyncRef.current = {
							expectedValue: normalized,
							selection: nextSel,
						};
					} else {
						const clamped = clampSelection(nextSel, normalized);
						queueMicrotask(() => {
							if (input.current && !composingRef.current) {
								setInputSelection(input.current, clamped);
							}
						});
					}
				}
				latest.current.onChangeText(normalized);
				if (changeSeqRef.current === seq) scheduleStaleReset(seq);
				// On web, `<textarea>` already holds the updated caret on `input`; emit
				// selection in the same React batch so the trailing `select` event is a no-op.
				if (nextSel) reportSelection(nextSel);
				return;
			}
			const normalized = latest.current.multiline
				? nextText
				: nextText.replace(/\r?\n/g, "");
			liveValueRef.current = normalized;
			latest.current.onChangeText(normalized);
			if (changeSeqRef.current === seq) scheduleStaleReset(seq);
		},
		[reportSelection, scheduleStaleReset],
	);

	const handleSelectionChange = useCallback(
		(event: {
			nativeEvent: { selection: { start: number; end: number } };
			target?: unknown;
		}) => {
			const { start, end } = event.nativeEvent.selection;
			if (Platform.OS === "android") {
				const last = nativeRef.current;
				const text = liveValueRef.current;
				nativeRef.current = { text, selection: { start, end } };
				// Typing can rightly leave the caret inside a grapheme, so only moves count.
				const settled =
					last.text === text
						? leaveGraphemes(text, last.selection, { start, end })
						: null;
				if (settled) {
					place(settled);
					return;
				}
			}
			let direction: SelectionDirection | undefined;
			if (Platform.OS === "web") {
				const domDir = (
					event.target as
						| { selectionDirection?: SelectionDirection }
						| undefined
				)?.selectionDirection;
				if (
					domDir === "forward" ||
					domDir === "backward" ||
					domDir === "none"
				) {
					direction = start === end ? "none" : domDir;
				}
			}
			const prev = selectionRef.current;
			const sameRange =
				prev.start === start &&
				prev.end === end &&
				(direction === undefined || (prev.direction ?? "none") === direction);
			const next: TextSelection = {
				start,
				end,
				...(direction !== undefined ? { direction } : {}),
				...(sameRange && prev.affinity ? { affinity: prev.affinity } : {}),
			};
			if (!sameRange) preferredXRef.current = null;
			reportSelection(next);
		},
		[place, reportSelection],
	);

	const handleKeyPress = useCallback(
		(event: {
			defaultPrevented?: boolean;
			preventDefault: () => void;
			nativeEvent: {
				key: string;
				shiftKey?: boolean;
				altKey?: boolean;
				ctrlKey?: boolean;
				metaKey?: boolean;
				isComposing?: boolean;
				keyCode?: number;
			};
		}) => {
			const native = event.nativeEvent;
			if (
				composingRef.current ||
				native.isComposing ||
				native.keyCode === 229
			) {
				return;
			}

			const { key, shiftKey, altKey, ctrlKey, metaKey } = native;
			if (key === "Escape") {
				if (!event.defaultPrevented && latest.current.onDone) {
					event.preventDefault();
					latest.current.onDone();
				}
				return;
			}

			if (key === "Enter") {
				if (latest.current.multiline) {
					if (
						(metaKey || ctrlKey) &&
						!shiftKey &&
						!altKey &&
						latest.current.onDone
					) {
						event.preventDefault();
						latest.current.onDone();
						return;
					}
					const behavior = latest.current.submitBehavior;
					if (
						Platform.OS === "web" &&
						!shiftKey &&
						!altKey &&
						!metaKey &&
						!ctrlKey &&
						(behavior === "submit" || behavior === "blurAndSubmit")
					) {
						event.preventDefault();
						latest.current.onSubmitEditing?.();
						if (behavior !== "submit") {
							if (latest.current.onDone) latest.current.onDone();
							else input.current?.blur();
						}
					}
					return;
				}
				// Native single-line Return fires `<TextInput onSubmitEditing>` directly.
				if (Platform.OS === "web") {
					event.preventDefault();
					latest.current.onSubmitEditing?.();
					if (latest.current.submitBehavior !== "submit") {
						if (latest.current.onDone) latest.current.onDone();
						else input.current?.blur();
					}
				}
				return;
			}

			const isNavKey =
				key === "ArrowLeft" ||
				key === "ArrowRight" ||
				key === "ArrowUp" ||
				key === "ArrowDown" ||
				key === "Home" ||
				key === "End" ||
				((metaKey || ctrlKey) && key.toLowerCase() === "a");
			if (!isNavKey) return;

			// Visual-line & grapheme-safe keyboard navigation when layout is available (or Select All).
			const res = navigateSelection(
				liveValueRef.current,
				{
					selection: selectionRef.current,
					preferredX: preferredXRef.current,
				},
				{ key, shiftKey, altKey, ctrlKey, metaKey },
				latest.current.layout,
				webPlatform,
			);
			if (res.handled) {
				event.preventDefault();
				preferredXRef.current = res.preferredX;
				place(res.selection, res.preferredX !== null);
			}
		},
		[place],
	);

	return (
		<View style={[styles.field, style]}>
			<TextInput
				ref={input}
				value={value}
				caretHidden
				selectionColor="transparent"
				onChangeText={handleChangeText}
				onSelectionChange={handleSelectionChange}
				onFocus={() => {
					reportFocus(true);
					showKeyboard(input.current);
					if (!placed.current) place(latest.current.initialSelection);
				}}
				onBlur={() => reportFocus(false)}
				onKeyPress={handleKeyPress}
				onSubmitEditing={
					Platform.OS !== "web" &&
					(!multiline ||
						submitBehavior === "submit" ||
						submitBehavior === "blurAndSubmit")
						? () => {
								latest.current.onSubmitEditing?.();
								if (latest.current.submitBehavior !== "submit") {
									if (latest.current.onDone) latest.current.onDone();
									else input.current?.blur();
								}
							}
						: undefined
				}
				multiline={multiline}
				editable={isEditable}
				readOnly={!isEditable}
				maxLength={maxLength}
				returnKeyType={returnKeyType}
				submitBehavior={submitBehavior}
				autoCorrect={autoCorrect}
				autoCapitalize={autoCapitalize}
				autoComplete={autoComplete}
				spellCheck={spellCheck}
				keyboardType={keyboardType}
				keyboardAppearance={keyboardAppearance}
				accessibilityLabel={accessibilityLabel}
				style={[styles.input, multiline && styles.multilineWeb]}
			/>
		</View>
	);
}

// Android keeps the input focused when Back hides its keyboard, and drops the
// keyboard asked for while the input is still being laid out. `focus()` skips an
// input that has focus, so this sends the native command itself.
function showKeyboard(input: TextInputInstance | null) {
	if (Platform.OS !== "android" || Keyboard.isVisible()) return;
	const node = findNodeHandle(input);
	if (!node) return;
	// React Native's types miss that commands go by name.
	const command = "focus" as unknown as number;
	UIManager.dispatchViewManagerCommand(node, command, []);
}

// React Native Web exposes the DOM `<textarea>`/`<input>`, which takes `setSelectionRange` with direction.
function setInputSelection(
	input: TextInputInstance,
	{ start, end, direction }: TextSelection,
) {
	if (Platform.OS === "web") {
		const node = input as unknown as HTMLTextAreaElement | HTMLInputElement;
		try {
			node.setSelectionRange(
				start,
				end,
				start === end ? "none" : (direction ?? "none"),
			);
		} catch {
			// Input types like `email` or `number` may reject `setSelectionRange`.
		}
	} else if (Platform.OS === "android" && direction === "backward") {
		// Android moves the second edge with Shift+arrow.
		input.setSelection(end, start);
	} else {
		input.setSelection(start, end);
	}
}

const styles = StyleSheet.create({
	field: {
		position: "absolute",
		top: 0,
		left: 0,
		right: 0,
		height: 44,
		overflow: "hidden",
		pointerEvents: "none",
	},
	// At least 16px prevents iOS Safari from auto-zooming on focus.
	input: {
		position: "absolute",
		top: 0,
		left: 0,
		right: 0,
		bottom: 0,
		opacity: 0,
		fontSize: 16,
		pointerEvents: "none",
	},
	multilineWeb: Platform.select({
		web: { whiteSpace: "pre", overflow: "hidden" } as unknown as TextStyle,
		default: {},
	}),
});
