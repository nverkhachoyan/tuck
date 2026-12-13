import { type ReactNode, useEffect, useRef, useState } from "react";
import {
	type GestureResponderEvent,
	Keyboard,
	Platform,
	StyleSheet,
	TextInput,
	type TextInputInstance,
	type TextStyle,
	View,
} from "react-native";
import { colors, radii, typography } from "@/ui/theme";
import { MAX_TEXT_SCALE, Text } from "../Text";

// The field's own border shows focus instead of the browser's blue ring.
const fieldFocusStyle =
	Platform.OS === "web"
		? ({ outlineStyle: "none" } as unknown as TextStyle)
		: null;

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
	nativeEvent: { key: string; shiftKey?: boolean };
	preventDefault?: () => void;
};

/** A number shown to one decimal at most, without a trailing zero. */
function formatNumber(value: number): string {
	const rounded = Math.round(value * 10) / 10;
	return Object.is(rounded, -0) ? "0" : String(rounded);
}

/**
 * A compact number field with a label at its start: Return or leaving it
 * commits what's typed, Escape puts the value back, and ↑ and ↓ step it by
 * 1, or 10 with Shift. A blank value shows nothing and takes no steps.
 */
export function NumberField({
	label,
	accessibilityLabel,
	value,
	unit,
	readOnly = false,
	onCommit,
}: {
	label: ReactNode;
	accessibilityLabel: string;
	value: number | null;
	unit?: string;
	readOnly?: boolean;
	onCommit: (value: number) => void;
}) {
	const inputRef = useRef<TextInputInstance>(null);
	const [draft, setDraft] = useState<string | null>(null);
	const [focused, setFocused] = useState(false);
	const draftRef = useRef<string | null>(null);
	const cancelled = useRef(false);
	const shown = value === null ? "" : formatNumber(value);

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
		const { key, shiftKey } = event.nativeEvent;
		if (key === "Escape") {
			cancelled.current = true;
			setTyped(null);
			inputRef.current?.blur();
			return;
		}
		const step = STEP_KEYS[key];
		if (!step || value === null || readOnly) return;
		event.preventDefault?.();
		setTyped(null);
		onCommit(value + step * (shiftKey ? 10 : 1));
	};

	return (
		<View
			style={[
				styles.field,
				focused && styles.focused,
				readOnly && styles.readOnly,
			]}
			// Always set: adding it on focus rebuilds the view, which drops the focus.
			onTouchStart={(event: GestureResponderEvent) => {
				if (focused) event.stopPropagation();
			}}
		>
			<Text style={styles.label} importantForAccessibility="no">
				{label}
			</Text>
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
				aria-valuenow={value ?? undefined}
				style={[styles.input, fieldFocusStyle]}
			/>
			{unit && (
				<Text style={styles.unit} importantForAccessibility="no">
					{unit}
				</Text>
			)}
		</View>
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
		borderColor: colors.border,
		backgroundColor: colors.field,
	},
	focused: {
		borderColor: colors.textPrimary,
	},
	readOnly: {
		backgroundColor: "transparent",
	},
	label: {
		...typography.caption,
		minWidth: 12,
		color: colors.textTertiary,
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
		color: colors.textTertiary,
	},
});
