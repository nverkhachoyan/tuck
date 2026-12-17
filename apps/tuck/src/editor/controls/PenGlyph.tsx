import createIconSet from "@expo/vector-icons/createIconSet";
import { View } from "react-native";
import type { ToolPenGlyph } from "./toolList";

// Drawn by `scripts/build-pen-icons.py`, each tip's fill apart from its ink.
const INK = {
	pen: 0xe001,
	marker: 0xe002,
	ink: 0xe003,
	neon: 0xe004,
	eraser: 0xe005,
	strokeEraser: 0xe006,
};
const TIP = {
	pen: 0xe011,
	marker: 0xe012,
	ink: 0xe013,
	neon: 0xe014,
};

const source = require("../../../assets/fonts/PenIcons.ttf");
const InkIcon = createIconSet(INK, "TuckPenIcons", source);
const TipIcon = createIconSet(TIP, "TuckPenIcons", source);

export function preloadPenIcons() {
	if (typeof window === "undefined") return;
	void InkIcon.loadFont().catch(() => {});
}

const DEFAULT_HEIGHT = 60;
const ASPECT = 36 / 52;

type PenGlyphProps = { ink: string; size?: number } & ToolPenGlyph;

/** A pen or eraser standing tip up, its tip filled with `color`. */
export function PenGlyph({
	ink,
	icon,
	color,
	size = DEFAULT_HEIGHT,
}: PenGlyphProps) {
	const height = size;
	const width = Math.round(height * ASPECT * 2) / 2;
	const layer = {
		position: "absolute" as const,
		top: 0,
		left: 0,
		width,
		height,
		lineHeight: height,
		includeFontPadding: false,
	};
	return (
		<View style={{ width, height }}>
			{color !== undefined && (
				<TipIcon name={icon} size={height} color={color} style={layer} />
			)}
			<InkIcon name={icon} size={height} color={ink} style={layer} />
		</View>
	);
}
