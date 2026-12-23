import { type ReactNode, useEffect, useMemo } from "react";
import {
	type DerivedValue,
	makeMutable,
	type SharedValue,
	startMapper,
	stopMapper,
} from "react-native-reanimated";
import { Group, Skia } from "react-native-skia";
import type { Size, Transform } from "../document/geometry";
import { assertNever } from "../document/values";
import { layerBlendMode } from "../layers/base";
import type { ColorMatrix } from "../layers/image/adjustments";
import { LayerContent } from "../layers/LayerContent";
import type { Layer } from "../layers/layer";
import { type TransformList, toTransformList } from "../layers/layerTransform";
import { SKIA_BLEND_MODE } from "../layers/shape/ShapeLayerView";
import { isLine } from "../layers/shape/shape";
import { LiveLoupe, LiveSpotlight } from "./live/LiveFocus";
import { LiveRedaction } from "./live/LiveRedaction";
import { LiveShape } from "./live/LiveShape";
import { LiveText } from "./live/LiveText";
import {
	type BoundLineSources,
	type LiveTransform,
	liveBoundLinePose,
	liveTransformOf,
} from "./selection/liveTransform";
import { strokeRendererOf } from "./strokes/strokeRenderers";
import { DIMMED_OPACITY, type LiveStroke } from "./strokes/strokeTypes";

// Starts a fresh mutable when the resting transform changes so Skia's
// layout-effect commit reads the new transform on frame 1 instead of waiting
// for a `useDerivedValue` passive effect (e.g. `recenterDrawing`), while
// skipping writes when `live` moves an unrelated layer.
export function useLayerTransformList(
	live: LiveTransform,
	id: string,
	resting: Transform,
	boundEndpoints?: BoundLineSources | null,
	restingLength = 0,
): DerivedValue<TransformList> {
	const { x, y, scaleX, scaleY, rotation } = resting;
	const value = useMemo(
		() => makeMutable(toTransformList({ x, y, scaleX, scaleY, rotation })),
		[x, y, scaleX, scaleY, rotation],
	);
	useEffect(() => {
		const fallback: Transform = { x, y, scaleX, scaleY, rotation };
		const mapperId = startMapper(
			() => {
				"worklet";
				const bound = boundEndpoints
					? liveBoundLinePose(live, id, fallback, restingLength, boundEndpoints)
					: null;
				const next = bound
					? bound.transform
					: liveTransformOf(live, id, fallback);
				const shown = value.value;
				if (
					shown[0].translateX === next.x &&
					shown[1].translateY === next.y &&
					shown[2].rotate === next.rotation &&
					shown[3].scaleX === next.scaleX &&
					shown[4].scaleY === next.scaleY
				) {
					return;
				}
				value.value = toTransformList(next);
			},
			[live],
			[value as unknown as SharedValue],
		);
		return () => {
			stopMapper(mapperId);
		};
	}, [
		live,
		id,
		x,
		y,
		scaleX,
		scaleY,
		rotation,
		value,
		boundEndpoints,
		restingLength,
	]);
	return value;
}

export function SceneLayer({
	layer,
	canvasSize,
	uri,
	draft,
	stroke,
	live,
	boundEndpoints,
	matrix,
	selectionColor,
	dimmed = false,
	loupeSubscene,
	onImageError,
}: {
	layer: Layer;
	canvasSize: Size;
	uri?: string;
	draft: ReactNode;
	stroke: LiveStroke | null;
	live: LiveTransform;
	boundEndpoints?: BoundLineSources | null;
	matrix?: DerivedValue<ColorMatrix>;
	selectionColor: string | undefined;
	dimmed?: boolean;
	loupeSubscene?: ReactNode;
	onImageError: (error: unknown) => void;
}) {
	const restingLength =
		layer.type === "shape" && isLine(layer) ? layer.length : 0;
	const transform = useLayerTransformList(
		live,
		layer.id,
		layer.transform,
		boundEndpoints,
		restingLength,
	);

	const fade = useFadePaint(layer, dimmed);
	const activeStroke = stroke?.previewsInLayer(layer) ? stroke : null;
	const inLayer =
		!draft &&
		activeStroke &&
		strokeRendererOf(activeStroke.tool).renderInLayer?.({
			layer,
			uri,
			stroke: activeStroke,
			tool: activeStroke.tool,
			live,
			matrix,
			selectionColor,
			dimmed,
			onImageError,
		});

	return (
		<Group transform={transform} layer={fade}>
			{draft ??
				inLayer ??
				renderBaseLayer(
					layer,
					live,
					canvasSize,
					uri,
					matrix,
					selectionColor,
					dimmed,
					loupeSubscene,
					onImageError,
					boundEndpoints,
				)}
		</Group>
	);
}

// Fades a finished layer as one picture, for the types that take no opacity of
// their own. A paint rather than a `<Paint>` child, which would remount what's
// inside as it comes and goes, blanking a photo for a frame.
function useFadePaint(layer: Layer, dimmed: boolean) {
	const fades = dimmed && layer.type !== "drawing" && layer.type !== "shape";
	const blendMode = layerBlendMode(layer);
	return useMemo(() => {
		if (!fades) return undefined;
		const paint = Skia.Paint();
		paint.setAlphaf(DIMMED_OPACITY);
		// What's inside blends with nothing, so the blend moves out here.
		if (blendMode !== "normal") {
			paint.setBlendMode(SKIA_BLEND_MODE[blendMode]);
		}
		return paint;
	}, [fades, blendMode]);
}

function renderBaseLayer(
	layer: Layer,
	live: LiveTransform,
	canvasSize: Size,
	uri?: string,
	matrix?: { value: ColorMatrix },
	selectionColor?: string,
	dimmed?: boolean,
	loupeSubscene?: ReactNode,
	onImageError?: (error: unknown) => void,
	boundEndpoints?: BoundLineSources | null,
) {
	switch (layer.type) {
		case "redaction":
			return (
				<LiveRedaction
					layer={layer}
					live={live}
					onImageError={onImageError ?? noop}
				/>
			);
		case "shape":
			return (
				<LiveShape
					layer={layer}
					live={live}
					boundEndpoints={boundEndpoints}
					opacity={dimmed ? DIMMED_OPACITY : 1}
				/>
			);
		case "spotlight":
			return (
				<LiveSpotlight layer={layer} live={live} canvasSize={canvasSize} />
			);
		case "loupe":
			return <LiveLoupe layer={layer} live={live} subscene={loupeSubscene} />;
		case "text":
			return <LiveText layer={layer} live={live} />;
		case "image":
		case "drawing":
			return (
				<LayerContent
					layer={layer}
					uri={uri}
					matrix={matrix}
					selectionColor={selectionColor}
					opacity={dimmed ? DIMMED_OPACITY : undefined}
					onImageError={onImageError ?? noop}
				/>
			);
		default:
			return assertNever(layer);
	}
}

const noop = () => {};
