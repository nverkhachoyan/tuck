import type { ToolSpec } from "../toolSpec.ts";

// J fills in whatever is brushed over. What's behind a sticker or a
// transparent image is the canvas, so neither has anything to fill.
export const fillSpec = {
	target: "image",
	tray: false,
	sized: true,
	undoSteps: "each",
	label: "Fill",
	icon: "bandage",
	key: "J",
	shortcut: "Brush something away",
	actsOn: (layer) =>
		layer.type === "image" && !layer.hidden && !layer.sticker && layer.opaque,
} as const satisfies ToolSpec;
