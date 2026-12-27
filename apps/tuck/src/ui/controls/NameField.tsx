import type { RefObject } from "react";
import { useEffect, useRef, useState } from "react";
import {
	Keyboard,
	Platform,
	type StyleProp,
	StyleSheet,
	TextInput,
	type TextInputInstance,
	type TextStyle,
} from "react-native";
import { colors, radii, typography } from "@/ui/theme";
import { handleEscapeKeyPress } from "../interaction";
import { MAX_TEXT_SCALE } from "../Text";

// The field's own border shows focus instead of the browser's blue ring.
const fieldFocusStyle =
	Platform.OS === "web"
		? ({ outlineStyle: "none" } as unknown as TextStyle)
		: null;

// Leaving the field, or Return, renames it, and Escape puts the name back.
export function NameField({
	inputRef,
	label,
	accessibilityLabel,
	maxLength,
	normalize,
	disabled = false,
	autoFocus = false,
	style,
	onRename,
	onDone,
}: {
	inputRef: RefObject<TextInputInstance | null>;
	label: string;
	accessibilityLabel: string;
	maxLength: number;
	normalize: (text: string) => string | null;
	disabled?: boolean;
	autoFocus?: boolean;
	style?: StyleProp<TextStyle>;
	onRename: (name: string) => void;
	onDone: () => void;
}) {
	const [draft, setDraft] = useState<string | null>(null);
	const [focused, setFocused] = useState(false);
	const draftRef = useRef<string | null>(null);
	const cancelled = useRef(false);
	const labelRef = useRef(label);
	labelRef.current = label;
	const onRenameRef = useRef(onRename);
	onRenameRef.current = onRename;
	const normalizeRef = useRef(normalize);
	normalizeRef.current = normalize;

	useEffect(() => {
		if (!autoFocus) return;
		const frame = requestAnimationFrame(() => {
			const node = inputRef.current;
			if (!node) return;
			node.focus();
			if (Platform.OS === "web") {
				(node as unknown as HTMLInputElement).setSelectionRange?.(
					0,
					labelRef.current.length,
				);
			}
		});
		return () => cancelAnimationFrame(frame);
	}, [autoFocus, inputRef]);

	// Commits an unblurred edit if the field unmounts without blurring.
	useEffect(() => {
		return () => {
			const typed = draftRef.current;
			draftRef.current = null;
			if (cancelled.current) return;
			if (typed !== null && normalizeRef.current(typed) !== labelRef.current) {
				onRenameRef.current(typed);
			}
		};
	}, []);

	// Android's Back hides the keyboard but leaves the focus.
	useEffect(() => {
		if (!focused || Platform.OS === "web") return;
		const hidden = Keyboard.addListener("keyboardDidHide", () =>
			inputRef.current?.blur(),
		);
		return () => hidden.remove();
	}, [focused, inputRef]);

	const finish = () => {
		const typed = draftRef.current;
		draftRef.current = null;
		setDraft(null);
		setFocused(false);
		onDone();
		if (cancelled.current) {
			cancelled.current = false;
			return;
		}
		if (typed !== null && normalize(typed) !== label) onRename(typed);
	};

	return (
		<TextInput
			ref={inputRef}
			maxFontSizeMultiplier={MAX_TEXT_SCALE}
			value={draft ?? label}
			editable={!disabled}
			hitSlop={8}
			onFocus={() => {
				setFocused(true);
				draftRef.current = label;
				setDraft(label);
				if (Platform.OS !== "web") {
					inputRef.current?.setSelection(0, label.length);
				} else {
					(
						inputRef.current as unknown as HTMLInputElement | null
					)?.setSelectionRange?.(0, label.length);
				}
			}}
			onChangeText={(next) => {
				draftRef.current = next;
				setDraft(next);
			}}
			onSubmitEditing={() => inputRef.current?.blur()}
			onBlur={finish}
			onKeyPress={(event) => {
				handleEscapeKeyPress(event, () => {
					cancelled.current = true;
					inputRef.current?.blur();
				});
			}}
			// On iOS a focus from the mount effect can come before the field can
			// take it; web focuses only from the effect (its `onFocus` would be lost).
			autoFocus={Platform.OS !== "web" && autoFocus}
			selectTextOnFocus
			maxLength={maxLength}
			returnKeyType="done"
			autoCorrect={false}
			accessibilityLabel={accessibilityLabel}
			style={[
				styles.label,
				styles.nameField,
				style,
				focused && styles.nameFieldFocused,
				fieldFocusStyle,
			]}
		/>
	);
}

const styles = StyleSheet.create({
	label: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	nameField: {
		height: 30,
		marginHorizontal: -2,
		paddingHorizontal: 8,
		// Android pads a TextInput vertically, which cuts the text at this height.
		paddingVertical: 0,
		borderRadius: radii.small,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: "transparent",
		backgroundColor: colors.field,
	},
	nameFieldFocused: {
		borderWidth: 2,
		borderColor: colors.textPrimary,
		paddingHorizontal: 7,
	},
});
