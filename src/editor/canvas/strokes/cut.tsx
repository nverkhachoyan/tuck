import { useDerivedValue } from "react-native-reanimated";
import { Group } from "react-native-skia";
import { MaskStrokePath } from "../../layers/image/ImageLayerView";
import type { CutStroke } from "../../layers/image/image";
import { LayerContent } from "../../layers/LayerContent";
import { toInverseTransformList } from "../../layers/layerTransform";
import { strokePath } from "../../render/strokePaths";
import type { CanvasTool } from "../input/canvasTool";
import { noted, useFreeReplaced, usePathsBuilt } from "../useFreeReplaced";
import { type LiveStroke, type StrokeKind, unlanded } from "./strokeTypes";

type CutBrushTool = Extract<CanvasTool, { type: "cutBrush" }>;

function LiveCutPath({
	stroke,
	brush,
}: {
	stroke: LiveStroke;
	brush: Omit<CutStroke, "points">;
}) {
	const built = usePathsBuilt();
	const path = useDerivedValue(() =>
		noted(built, strokePath(unlanded(stroke))),
	);
	useFreeReplaced(built, path);
	return <MaskStrokePath path={path} stroke={brush} />;
}

export const cutStrokeKind: StrokeKind<CutBrushTool> = {
	reaches: (tool, layer) => layer.id === tool.layerId,
	startsLayer: () => false,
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
							...toInverseTransformList(layer.transform),
						]}
					>
						<LiveCutPath
							key={stroke.landedId}
							stroke={stroke}
							brush={tool.brush}
						/>
					</Group>
				}
				matrix={matrix}
				selectionColor={selectionColor}
				onImageError={onImageError}
			/>
		) : null,
};
