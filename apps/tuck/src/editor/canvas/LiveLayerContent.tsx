import { useEffect, useMemo } from "react";
import {
	type DerivedValue,
	makeMutable,
	type SharedValue,
	startMapper,
	stopMapper,
	useDerivedValue,
} from "react-native-reanimated";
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
import {
	blurFilter,
	type FilterEffect,
	redactionFilter,
} from "../render/redactionFilters";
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
	const restingBox = useMemo(
		() => ({ halfWidth: width / 2, halfHeight: height / 2 }),
		[width, height],
	);
	const halfW = useDerivedValue(
		() => liveBoxOf(live, id, restingBox).halfWidth,
		[id, restingBox],
	);
	const halfH = useDerivedValue(
		() => liveBoxOf(live, id, restingBox).halfHeight,
		[id, restingBox],
	);
	const box = useDerivedValue<SkRect>(() => {
		const w = halfW.value;
		const h = halfH.value;
		return rect(-w, -h, w * 2, h * 2);
	}, [halfW, halfH]);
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
	if (effect.type === "blur") {
		return (
			<LiveBlurBox layer={layer} radius={effect.radius} box={box} live={live} />
		);
	}
	return (
		<LivePixelateBox layer={layer} effect={effect} box={box} live={live} />
	);
}

// Derived in two steps so unrelated `live` writes keep the same scale and don't rebuild the filter.
function LiveBlurBox({
	layer,
	radius,
	box,
	live,
}: {
	layer: RedactionBox;
	radius: number;
	box: DerivedValue<SkRect>;
	live: LiveTransform;
}) {
	const { id, transform } = layer;
	const built = useBuilt();
	const scaleX = useDerivedValue(
		() => liveTransformOf(live, id, transform).scaleX,
		[id, transform],
	);
	const filter = useDerivedValue(
		() => noted(built, blurFilter(radius, scaleX.value)),
		[radius, scaleX],
	);
	useFreeReplaced(built, filter);
	return <BackdropFilter clip={box} filter={<ImageFilter filter={filter} />} />;
}

function LivePixelateBox({
	layer,
	effect,
	box,
	live,
}: {
	layer: RedactionBox;
	effect: Extract<FilterEffect, { type: "pixelate" }>;
	box: DerivedValue<SkRect>;
	live: LiveTransform;
}) {
	const { id, transform } = layer;
	const built = useBuilt();
	const current = useDerivedValue(
		() => liveTransformOf(live, id, transform),
		[id, transform],
	);
	const filter = useDerivedValue(
		() => noted(built, redactionFilter(effect, current.value)),
		[effect, current],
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
	const restingBox = useMemo(
		() => ({ halfWidth, halfHeight }),
		[halfWidth, halfHeight],
	);
	const built = useBuilt();
	const halfW = useDerivedValue(
		() => liveBoxOf(live, id, restingBox).halfWidth,
		[id, restingBox],
	);
	const halfH = useDerivedValue(
		() => liveBoxOf(live, id, restingBox).halfHeight,
		[id, restingBox],
	);
	const path = useDerivedValue(
		() => noted(built, shapePath(shape, halfW.value, halfH.value, strokeWidth)),
		[shape, strokeWidth, halfW, halfH],
	);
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
	// Fresh mutable per committed picture so a recentered stroke layer never
	// replays the prior recording for a frame behind `SceneLayer`'s transform.
	const picture = useMemo(() => makeMutable(committed), [committed]);
	useEffect(() => {
		const mapperId = startMapper(
			() => {
				"worklet";
				const next = liveTransformOf(live, id, transform);
				const wanted = transformsEqual(next, transform)
					? committed
					: noted(built, recordLayerStrokes(effect, marks, box, next));
				if (picture.value !== wanted) picture.value = wanted;
			},
			[live],
			[picture as unknown as SharedValue],
		);
		return () => {
			stopMapper(mapperId);
		};
	}, [live, id, transform, committed, effect, marks, box, built, picture]);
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
	const current = useDerivedValue(
		() => liveTransformOf(live, id, transform),
		[id, transform],
	);
	const picture = useDerivedValue(
		() =>
			transformsEqual(current.value, transform)
				? committed
				: noted(
						built,
						recordMaskedRedaction(
							effect,
							mask,
							{ width, height, flipped },
							current.value,
						),
					),
		[layer, mask, current],
	);
	useFreeReplaced(built, picture);
	return <Picture picture={picture} />;
}
