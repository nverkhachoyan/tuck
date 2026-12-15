import type { ReactNode } from "react";
import { type DerivedValue, useDerivedValue } from "react-native-reanimated";
import { Group } from "react-native-skia";
import { assertNever } from "../document/assertNever";
import type { ColorMatrix } from "../layers/image/adjustments";
import { LayerContent } from "../layers/LayerContent";
import type { Layer } from "../layers/layer";
import { toTransformList } from "../layers/layerTransform";
import { LiveRedaction, LiveShape } from "./LiveLayerContent";
import { type LiveTransform, liveTransformOf } from "./selection/liveTransform";
import { strokeRendererOf } from "./strokes/strokeRenderers";
import { DIMMED_OPACITY, type LiveStroke } from "./strokes/strokeTypes";

export function SceneLayer({
	layer,
	uri,
	draft,
	stroke,
	live,
	matrix,
	selectionColor,
	dimmed = false,
	onImageError,
}: {
	layer: Layer;
	uri?: string;
	draft: ReactNode;
	stroke: LiveStroke | null;
	live: LiveTransform;
	matrix?: DerivedValue<ColorMatrix>;
	selectionColor: string | undefined;
	dimmed?: boolean;
	onImageError: (error: unknown) => void;
}) {
	const current = useDerivedValue(
		() => liveTransformOf(live, layer.id, layer.transform),
		[layer.id, layer.transform],
	);
	const transform = useDerivedValue(
		() => toTransformList(current.value),
		[current],
	);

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
					uri,
					matrix,
					selectionColor,
					dimmed,
					onImageError,
				)}
		</Group>
	);
}

function renderBaseLayer(
	layer: Layer,
	live: LiveTransform,
	uri?: string,
	matrix?: { value: ColorMatrix },
	selectionColor?: string,
	dimmed?: boolean,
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
		case "image":
		case "text":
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

export function NewLayerStroke({
	stroke,
	viewScale,
}: {
	stroke: LiveStroke;
	viewScale: DerivedValue<number>;
}) {
	return (
		strokeRendererOf(stroke.tool).renderNewLayer?.(
			stroke,
			stroke.tool,
			viewScale,
		) ?? null
	);
}
