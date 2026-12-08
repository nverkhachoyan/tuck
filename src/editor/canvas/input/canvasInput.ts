import type { DerivedValue } from "react-native-reanimated";
import type { Point } from "../../document/geometry.ts";
import type { ColorMatrix } from "../../layers/image/adjustments.ts";
import type { Layer } from "../../layers/layer.ts";
import type { DialDrag } from "../../shell/dialDrag.ts";
import type { CanvasRegion } from "../RegionOutline.tsx";
import { type CanvasTool, cutImageId, drags, restyles } from "./canvasTool.ts";
import type { EditText } from "./useEditTextGesture.ts";

/**
 * What input on the canvas does, one at a time: select and transform
 * layers; paint, drag out a box or a shape, or pick a color with a `tool`;
 * place the caret in, or select, text being edited in place (see
 * `EditText`); tap the `regions` shown over the image `imageId`, as Find
 * does to choose them; or hold
 * the layers still and turn a dial with a sideways drag (`drag`), as Adjust
 * does, drawing the image it changes live (`adjusting`).
 */
export type CanvasInput =
	| { type: "select"; marquee?: true }
	| { type: "tool"; tool: CanvasTool }
	| ({ type: "editText" } & EditText)
	| {
			type: "regions";
			imageId: string;
			regions: readonly CanvasRegion[];
			onTap: (region: CanvasRegion, point: Point) => void;
	  }
	| { type: "dial"; drag: DialDrag; adjusting: LiveAdjustment | null };

/**
 * An image layer whose adjustments a dial is changing: `matrix` colors it
 * meanwhile, following the dial without rendering React.
 */
export type LiveAdjustment = {
	layerId: string;
	matrix: DerivedValue<ColorMatrix>;
};

export type InputRules = {
	// What the selection does: holds still, without handles; transforms with
	// any gesture; or, while dragging out boxes or shapes, moves and resizes
	// with one finger that lands on it or its handles, which the tool's
	// drags elsewhere leave be.
	selection: "still" | "transforms" | "drags";
	// What two fingers move: the selected layer, or the view.
	twoFingers: "selection" | "view";
	// Where one finger pans the view: anywhere, where taps don't drag; off
	// the selection and its handles, while zoomed in; or nowhere.
	oneFinger: "anywhere" | "offSelection" | null;
	// The pointer's cursor, or "hover" to leave it to what's under it.
	cursor: "pointer" | "crosshair" | "grab" | "ew-resize" | "default" | "hover";
};

/**
 * What `input` asks of the canvas's shared behavior, `zoomed` in or not,
 * with `selected` the single selected layer and `hasSelection` whether one
 * or more layers are selected.
 */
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
				oneFinger: input.marquee ? null : zoomed ? "offSelection" : null,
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
		// One finger turns the dial, so two move the view.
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

/**
 * What input on the canvas does, first match winning: the eyedropper's
 * pick, the open tool's input (`toolInput`), or else selecting.
 */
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

/**
 * The layer outlined for `input`: the image being cut out or adjusted
 * where it could be mistaken for another, the text being
 * edited, the drawing the Eraser keeps to, or a redaction or shape whose
 * style the tool changes, unless its handles already show it.
 */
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
			return input.adjusting && outlinedImage(layers, input.adjusting.layerId);
		case "select":
		case "regions":
			return null;
	}
}

/** The image `id`, only when there's another image it could be taken for. */
function outlinedImage(layers: readonly Layer[], id: string): Layer | null {
	const images = layers.filter((layer) => layer.type === "image");
	return images.length > 1
		? (images.find((layer) => layer.id === id) ?? null)
		: null;
}
