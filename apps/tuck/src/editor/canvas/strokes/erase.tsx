import { useState } from "react";
import {
	type SharedValue,
	useAnimatedReaction,
	useDerivedValue,
} from "react-native-reanimated";
import { Group } from "react-native-skia";
import { scheduleOnRN } from "react-native-worklets";
import { BrushStroke } from "../../layers/drawing/DrawingLayerView";
import type { DrawingLayer } from "../../layers/drawing/drawing";
import { LayerContent } from "../../layers/LayerContent";
import { toInverseTransformList } from "../../layers/layerTransform";
import type { ShapeLayer } from "../../layers/shape/shape";
import type { CanvasTool } from "../input/canvasTool";
import { LiveShape } from "../live/LiveShape";
import type { LiveTransform } from "../selection/liveTransform";
import { BrushRing } from "./BrushRing";
import {
	DIMMED_OPACITY,
	type LiveStroke,
	type StrokeRenderer,
} from "./strokeTypes";

type EraseTool = Extract<CanvasTool, { type: "erase" }>;

// Joins the live erase path only once an erase in it has come near, so untouched
// drawings avoid paying for a saved layer.
function ErasedDrawing({
	layer,
	stroke,
	width,
	opacity,
	onImageError,
}: {
	layer: DrawingLayer;
	stroke: LiveStroke;
	width: number;
	opacity: number | undefined;
	onImageError: (error: unknown) => void;
}) {
	const [near, setNear] = useState(false);
	const { id } = layer;
	const { erasePath } = stroke;
	const swipes = stroke.erase?.fades.swipes;
	useAnimatedReaction(
		() => swipes?.value.some((swipe) => swipe.drawings.includes(id)) === true,
		(now, before) => {
			if (now !== before) scheduleOnRN(setNear, now);
		},
		[id, swipes],
	);
	return (
		<LayerContent
			layer={layer}
			liveInside
			stroke={
				near &&
				erasePath && (
					<Group transform={toInverseTransformList(layer.transform)}>
						<BrushStroke path={erasePath} brush={{ type: "eraser", width }} />
					</Group>
				)
			}
			opacity={opacity}
			onImageError={onImageError}
		/>
	);
}

function CrossedShape({
	layer,
	live,
	crossed,
}: {
	layer: ShapeLayer;
	live: LiveTransform;
	crossed: SharedValue<readonly string[]>;
}) {
	const { id } = layer;
	const opacity = useDerivedValue<number>(
		() => (crossed.value.includes(id) ? DIMMED_OPACITY : 1),
		[id, crossed],
	);
	return <LiveShape layer={layer} live={live} opacity={opacity} />;
}

export const eraseStrokeRenderer: StrokeRenderer<EraseTool> = {
	renderOverlay: ({ tool, ring, scale, stroke, selectionColor, sizing }) => (
		<BrushRing
			ring={ring}
			scale={scale}
			stroke={stroke}
			color={selectionColor}
			width={tool.mode === "eraser" ? tool.width : 0}
			sizing={sizing}
		/>
	),
	renderInLayer: ({ layer, stroke, tool, live, dimmed, onImageError }) => {
		if (layer.type === "shape") {
			// A dimmed shape is out of the Eraser's reach, so it never crosses.
			if (dimmed) {
				return <LiveShape layer={layer} live={live} opacity={DIMMED_OPACITY} />;
			}
			return stroke.erase ? (
				<CrossedShape
					layer={layer}
					live={live}
					crossed={stroke.erase.fades.crossedShapes}
				/>
			) : (
				<LiveShape layer={layer} live={live} />
			);
		}
		const opacities = stroke.erase?.opacities.get(layer.id);
		if (layer.type === "drawing" && opacities) {
			return (
				<LayerContent
					layer={layer}
					opacity={dimmed ? DIMMED_OPACITY : undefined}
					wrapStroke={(index, drawn) => (
						<Group opacity={opacities[index]}>{drawn}</Group>
					)}
					onImageError={onImageError}
				/>
			);
		}
		if (layer.type === "drawing" && stroke.erasePath) {
			return (
				<ErasedDrawing
					layer={layer}
					stroke={stroke}
					width={tool.width}
					opacity={dimmed ? DIMMED_OPACITY : undefined}
					onImageError={onImageError}
				/>
			);
		}
		return null;
	},
};
