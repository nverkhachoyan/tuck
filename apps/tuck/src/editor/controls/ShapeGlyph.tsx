import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Platform, type TextStyle } from "react-native";
import { contrastRatio } from "@/ui/color/color";
import { colors } from "@/ui/theme";
import type { ShapeKind } from "../layers/shape/shape";
import { SHAPE_ICONS } from "./shapeIcons";

// Below this contrast against the surface, a thin outline halo keeps light
// colors (White, Yellow on Day) and dark colors (Black on Night or armed dark
// tiles) legible without adding heavy outlines to saturated colors.
const MIN_CONTRAST = 1.95;

function haloStyle(ink: string): TextStyle {
	const isDarkInk =
		contrastRatio(ink, "#000000") < contrastRatio(ink, "#FFFFFF");
	const halo = isDarkInk
		? "rgba(24, 25, 26, 0.55)"
		: "rgba(255, 255, 255, 0.58)";
	if (Platform.OS === "web") {
		return {
			textShadow: `0.65px 0 0 ${halo}, -0.65px 0 0 ${halo}, 0 0.65px 0 ${halo}, 0 -0.65px 0 ${halo}`,
		} as unknown as TextStyle;
	}
	return {
		textShadowColor: halo,
		textShadowOffset: { width: 0, height: 0 },
		textShadowRadius: 2,
	};
}

/**
 * Draws a shape tool icon in its chosen stroke color, adding a subtle contrast
 * halo only when the color would otherwise melt into the tile behind it.
 */
export function ShapeGlyph({
	shape,
	color,
	ink,
	size = 20,
}: {
	shape: ShapeKind;
	color: string;
	ink: string;
	size?: number;
}) {
	const surface = ink === colors.onPrimary ? colors.primary : colors.background;
	const needsHalo = contrastRatio(color, surface) < MIN_CONTRAST;
	return (
		<MaterialCommunityIcons
			name={SHAPE_ICONS[shape]}
			size={size}
			color={color}
			style={needsHalo ? haloStyle(ink) : undefined}
		/>
	);
}
