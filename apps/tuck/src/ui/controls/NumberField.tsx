import { type ReactNode, useEffect, useRef, useState } from "react";
import {
	type GestureResponderEvent,
	Keyboard,
	Platform,
	type StyleProp,
	StyleSheet,
	TextInput,
	type TextInputInstance,
	type TextStyle,
	View,
	type ViewStyle,
} from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { colors, radii, typography } from "@/ui/theme";
import { handleEscapeKeyPress } from "../interaction";
import {
	isUnseenDrag,
	lateTravel,
	type Press,
	pressAfterUpdate,
	pressAt,
} from "../lateDrag";
import { MAX_TEXT_SCALE, Text } from "../Text";

// The field's own border shows focus instead of the browser's blue ring.
const fieldFocusStyle =
	Platform.OS === "web"
		? ({ outlineStyle: "none" } as unknown as TextStyle)
		: null;

const scrubUnitStyle =
	Platform.OS === "web"
		? ({ cursor: "ew-resize", userSelect: "none" } as unknown as TextStyle)
		: null;

// How far a finger moves before it scrubs.
const SCRUB_ACTIVE_PX = 6;

const STEP_KEYS: Record<string, 1 | -1 | undefined> = {
	ArrowUp: 1,
	ArrowDown: -1,
};

// iOS's decimal pad has neither a minus nor, on iPad, a Return.
const keyboard =
	Platform.OS === "ios"
		? ({ keyboardType: "numbers-and-punctuation" } as const)
		: ({ inputMode: "decimal" } as const);

let finishFocused: (() => void) | null = null;

/**
 * Commits the number being typed and leaves its field, for a touch outside it:
 * unlike a click on web, one on native leaves the focus there, and what it
 * does can close the field before it blurs.
 */
export function finishTypingNumber() {
	finishFocused?.();
}

type KeyEvent = {
	nativeEvent: {
		key: string;
		shiftKey?: boolean;
		isComposing?: boolean;
		keyCode?: number;
	};
	preventDefault?: () => void;
};

/** A number shown to one decimal at most, without a trailing zero. */
function formatNumber(value: number): string {
	const rounded = Math.round(value * 10) / 10;
	return Object.is(rounded, -0) ? "0" : String(rounded);
}

export type NumberFieldScrub = {
	onMove?: (value: number) => void;
	onEnd?: () => void;
	stepPx?: number;
	min?: number;
	max?: number;
};

/**
 * A compact number field with an optional label at its start: Return or leaving
 * it commits what's typed, Escape puts the value back, and ↑ and ↓ step it by
 * 1, or 10 with Shift. When `scrub` is set, dragging horizontally while
 * unfocused scrubs the value continuously.
 */
