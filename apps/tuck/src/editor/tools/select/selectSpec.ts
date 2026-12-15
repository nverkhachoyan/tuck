import type { ToolSpec } from "../toolSpec.ts";

export const selectSpec = {
	target: "none",
	tray: false,
	sized: false,
	undoSteps: "each",
	label: "Select",
	icon: "entypo:mouse-pointer",
	key: "V",
	shortcut: "Select layers",
	actsOn: () => false,
} as const satisfies ToolSpec;
