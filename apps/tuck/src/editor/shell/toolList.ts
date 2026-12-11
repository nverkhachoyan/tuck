// Plain TypeScript, so the chrome's tests can read the labels.

import type Entypo from "@expo/vector-icons/Entypo";
import type MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ComponentProps } from "react";

// A Material Community Icons name, or an Entypo one behind `entypo:`.
export type ToolIcon =
	| ComponentProps<typeof MaterialCommunityIcons>["name"]
	| `entypo:${ComponentProps<typeof Entypo>["name"]}`;

// When `tool` is set, choosing this variant runs that tool instead of the
// parent entry's own tool.
export type ToolVariant = {
	id: string;
	label: string;
	icon: ToolIcon;
	shortcut?: string;
	tool?: string;
};

export type OwnTool = "photo";

export type ToolEntry = {
	id: string;
	label: string;
	icon: ToolIcon;
	// The letter that picks it up; `shortcut` is its line in the shortcuts list.
	key: string;
	shortcut: string;
	needsImage: boolean;
	variants?: readonly ToolVariant[];
	activeVariant?: string;
	onSelectVariant?: (variantId: string) => void;
};

export type ToolStarters = Record<string, () => void>;

// Their keys are in `TOOL_KEYS`.
export const TOOLS: Record<
	OwnTool,
	{ label: string; icon: ToolIcon; shortcut: string }
> = {
	photo: {
		label: "Add photo",
		icon: "image-plus-outline",
		shortcut: "Add a photo",
	},
};

export function isOwnTool(id: string): id is OwnTool {
	return id in TOOLS;
}
