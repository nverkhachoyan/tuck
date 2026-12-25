import { type ReactNode, useState } from "react";
import {
	type DerivedValue,
	useAnimatedReaction,
	useDerivedValue,
	useSharedValue,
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

const NO_STROKES: readonly number[] = [];

function DimmedStroke({
	index,
	dimmed,
	children,
}: {
	index: number;
	dimmed: DerivedValue<readonly number[]>;
	children: ReactNode;
}) {
	const opacity = useDerivedValue<number>(
		() => (dimmed.value.includes(index) ? DIMMED_OPACITY : 1),
		[index],
	);
	return <Group opacity={opacity}>{children}</Group>;
}

// Joins the live erase path only once `nearDrawings` flags it, so untouched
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
	const { nearDrawings, erasePath } = stroke;
	useAnimatedReaction(
		() => stroke.id.value > stroke.landedId && nearDrawings?.value[id] === true,
		(now, before) => {
			if (now !== before) scheduleOnRN(setNear, now);
		},
		[id, stroke],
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

function StrokeErasedDrawing({
	layer,
	stroke,
	opacity,
	onImageError,
}: {
	layer: DrawingLayer;
	stroke: LiveStroke;
	opacity: number | undefined;
	onImageError: (error: unknown) => void;
}) {
	const { id } = layer;
	const count = layer.strokes.length;
	const { crossedStrokes, hoveredStroke } = stroke;
	// Written only when what's dimmed changes, since every stroke reads it.
	const dimmedStrokes = useSharedValue<readonly number[]>(NO_STROKES);
	useAnimatedReaction(
		(): readonly number[] => {
			const touched =
				stroke.id.value > stroke.landedId
					? (crossedStrokes?.value[id] ?? NO_STROKES)
					: NO_STROKES;
			const hovered = hoveredStroke?.value;
			return hovered && hovered.id === id && hovered.index < count
				? [...touched, hovered.index]
				: touched;
		},
		(now) => {
			const before = dimmedStrokes.value;
			if (
				now.length !== before.length ||
				now.some((index, i) => index !== before[i])
			) {
				dimmedStrokes.value = now;
			}
		},
		[id, count, stroke],
	);
	return (
		<LayerContent
			layer={layer}
			opacity={opacity}
			wrapStroke={(index, drawn) => (
				<DimmedStroke index={index} dimmed={dimmedStrokes}>
					{drawn}
				</DimmedStroke>
			)}
			onImageError={onImageError}
		/>
	);
}

function CrossedShape({
	layer,
	live,
	stroke,
}: {
	layer: ShapeLayer;
	live: LiveTransform;
	stroke: LiveStroke;
}) {
	const { id } = layer;
	const { crossed } = stroke;
	const opacity = useDerivedValue<number>(
		() =>
			stroke.id.value > stroke.landedId && crossed?.value.includes(id)
				? DIMMED_OPACITY
				: 1,
		[id, stroke],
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
			return stroke.crossed ? (
				<CrossedShape layer={layer} live={live} stroke={stroke} />
			) : (
				<LiveShape layer={layer} live={live} />
			);
		}
		if (layer.type === "drawing" && stroke.crossedStrokes) {
			return (
				<StrokeErasedDrawing
					// Strokes are dimmed by place, and an erased one's goes to the next.
					key={layer.strokes.length}
					layer={layer}
					stroke={stroke}
					opacity={dimmed ? DIMMED_OPACITY : undefined}
					onImageError={onImageError}
				/>
			);
		}
		if (layer.type === "drawing" && stroke.nearDrawings) {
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