export function NumberField({
	label,
	accessibilityLabel,
	value,
	unit,
	readOnly = false,
	scrub,
	style,
	inputStyle,
	onCommit,
}: {
	label?: ReactNode;
	accessibilityLabel: string;
	value: number | null;
	unit?: string;
	readOnly?: boolean;
	scrub?: NumberFieldScrub;
	style?: StyleProp<ViewStyle>;
	inputStyle?: StyleProp<TextStyle>;
	onCommit: (value: number) => void;
}) {
	const inputRef = useRef<TextInputInstance>(null);
	const [draft, setDraft] = useState<string | null>(null);
	const [scrubbed, setScrubbed] = useState<number | null>(null);
	const [focused, setFocused] = useState(false);
	const draftRef = useRef<string | null>(null);
	const cancelled = useRef(false);
	const scrubState = useRef<{
		start: number;
		last: number;
		late: number;
	} | null>(null);
	const press = useRef<Press | null>(null);
	const scrubProps = useRef({ value, scrub, onCommit });
	scrubProps.current = { value, scrub, onCommit };
	const displayValue = scrubbed ?? value;
	const shown = displayValue === null ? "" : formatNumber(displayValue);

	useEffect(
		() => () => {
			if (scrubState.current) {
				scrubState.current = null;
				scrubProps.current.scrub?.onEnd?.();
			}
		},
		[],
	);

	const scrubBy = (translationX: number) => {
		const state = scrubState.current;
		const cfg = scrubProps.current.scrub;
		if (!state || !cfg) return;
		const stepPx = cfg.stepPx ?? 2;
		const raw = state.start + Math.round((translationX + state.late) / stepPx);
		const min = cfg.min ?? -Infinity;
		const max = cfg.max ?? Infinity;
		const next = Math.min(max, Math.max(min, raw));
		if (next === state.last) return;
		state.last = next;
		setScrubbed(next);
		cfg.onMove?.(next);
	};
	const scrubGesture = usePanGesture({
		runOnJS: true,
		enabled: Boolean(scrub) && !focused && !readOnly && value !== null,
		activeOffsetX: [-SCRUB_ACTIVE_PX, SCRUB_ACTIVE_PX],
		failOffsetY: [-12, 12],
		onTouchesDown: (event) => {
			if (event.numberOfTouches > 1) press.current = null;
		},
		onBegin: (event) => {
			press.current = pressAt(event);
		},
		onActivate: (event) => {
			const current = scrubProps.current.value;
			if (current === null) return;
			scrubState.current = {
				start: current,
				last: current,
				late: lateTravel(press.current, event, SCRUB_ACTIVE_PX).x,
			};
		},
		onUpdate: (event) => {
			press.current = pressAfterUpdate(press.current);
			scrubBy(event.translationX);
		},
		onDeactivate: (event) => {
			if (isUnseenDrag(press.current, event)) scrubBy(event.translationX);
		},
		onFinalize: () => {
			const state = scrubState.current;
			if (!state) return;
			scrubState.current = null;
			setScrubbed(null);
			if (state.last !== state.start) {
				const { onCommit } = scrubProps.current;
				// Another drag can start before this one's commit renders.
				scrubProps.current = { ...scrubProps.current, value: state.last };
				onCommit(state.last);
			}
			scrubProps.current.scrub?.onEnd?.();
		},
	});

	// Hiding the keyboard leaves the focus, but is how typing can end.
	useEffect(() => {
		if (!focused || Platform.OS === "web") return;
		const hidden = Keyboard.addListener("keyboardDidHide", () =>
			inputRef.current?.blur(),
		);
		return () => hidden.remove();
	}, [focused]);

	const setTyped = (next: string | null) => {
		draftRef.current = next;
		setDraft(next);
	};
	const commit = () => {
		const typed = draftRef.current;
		if (typed === null || typed.trim() === "" || typed === shown) return;
		const parsed = Number(typed.replace(",", "."));
		if (Number.isFinite(parsed)) onCommit(parsed);
	};
	useEffect(() => {
		if (!focused) return;
		const finish = () => {
			commit();
			setTyped(null);
			inputRef.current?.blur();
		};
		finishFocused = finish;
		return () => {
			if (finishFocused === finish) finishFocused = null;
		};
	});
	const onKeyPress = (event: KeyEvent) => {
		if (
			handleEscapeKeyPress(event, () => {
				cancelled.current = true;
				setTyped(null);
				inputRef.current?.blur();
			})
		) {
			return;
		}
		const { key, shiftKey } = event.nativeEvent;
		const step = STEP_KEYS[key];
		if (!step || value === null || readOnly) return;
		event.preventDefault?.();
		setTyped(null);
		onCommit(value + step * (shiftKey ? 10 : 1));
	};

	const field = (
		<View
			style={[
				styles.field,
				focused && styles.focused,
				readOnly && styles.readOnly,
				style,
			]}
			// Always set: adding it on focus rebuilds the view, which drops the focus.
			onTouchStart={(event: GestureResponderEvent) => {
				if (focused) event.stopPropagation();
			}}
		>
			{label !== undefined && label !== null && (
				<Text style={styles.label} importantForAccessibility="no">
					{label}
				</Text>
			)}
			<TextInput
				ref={inputRef}
				maxFontSizeMultiplier={MAX_TEXT_SCALE}
				value={draft ?? shown}
				editable={!readOnly}
				onFocus={() => {
					setFocused(true);
					setTyped(shown);
				}}
				onChangeText={setTyped}
				onSubmitEditing={() => {
					commit();
					setTyped(null);
				}}
				onBlur={() => {
					setFocused(false);
					if (!cancelled.current) commit();
					cancelled.current = false;
					setTyped(null);
				}}
				onKeyPress={onKeyPress}
				selectTextOnFocus
				{...keyboard}
				returnKeyType="done"
				autoCorrect={false}
				accessibilityLabel={accessibilityLabel}
				aria-valuenow={displayValue ?? undefined}
				style={[styles.input, inputStyle, fieldFocusStyle]}
			/>
			{unit && (
				<Text
					style={[styles.unit, scrub && !focused && scrubUnitStyle]}
					importantForAccessibility="no"
				>
					{unit}
				</Text>
			)}
		</View>
	);

	return scrub ? (
		<GestureDetector gesture={scrubGesture}>{field}</GestureDetector>
	) : (
		field
	);
}

const styles = StyleSheet.create({
	field: {
		flex: 1,
		height: 30,
		flexDirection: "row",
		alignItems: "center",
		gap: 6,
		paddingHorizontal: 8,
		borderRadius: radii.small,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
		backgroundColor: colors.field,
	},
	focused: {
		borderColor: colors.textPrimary,
	},
	readOnly: {
		backgroundColor: "transparent",
		borderColor: "transparent",
	},
	label: {
		...typography.caption,
		minWidth: 12,
		color: colors.textSecondary,
	},
	input: {
		...typography.numeral,
		flex: 1,
		minWidth: 0,
		height: "100%",
		// Android pads a TextInput vertically, which cuts the text at this height.
		paddingVertical: 0,
		paddingHorizontal: 0,
		color: colors.textPrimary,
	},
	unit: {
		...typography.caption,
		color: colors.textSecondary,
	},
});
