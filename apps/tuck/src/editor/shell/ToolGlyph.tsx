import Entypo from "@expo/vector-icons/Entypo";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ComponentProps } from "react";
import type { ToolIcon } from "./toolList";

const ENTYPO = "entypo:";

export function ToolGlyph({
	icon,
	size,
	color,
}: {
	icon: ToolIcon;
	size: number;
	color: string;
}) {
	return icon.startsWith(ENTYPO) ? (
		<Entypo
			name={icon.slice(ENTYPO.length) as ComponentProps<typeof Entypo>["name"]}
			size={size}
			color={color}
		/>
	) : (
		<MaterialCommunityIcons
			name={icon as ComponentProps<typeof MaterialCommunityIcons>["name"]}
			size={size}
			color={color}
		/>
	);
}
