import type { Layer } from "../layers/layer.ts";
import type { ToolIcon } from "../shell/toolList.ts";

export type ToolId =
	| "select"
	| "text"
	| "pen"
	| "shape"
	| "eraser"
	| "redact"
	| "find"
	| "sticker"
	| "fill"
	| "cut"
	| "removeBg"
	| "crop"
	| "adjust";

export type ToolSpec = {
	// "photo" requires any photo; "image" binds to the started image and closes if hidden/removed.
	target: "none" | "photo" | "image";
	tray: boolean;
	// Steps brush size with [ and ].
	sized: boolean;
	// Overrides single-step commit: "each" keeps every edit, "marks" groups consecutive edits per layer.
	undoSteps?: "each" | "marks";
	// Shows Cancel in the panel (for drafts, previews, or tentative settings).
	cancels?: true;
	label: string;
	icon: ToolIcon;
	key: string;
	shortcut: string;
	actsOn: (layer: Layer) => boolean;
};

export type ToolSpecs = Readonly<Record<ToolId, ToolSpec>>;

// Cut's mask preview lives in the document until Done, and Find's picks stay in
// the tool until Done; any other close drops them.
export function dropsWork(tool: ToolId): boolean {
	return tool === "cut" || tool === "find";
}

// Escape cancels Crop (draft), Cut (preview), and Find (picks); every other
// tool (including Text) keeps its work.
export function escapeCancels(tool: ToolId): boolean {
	return tool === "crop" || tool === "cut" || tool === "find";
}

// On a phone, selecting one of these layer types with no tool open shows its
// styling dock in place.
export function stylingToolFor(
	layer: Layer | undefined,
): "shape" | "redact" | "text" | null {
	if (!layer) return null;
	switch (layer.type) {
		case "shape":
			return "shape";
		case "redaction":
			return "redact";
		case "text":
			return "text";
		default:
			return null;
	}
}
