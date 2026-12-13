import type { ComponentType } from "react";
import type { DerivedValue } from "react-native-reanimated";
import type { CanvasInput, LiveAdjustment } from "../canvas/input/canvasInput";
import type { ToolStroke } from "../canvas/input/canvasTool";
import type { EditorDocument } from "../document/document";
import type { Point, Rect, Size } from "../document/geometry";
import type { EditorHost, PickedImage } from "../editorHost";
import type { ImageLayer } from "../layers/image/image";
import type { Layer } from "../layers/layer";
import type { LayerAction } from "../shell/LayerActionsPanel";
import type { OwnTool, ToolIcon, ToolVariant } from "../shell/toolList";
import type { ToolId, ToolSpec } from "./toolSpec";

type ToolView<C> = ComponentType<{ controller: C }>;

type ToolViews<C> = {
	Dock?: ToolView<C>;
	Bar?: ToolView<C>;
	Tray?: ToolView<C>;
	// Shown over the canvas while the panel is visible and neither tray nor eyedropper is active.
	Results?: ToolView<C>;
	// The top of the wide editor's right panel, under the tool's name.
	Panel?: ToolView<C>;
	Controls?: ToolView<C>;
	Sheet?: ToolView<C>;
	// Hidden keyboard input behind the header; used only when spec.takesKeys is "typing".
	Input?: ToolView<C>;
	// Drawn in place of draft.layer (or on top when new).
	Draft?: ComponentType<{ controller: C; viewScale: DerivedValue<number> }>;
};

// Passed to useController in Editor's body, above EditorContext.
export type ToolEnv = {
	document: EditorDocument;
	documentSize: Size;
	open: boolean;
	// Open as the editor's resting tool, armed whenever nothing else is.
	resting: boolean;
	// Target photo for "photo", started image while open for "image", else null.
	image: ImageLayer | null;
	// Layer whose actions opened this tool (null when opened from the toolbar).
	on: Layer | null;
	close: () => void;
	notify: (message: string, action?: NoticeAction) => void;
	view: {
		zoomToArea: (area: Rect) => void;
		fit: () => void;
		visibleArea: () => Rect | undefined;
	};
	addImage: EditorHost["addImage"];
	// Serializes image/sticker additions (including Add photo); null result is a no-op.
	addLayerImage: (
		load: () => Promise<PickedImage | null>,
		kind: "image" | "sticker",
	) => void;
	pickPhoto: EditorHost["pickPhoto"];
	importPhoto: EditorHost["importPhoto"];
	// Finishes any open tool; absorbsLastStep folds the prior undo step into the new session.
	startTool: (
		tool: ToolId,
		image: ImageLayer,
		options?: { absorbsLastStep?: boolean },
	) => void;
	hasTool: (id: ToolId) => boolean;
};

export type NoticeAction = { label: string; onPress: () => void };

export type ToolBusy = {
	message: string;
	// Revealed only if the work runs for a couple of seconds.
	detail?: string;
	// Wait before showing, for actions that are usually instant.
	delayMs?: number;
};

export type ToolDefinition<C> = {
	useController: (env: ToolEnv) => C;
	// When false, hides the tool from toolbar, flyouts, shortcuts, and layer actions.
	available?: (controller?: C) => boolean;
	// Runs before opening (e.g. picking a sub-tool for the current selection).
	prepare?: (controller: C) => void;
	// Runs with the target image once the undo session has begun.
	started?: (controller: C, image: ImageLayer) => void;
	// Overrides Done label; null hides the button.
	doneLabel?: (controller: C) => string | null | undefined;
	doneVariant?: (controller: C) => "primary" | "secondary" | undefined;
	done?: (controller: C) => void;
	// True while holding unapplied picks so tapping away keeps the tool open.
	holds?: (controller: C) => boolean;
	// Clears selection on Done (ignored when opened from a layer's actions).
	deselectOnDone?: boolean;
	// Clears selection on open (ignored when opened from a layer's actions).
	startsUnselected?: boolean;
	reset?: (controller: C) => (() => void) | undefined;
	announcement?: (controller: C) => string | null;
	busy?: (controller: C) => boolean;
	busyNotice?: (controller: C) => ToolBusy | null;
	sheetTitle?: string;
	sheetDismissed?: (controller: C) => void;
	// A button for the selected layers, whatever their types.
	selectionAction?: (
		controller: C,
		layers: readonly Layer[],
	) => LayerAction | null;
	// On a phone, shows this tool's dock to style layer when selected with no tool open.
	stylesLayer?: (layer: Layer) => boolean;
	// A section of the wide editor's Properties for a selected layer it owns,
	// shown whether or not the tool is open.
	properties?: {
		title: string;
		owns: (layer: Layer) => boolean;
		View: ToolView<C>;
		reset?: (controller: C) => (() => void) | undefined;
		// On a wide window, picking the tool selects its image and shows this
		// section instead of opening the tool.
		reveal?: (controller: C) => void;
	};
	// Drawn over an image's saved adjustments while they change.
	adjusting?: (controller: C) => LiveAdjustment | null;
	// The document with a style still being dragged, drawn in place of the saved one.
	restyling?: (controller: C) => EditorDocument | null;
	// Layer edited in place while open; rendered by views.Draft.
	draft?: (controller: C) => { layer: Layer; isNew: boolean } | null;
	variants?: (controller: C) => readonly ToolVariant[] | undefined;
	activeVariant?: (controller: C) => string | undefined;
	selectVariant?: (controller: C, variantId: string) => void;
	variantEntry?: (
		controller: C,
	) => { label?: string; icon?: ToolIcon } | undefined;
	// In-place editing for owned layers: opens without prepare; panel shows while selected.
	edit?: {
		owns: (layer: Layer) => boolean;
		start: (controller: C, layer: Layer, point: Point | null) => void;
	};
} & (
	| {
			views: ToolViews<C> & { Stage?: never };
			canvasInput?: (controller: C) => CanvasInput | null;
			finishStroke?: (controller: C, stroke: ToolStroke) => void;
	  }
	| {
			// Opaque canvas replacement while open; excludes canvasInput and finishStroke.
			views: ToolViews<C> & { Stage: ToolView<C> };
			canvasInput?: never;
			finishStroke?: never;
	  }
) &
	(
		| {
				spec: ToolSpec & { sized: true };
				stepSize: (controller: C, step: 1 | -1) => void;
		  }
		| { spec: ToolSpec & { sized: false }; stepSize?: never }
	) &
	(
		| {
				spec: ToolSpec & { action: true };
				run: (controller: C, image: ImageLayer) => void;
		  }
		| { spec: ToolSpec & { action?: never }; run?: never }
	);

export function defineTool<C>(
	definition: ToolDefinition<C>,
): ToolDefinition<C> {
	return definition;
}

// Type-erased tool entry for lists; recover ToolDefinition<unknown> via definitionOf.
export type Tool = { spec: ToolSpec };

export type ToolList = Readonly<Record<ToolId, Tool>>;

export function definitionOf(tool: Tool): ToolDefinition<unknown> {
	return tool as ToolDefinition<unknown>;
}

export type OpenTool = {
	definition: ToolDefinition<unknown>;
	controller: unknown;
};

export type ToolControllers = Record<ToolId, OpenTool>;

// Reserved ids used by the editor's own entries and panels.
type TakenId = OwnTool | "layer" | "idle";

export function editorTools<
	Tools extends ToolList & { [Id in TakenId]?: never },
>(config: {
	tools: Tools;
	toolbar: readonly ((keyof Tools & string) | OwnTool)[];
}): { tools: ToolList; toolbar: readonly string[] } {
	return config;
}
