import type { DerivedValue } from "react-native-reanimated";
import type { DialDrag } from "../../controls/dialDrag";
import type { Point } from "../../document/geometry";
import type { ColorMatrix } from "../../layers/image/adjustments";
import type { Layer } from "../../layers/layer";
import type { CanvasRegion } from "../RegionOutline";
import {
	drags,
	outlinedImage,
	outlinedToolLayer,
} from "../strokes/strokeBehaviors";
import type { CanvasCursor } from "./canvasCursor";
import type { CanvasTool } from "./canvasTool";
import type { EditText } from "./useEditTextGesture";

export type ImageCropInput = {
	hitTest: (docPoint: Point, viewScale: number) => string | null;
	cursorFor: (handle: string) => CanvasCursor;
	onDragBegin: (handle: string, docPoint: Point) => void;
	onDragUpdate: (docDx: number, docDy: number, viewScale: number) => void;
	onDragEnd: () => void;
	onZoomBegin: () => void;
	onZoomUpdate: (factor: number, docFocal: Point) => void;
	onZoomEnd: () => void;
	onWheelZoom: (factor: number, docFocal: Point) => boolean;
};

export type CanvasInput =
	// `marquee` draws a box from anywhere off the selection, and `box` only from
	// empty canvas, leaving a drag on a layer to move it.
	| { type: "select"; marquee?: true; box?: true }
	| { type: "tool"; tool: CanvasTool }
	| ({ type: "editText" } & EditText)
	| {
			type: "regions";
			imageId: string;
			regions: readonly CanvasRegion[];
			onTap: (region: CanvasRegion, point: Point) => void;
	  }
	// Only pans and zooms. A tap puts the tool down.
	| { type: "view" }
	| { type: "dial"; drag: DialDrag; imageId: string | null }
	| { type: "imageCrop"; crop: ImageCropInput };

export type LiveAdjustment = {
	layerId: string;
	// Follows the dial on the UI thread, without rendering React.
	matrix: DerivedValue<ColorMatrix>;
};

export type InputRules = {
	// `drags`: one finger on the selection or its handles moves or resizes it,
	// and anywhere else it draws with the tool.
	selection: "still" | "transforms" | "drags";
	twoFingers: "selection" | "view";
	// Where one finger pans the view.
	oneFinger: "anywhere" | "offSelection" | null;
	// `hover` leaves the cursor to what's under the pointer.
	cursor: "pointer" | "crosshair" | "grab" | "ew-resize" | "default" | "hover";
};

// While Space is held on web, one finger pans anywhere and nothing else takes it.
export function spacePanRules(rules: InputRules): InputRules {
	return { ...rules, oneFinger: "anywhere", cursor: "grab" };
}

export function inputRules(
	input: CanvasInput,
	zoomed: boolean,
	selected?: Layer,
	hasSelection = selected !== undefined,
): InputRules {
	switch (input.type) {
		case "select":
			return {
				selection: "transforms",
				twoFingers: hasSelection ? "selection" : "view",
				oneFinger:
					input.marquee || input.box ? null : zoomed ? "offSelection" : null,
				cursor: "hover",
			};
		case "tool":
			return drags(input.tool, selected)
				? {
						selection: "drags",
						twoFingers: "view",
						oneFinger: null,
						cursor: "hover",
					}
				: {
						selection: "still",
						twoFingers: "view",
						oneFinger: null,
						cursor: "crosshair",
					};
		case "editText":
			return {
				selection: "still",
				twoFingers: "view",
				oneFinger: null,
				cursor: "hover",
			};
		case "regions":
			return {
				selection: "still",
				twoFingers: "view",
				oneFinger: "anywhere",
				cursor: "pointer",
			};
		case "view":
			return {
				selection: "still",
				twoFingers: "view",
				oneFinger: "anywhere",
				cursor: "grab",
			};
		case "dial":
			return {
				selection: "still",
				twoFingers: "view",
				oneFinger: null,
				cursor: "ew-resize",
			};
		case "imageCrop":
			return {
				selection: "still",
				twoFingers: "selection",
				oneFinger: zoomed ? "offSelection" : null,
				cursor: "hover",
			};
	}
}

const PICK_COLOR: CanvasInput = { type: "tool", tool: { type: "pickColor" } };
const SELECT: CanvasInput = { type: "select" };

export function canvasInputFor({
	eyedropper,
	toolInput,
}: {
	eyedropper: boolean;
	toolInput: CanvasInput | null;
}): CanvasInput {
	if (eyedropper) return PICK_COLOR;
	return toolInput ?? SELECT;
}

export function outlinedLayerFor(
	input: CanvasInput,
	{
		layers,
		selectedLayer,
	}: {
		layers: readonly Layer[];
		selectedLayer: Layer | undefined;
	},
): Layer | null {
	switch (input.type) {
		case "tool":
			return outlinedToolLayer(input.tool, { layers, selectedLayer });
		case "editText":
			return input.layer;
		case "dial":
			return input.imageId === null
				? null
				: outlinedImage(layers, input.imageId);
		case "select":
			return selectedLayer?.locked ? selectedLayer : null;
		case "regions":
		case "view":
		case "imageCrop":
			return null;
	}
}
