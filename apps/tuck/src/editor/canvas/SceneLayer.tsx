import { type ReactNode, useEffect, useMemo } from "react";
import {
	type DerivedValue,
	type SharedValue,
	startMapper,
	stopMapper,
	useSharedValue,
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
import { useResting } from "./live/useResting";
import {
	type BoundLineSources,
	type LiveTransform,
	liveBoundLinePose,
	liveTransformOf,
} from "./selection/liveTransform";
import { strokeRendererOf } from "./strokes/strokeRenderers";
import { DIMMED_OPACITY, type LiveStroke } from "./strokes/strokeTypes";

// One value and mapper for the layer's life, so a commit never draws a pose that a
// running drag has moved past. What the document changes reaches the mapper behind
// Skia's drawing of the new tree (`useResting`), so both show in one frame.
export function useLayerTransformList(
	live: LiveTransform,
	id: string,
	transform: Transform,
	boundEndpoints: BoundLineSources | null = null,
	restingLength = 0,
): SharedValue<TransformList> {
	const { x, y, scaleX, scaleY, rotation } = transform;
	const resting = useResting(
		useMemo(
			() => ({
				transform: { x, y, scaleX, scaleY, rotation },
				boundEndpoints,
				length: restingLength,
			}),
			[x, y, scaleX, scaleY, rotation, boundEndpoints, restingLength],
		),
	);
	// Frame 1 comes before the mapper runs.
	const value = useSharedValue(toTransformList(transform));
	useEffect(() => {
		const mapperId = startMapper(
			() => {
				"worklet";
				const { transform, boundEndpoints, length } = resting.value;
				const bound = boundEndpoints
					? liveBoundLinePose(live, id, transform, length, boundEndpoints)
					: null;
				const next = bound
					? bound.transform
					: liveTransformOf(live, id, transform);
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
			[live, resting],
			[value as unknown as SharedValue],
		);
		return () => {
			stopMapper(mapperId);
		};
	}, [live, id, resting, value]);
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
