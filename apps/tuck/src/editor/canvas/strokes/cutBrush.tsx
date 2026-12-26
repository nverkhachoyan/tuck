import { useCallback } from "react";
import { Group, type SkCanvas } from "react-native-skia";
import { maskStrokeColor } from "../../layers/image/ImagePixels";
import type { CutStroke } from "../../layers/image/image";
import { LayerContent } from "../../layers/LayerContent";
import { toInverseTransformList } from "../../layers/layerTransform";
import type { CanvasTool } from "../input/canvasTool";
import { drawLine } from "./drawLine";
import type { LiveStroke, StrokeRenderer } from "./strokeTypes";
import { UnlandedStrokes } from "./UnlandedStrokes";

type CutBrushTool = Extract<CanvasTool, { type: "cutBrush" }>;

function LiveCut({
	stroke,
	brush,
}: {
	stroke: LiveStroke;
	brush: Omit<CutStroke, "points">;
}) {
	const { width, feather } = brush;
	const color = maskStrokeColor(brush);
	const draw = useCallback(
		(canvas: SkCanvas, points: number[]) => {
			"worklet";
			drawLine(canvas, points, { width, color, blur: feather });
		},
		[width, color, feather],
	);
	return <UnlandedStrokes stroke={stroke} draw={draw} />;
}

export const cutBrushStrokeRenderer: StrokeRenderer<CutBrushTool> = {
	renderInLayer: ({
		layer,
		uri,
		stroke,
		tool,
		matrix,
		selectionColor,
		onImageError,
	}) =>
		layer.type === "image" ? (
			<LayerContent
				layer={layer}
				uri={uri}
				// Into the image's own pixels: out of the layer's space, then
				// unflipped, as `ImageLayerView` flips its cut with it.
				stroke={
					<Group
						transform={[
							...(layer.flipped ? [{ scaleX: -1 }] : []),
							...(layer.flippedY ? [{ scaleY: -1 }] : []),
							...toInverseTransformList(layer.transform),
						]}
					>
						<LiveCut stroke={stroke} brush={tool.brush} />
					</Group>
				}
				matrix={matrix}
				selectionColor={selectionColor}
				onImageError={onImageError}
			/>
		) : null,
};
