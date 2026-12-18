import type { EditorDocument } from "../document/document";
import type { Rect, Size } from "../document/geometry";
import type { EditorHost, PickedImage } from "../editorHost";
import type { ImageLayer } from "../layers/image/image";
import type { Layer } from "../layers/layer";
import type { ToolId } from "./toolSpecs";

export type NoticeAction = { label: string; onPress: () => void };

export type ToolBusy = {
	message: string;
	// Revealed only if the work runs for a couple of seconds.
	detail?: string;
	// Wait before showing, for actions that are usually instant.
	delayMs?: number;
};

/**
 * Shared editor environment passed to mounted tool sessions.
 */
export type ToolEnv = {
	document: EditorDocument;
	documentSize: Size;
	// Open as the editor's default tool (Select on wide windows).
	isDefaultTool: boolean;
	// Target photo for Find, started image for image tools, else null.
	image: ImageLayer | null;
	// Layer whose actions opened this tool (null when opened from the toolbar).
	openedFromLayer: Layer | null;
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
	startToolOnImage: (
		tool: ToolId,
		image: ImageLayer,
		options?: { absorbsLastStep?: boolean },
	) => void;
	// Switches directly to another tool (committing the current session); preserves
	// `openedFromLayer` unless `openedFromLayerId` is passed explicitly.
	switchTool: (tool: ToolId, openedFromLayerId?: string | null) => void;
};
