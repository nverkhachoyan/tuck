import { type ReactNode, useEffect, useMemo } from "react";
import {
	type DerivedValue,
	makeMutable,
	type SharedValue,
	startMapper,
	stopMapper,
} from "react-native-reanimated";
import { Group } from "react-native-skia";
import type { Size, Transform } from "../document/geometry";
import { assertNever } from "../document/values";
import type { ColorMatrix } from "../layers/image/adjustments";
import { LayerContent } from "../layers/LayerContent";
import type { Layer } from "../layers/layer";
import { type TransformList, toTransformList } from "../layers/layerTransform";
import { LiveLoupe, LiveSpotlight } from "./live/LiveFocus";
import { LiveRedaction } from "./live/LiveRedaction";
import { LiveShape } from "./live/LiveShape";
import { LiveText } from "./live/LiveText";
import { type LiveTransform, liveTransformOf } from "./selection/liveTransform";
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
				const next = liveTransformOf(live, id, fallback);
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
	}, [live, id, x, y, scaleX, scaleY, rotation, value]);
	return value;
}

export function SceneLayer({
	layer,
	canvasSize,
	uri,
	draft,
	stroke,
	live,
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
	matrix?: DerivedValue<ColorMatrix>;
	selectionColor: string | undefined;
	dimmed?: boolean;
	loupeSubscene?: ReactNode;
	onImageError: (error: unknown) => void;
}) {
	const transform = useLayerTransformList(live, layer.id, layer.transform);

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
		<Group transform={transform}>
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
				)}
		</Group>
	);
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
