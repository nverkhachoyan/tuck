import createIconSet from "@expo/vector-icons/createIconSet";
import { View } from "react-native";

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

const HEIGHT = 48;
const WIDTH = (HEIGHT * 36) / 52;

type PenGlyphProps = { ink: string } & (
	| { icon: keyof typeof TIP; color: string }
	| { icon: "eraser" | "strokeEraser"; color?: undefined }
);

/** A pen or eraser standing tip up, its tip filled with `color`. */
export function PenGlyph({ ink, icon, color }: PenGlyphProps) {
	return (
		<View style={{ width: WIDTH, height: HEIGHT }}>
			{color !== undefined && (
				<TipIcon name={icon} size={HEIGHT} color={color} style={layer} />
			)}
			<InkIcon name={icon} size={HEIGHT} color={ink} style={layer} />
		</View>
	);
}

const layer = {
	position: "absolute",
	top: 0,
	left: 0,
	width: WIDTH,
	height: HEIGHT,
	lineHeight: HEIGHT,
	includeFontPadding: false,
} as const;
