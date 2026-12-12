import { type DerivedValue, useDerivedValue } from "react-native-reanimated";
import {
	BackdropFilter,
	Group,
	ImageFilter,
	Path,
	Picture,
	Rect,
	rect,
	type SkImage,
	type SkRect,
} from "react-native-skia";
import { transformsEqual } from "../document/geometry";
import { RedactionLayerView } from "../layers/redaction/RedactionLayerView";
import type {
	RedactionBox,
	RedactionLayer,
	RedactionMask,
	RedactionStrokes,
} from "../layers/redaction/redaction";
import { shapePath } from "../layers/shape/ShapeLayerView";
import type { ShapeLayer } from "../layers/shape/shape";
import { shapeBox } from "../layers/shape/shapeGeometry";
import { drawingBox } from "../layers/strokes";
import { type FilterEffect, redactionFilter } from "../render/redactionFilters";
import {
	maskedRedactionPicture,
	maskMarks,
	recordLayerStrokes,
	recordMaskedRedaction,
	strokesPicture,
} from "../render/redactionPictures";
import { useDecodedImage } from "../render/useDecodedImage";
import {
	type LiveTransform,
	liveBoxOf,
	liveTransformOf,
} from "./selection/liveTransform";
import { noted, useBuilt, useFreeReplaced } from "./useFreeReplaced";

export function LiveRedaction({
	layer,
	live,
	onImageError,
}: {
	layer: RedactionLayer;
	live: LiveTransform;
	onImageError: (error: unknown) => void;
}) {
	if (layer.shape === "box") {
		return <LiveRedactionBox layer={layer} live={live} />;
	}
	if (layer.shape === "mask") {
		return (
			<LiveMaskedRedaction
				layer={layer}
				live={live}
				onImageError={onImageError}
			/>
		);
	}
	if (layer.effect.type !== "solid") {
		return (
			<LiveFilteredStrokes layer={layer} effect={layer.effect} live={live} />
		);
	}
	return <RedactionLayerView layer={layer} />;
}

function LiveRedactionBox({
	layer,
	live,
}: {
	layer: RedactionBox;
	live: LiveTransform;
}) {
	const { id, width, height, effect } = layer;
	const box = useDerivedValue<SkRect>(() => {
		const { halfWidth: w, halfHeight: h } = liveBoxOf(live, id, {
			halfWidth: width / 2,
			halfHeight: height / 2,
		});
		return rect(-w, -h, w * 2, h * 2);
	}, [id, width, height]);
	return effect.type === "solid" ? (
		<Rect rect={box} color={effect.color} />
	) : (
		<LiveFilteredBox layer={layer} effect={effect} box={box} live={live} />
	);
}

function LiveFilteredBox({
	layer,
	effect,
	box,
	live,
}: {
	layer: RedactionBox;
	effect: FilterEffect;
	box: DerivedValue<SkRect>;
	live: LiveTransform;
}) {
	const { id, transform } = layer;
	const built = useBuilt();
	const filter = useDerivedValue(
		() =>
			noted(
				built,
				redactionFilter(effect, liveTransformOf(live, id, transform)),
			),
		[id, effect, transform],
	);
	useFreeReplaced(built, filter);
	return <BackdropFilter clip={box} filter={<ImageFilter filter={filter} />} />;
}

export function LiveShape({
	layer,
	live,
	opacity = 1,
}: {
	layer: ShapeLayer;
	live: LiveTransform;
	// A shape has no blend, so fading it as a group is safe.
	opacity?: number | DerivedValue<number>;
}) {
	const { id, shape, strokeWidth } = layer;
	const { halfWidth, halfHeight } = shapeBox(layer);
	const built = useBuilt();
	const path = useDerivedValue(() => {
		const box = liveBoxOf(live, id, { halfWidth, halfHeight });
		return noted(
			built,
			shapePath(shape, box.halfWidth, box.halfHeight, strokeWidth),
		);
	}, [id, shape, halfWidth, halfHeight, strokeWidth]);
	useFreeReplaced(built, path);
	return (
		<Group opacity={opacity}>
			<Path path={path} color={layer.color} opacity={layer.opacity} />
		</Group>
	);
}

// A blur or pixelation is sized in document pixels, so it's recorded again for the
// live transform during a gesture rather than scaled along with the layer.
function LiveFilteredStrokes({
	layer,
	effect,
	live,
}: {
	layer: RedactionStrokes;
	effect: FilterEffect;
	live: LiveTransform;
}) {
	const { id, transform } = layer;
	const committed = strokesPicture(layer);
	const marks = maskMarks(layer.strokes);
	const box = drawingBox(layer);
	const built = useBuilt();
	const picture = useDerivedValue(() => {
		const current = liveTransformOf(live, id, transform);
		return transformsEqual(current, transform)
			? committed
			: noted(built, recordLayerStrokes(effect, marks, box, current));
	}, [layer]);
	useFreeReplaced(built, picture);
	return <Picture picture={picture} />;
}

function LiveMaskedRedaction({
	layer,
	live,
	onImageError,
}: {
	layer: RedactionMask;
	live: LiveTransform;
	onImageError: (error: unknown) => void;
}) {
	const mask = useDecodedImage(layer.mask, onImageError);
	if (!mask) return null;
	if (layer.effect.type === "solid") {
		return <RedactionLayerView layer={layer} mask={mask} />;
	}
	return <LiveMaskedPicture layer={layer} mask={mask} live={live} />;
}

function LiveMaskedPicture({
	layer,
	mask,
	live,
}: {
	layer: RedactionMask;
	mask: SkImage;
	live: LiveTransform;
}) {
	const { id, effect, width, height, flipped, transform } = layer;
	const committed = maskedRedactionPicture(layer, mask);
	const built = useBuilt();
	const picture = useDerivedValue(() => {
		const current = liveTransformOf(live, id, transform);
		return transformsEqual(current, transform)
			? committed
			: noted(
					built,
					recordMaskedRedaction(
						effect,
						mask,
						{ width, height, flipped },
						current,
					),
				);
	}, [layer, mask]);
	useFreeReplaced(built, picture);
	return <Picture picture={picture} />;
}
