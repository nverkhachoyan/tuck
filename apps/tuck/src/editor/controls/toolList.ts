import type Ionicons from "@expo/vector-icons/Ionicons";
import type MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ComponentProps } from "react";
import type { TuckIconName } from "./ToolGlyph";

// A Material Community Icons name, or an Ionicons / custom Tuck icon behind its prefix.
export type ToolIcon =
	| ComponentProps<typeof MaterialCommunityIcons>["name"]
	| `ion:${ComponentProps<typeof Ionicons>["name"]}`
	| `tuck:${TuckIconName}`;

export type ToolPenGlyph =
	| { icon: "pen" | "marker" | "ink" | "neon"; color: string }
	| { icon: "eraser" | "strokeEraser"; color?: undefined };

export type ToolVariant = {
	id: string;
	label: string;
	icon: ToolIcon;
	penGlyph?: ToolPenGlyph;
	shortcut?: string;
	group?: string;
};

export type OwnTool = "photo" | "kits";

export type ToolEntry = {
	id: string;
	label: string;
	icon: ToolIcon;
	penGlyph?: ToolPenGlyph;
	// The letter that picks it up; `shortcut` is its line in the shortcuts list.
	// A phone-only tool has neither.
	key?: string;
	shortcut?: string;
	needsImage: boolean;
	variants?: readonly ToolVariant[];
	activeVariant?: string;
	onSelectVariant?: (variantId: string) => void;
};

export type ToolSection = { title: string; tools: readonly ToolEntry[] };

export type ToolStarters = Record<string, () => void>;

/**
 * A button a tool adds for the selected layers, like adding them to the
 * stickers. `busy` spins while its work runs.
 */
export type LayerAction = {
	label: string;
	icon: ToolIcon;
	busy?: boolean;
	disabled?: boolean;
	onPress: () => void;
};

// Their keys are in `TOOL_KEYS`.
export const TOOLS: Record<
	OwnTool,
	{ label: string; icon: ToolIcon; shortcut: string }
> = {
	photo: {
		label: "Add photo",
		icon: "ion:image-outline",
		shortcut: "Add a photo",
	},
	kits: {
		label: "Kits",
		icon: "view-grid-plus-outline",
		shortcut: "Open saved kits",
	},
};

export function isOwnTool(id: string): id is OwnTool {
	return id in TOOLS;
}
