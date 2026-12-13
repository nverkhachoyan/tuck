import type { Layer } from "../layers/layer.ts";
import type { ToolIcon } from "../shell/toolList.ts";

export type ToolId = string;

export type ToolSpec = {
	// "photo" requires any photo; "image" binds to the started image and closes if hidden/removed.
	target: "none" | "photo" | "image";
	// Lets selected stickers satisfy target: "image" (Adjust).
	stickers?: true;
	tray: boolean;
	// Steps brush size with [ and ].
	sized: boolean;
	// Captures shortcuts/layers until Done (Esc cancels); "typing" uses a hidden input where Esc commits.
	takesKeys?: true | "typing";
	// Changes are preview-only until Done; other closes discard them and autosave sees the pre-open doc.
	previews?: true;
	// Holds unapplied picks until Done; Cancel/Esc/other tools drop them, leaving the editor commits.
	picks?: true;
	// Overrides single-step commit: "each" keeps every edit, "marks" groups consecutive edits per layer.
	undoSteps?: "each" | "marks";
	// Shows Cancel in the panel (for drafts, previews, or tentative settings).
	cancels?: true;
	// Keeps selection shortcuts active while open; Esc deselects before closing.
	keepsSelectionKeys?: true;
	// Runs immediately via definition.run on target without opening a mode.
	action?: true;
	// Tools with no toolbar button of their own, whose work spins this one's; their
	// shortcuts and layer actions follow its own.
	grouped?: readonly ToolId[];
	// Its button is on the wide rail, but not in the phone's two rows, which are full.
	railOnly?: true;
	label: string;
	icon: ToolIcon;
	key: string;
	shortcut: string;
	actsOn: (layer: Layer) => boolean;
};

export type ToolSpecs = Readonly<Record<ToolId, ToolSpec>>;

export function dropsWork(spec: ToolSpec | undefined): boolean {
	return spec?.previews === true || spec?.picks === true;
}

// Typing tools commit on Escape; drafts and dropsWork tools cancel.
export function escapeCancels(spec: ToolSpec | undefined): boolean {
	if (spec?.takesKeys) return spec.takesKeys === true;
	return dropsWork(spec);
}
