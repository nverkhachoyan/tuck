import type { DerivedValue } from "react-native-reanimated";
import type { Point } from "../../document/geometry.ts";
import type { ColorMatrix } from "../../layers/image/adjustments.ts";
import type { Layer } from "../../layers/layer.ts";
import type { DialDrag } from "../../shell/dialDrag.ts";
import type { CanvasRegion } from "../RegionOutline.tsx";
import { type CanvasTool, cutImageId, drags, restyles } from "./canvasTool.ts";
import type { EditText } from "./useEditTextGesture.ts";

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
	| { type: "dial"; drag: DialDrag; imageId: string | null };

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
		case "dial":
			return {
				selection: "still",
				twoFingers: "view",
				oneFinger: null,
				cursor: "ew-resize",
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
		case "tool": {
			const cutId = cutImageId(input.tool);
			if (cutId !== null) return outlinedImage(layers, cutId);
			const { tool } = input;
			if (tool.type === "erase" && tool.scope !== null) {
				return layers.find((layer) => layer.id === tool.scope) ?? null;
			}
			// Pen outlines only the mark it was opened on, whose style its
			// settings show: not each mark as it's drawn.
			if (tool.type === "draw" && tool.on !== selectedLayer?.id) return null;
			return restyles(input.tool, selectedLayer) &&
				!drags(input.tool, selectedLayer)
				? selectedLayer
				: null;
		}
		case "editText":
			return input.layer;
		case "dial":
			return input.imageId === null
				? null
				: outlinedImage(layers, input.imageId);
		case "select":
			return selectedLayer?.locked ? selectedLayer : null;
		case "regions":
			return null;
	}
}

// Outline an image only when multiple images exist so it stays unambiguous.
function outlinedImage(layers: readonly Layer[], id: string): Layer | null {
	const images = layers.filter((layer) => layer.type === "image");
	return images.length > 1
		? (images.find((layer) => layer.id === id) ?? null)
		: null;
}
