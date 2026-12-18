import createIconSet from "@expo/vector-icons/createIconSet";
import Ionicons from "@expo/vector-icons/Ionicons";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ComponentProps } from "react";
import type { ToolIcon } from "./toolList";

const ION = "ion:";
const TUCK = "tuck:";

// Drawn by `scripts/build-tool-icons.py` on a 24 x 24 grid to match Ionicons.
const TUCK_ICONS = {
	select: 0xe101,
	shapes: 0xe102,
	redact: 0xe103,
} as const;

export type TuckIconName = keyof typeof TUCK_ICONS;

const source = require("../../../assets/fonts/TuckIcons.ttf");
const TuckIcon = createIconSet(TUCK_ICONS, "TuckToolIcons", source);

export function preloadToolIcons() {
	if (typeof window === "undefined") return;
	void TuckIcon.loadFont().catch(() => {});
}

export function ToolGlyph({
	icon,
	size,
	color,
}: {
	icon: ToolIcon;
	size: number;
	color: string;
}) {
	if (icon.startsWith(TUCK)) {
		return (
			<TuckIcon
				name={icon.slice(TUCK.length) as TuckIconName}
				size={size}
				color={color}
			/>
		);
	}
	if (icon.startsWith(ION)) {
		return (
			<Ionicons
				name={icon.slice(ION.length) as ComponentProps<typeof Ionicons>["name"]}
				size={size}
				color={color}
			/>
		);
	}
	return (
		<MaterialCommunityIcons
			name={icon as ComponentProps<typeof MaterialCommunityIcons>["name"]}
			size={size}
			color={color}
		/>
	);
}
