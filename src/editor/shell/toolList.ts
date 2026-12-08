// Plain TypeScript so chrome tests can load tool entries in Node.

import type MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ComponentProps } from "react";

export type ToolIcon = ComponentProps<typeof MaterialCommunityIcons>["name"];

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
	key: string;
	shortcut: string;
	needsImage: boolean;
	variants?: readonly ToolVariant[];
	activeVariant?: string;
	onSelectVariant?: (variantId: string) => void;
};

export type ToolStarters = Record<string, () => void>;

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
