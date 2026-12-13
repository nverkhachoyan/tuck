import { useState } from "react";
import { StyleSheet, TextInput } from "react-native";
import { MAX_TEXT_SCALE } from "../Text";
import { colors, radii, typography } from "../theme";
import { parseTypedHex } from "./hsv";

export function HexField({
	color,
	onPick,
}: {
	color: string;
	onPick: (hex: string) => void;
}) {
	const [typed, setTyped] = useState<string | null>(null);
	const pick = () => {
		if (typed === null) return;
		const hex = parseTypedHex(typed);
		if (hex && hex !== color) onPick(hex);
		setTyped(null);
	};
	return (
		<TextInput
			maxFontSizeMultiplier={MAX_TEXT_SCALE}
			value={typed ?? color}
			onChangeText={setTyped}
			onSubmitEditing={pick}
			onBlur={pick}
			selectTextOnFocus
			autoCapitalize="characters"
			autoCorrect={false}
			spellCheck={false}
			maxLength={7}
			accessibilityLabel="Hex color"
			style={styles.hex}
		/>
	);
}

const styles = StyleSheet.create({
	hex: {
		...typography.numeral,
		width: 84,
		height: 30,
		paddingHorizontal: 8,
		borderRadius: radii.small,
		backgroundColor: colors.surfaceHover,
		color: colors.textPrimary,
		textAlign: "center",
	},
});
