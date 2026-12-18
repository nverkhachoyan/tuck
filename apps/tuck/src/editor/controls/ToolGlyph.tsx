import Entypo from "@expo/vector-icons/Entypo";
import Ionicons from "@expo/vector-icons/Ionicons";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ComponentProps } from "react";
import type { ToolIcon } from "./toolList";

const ENTYPO = "entypo:";
const ION = "ion:";

export function ToolGlyph({
	icon,
	size,
	color,
}: {
	icon: ToolIcon;
	size: number;
	color: string;
}) {
	if (icon.startsWith(ENTYPO)) {
		return (
			<Entypo
				name={
					icon.slice(ENTYPO.length) as ComponentProps<typeof Entypo>["name"]
				}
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
