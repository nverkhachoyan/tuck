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
	ImageFilter,
	Picture,
	Rect,
	rect,
	type SkImage,
	type SkRect,
} from "react-native-skia";
import { transformsEqual } from "../../document/geometry";
import { RedactionLayerView } from "../../layers/redaction/RedactionLayerView";
import {
	effectSize,
	type RedactionBox,
	type RedactionLayer,
	type RedactionMask,
	type RedactionStrokes,
	withEffectSize,
} from "../../layers/redaction/redaction";
import { drawingBox } from "../../layers/strokes";
import {
	blurFilter,
	type FilterEffect,
	redactionFilter,
} from "../../render/redactionFilters";
import {
	maskedRedactionPicture,
	maskMarks,
	recordLayerStrokes,
	recordMaskedRedaction,
	strokesPicture,
} from "../../render/redactionPictures";
import { useDecodedImage } from "../../render/useDecodedImage";
import {
	type LiveTransform,
	liveBoxOf,
	liveEffectSizeOf,
	liveTransformOf,
} from "../selection/liveTransform";
import { noted, useBuilt, useFreeReplaced } from "../useFreeReplaced";
import { useResting } from "./useResting";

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
	const resting = useResting(
		useMemo(
			() => ({ halfWidth: width / 2, halfHeight: height / 2 }),
			[width, height],
		),
	);
	const halfW = useDerivedValue(
		() => liveBoxOf(live, id, resting.value).halfWidth,
		[live, id, resting],
	);
	const halfH = useDerivedValue(
		() => liveBoxOf(live, id, resting.value).halfHeight,
		[live, id, resting],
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
		return <LiveBlurBox layer={layer} effect={effect} box={box} live={live} />;
	}
	return (
		<LivePixelateBox layer={layer} effect={effect} box={box} live={live} />
	);
}

// A number, so the filter is built again only when it changes.
function useLiveEffectSize(
	live: LiveTransform,
	id: string,
	effect: FilterEffect,
): DerivedValue<number> {
	const resting = useResting(effect);
	return useDerivedValue(
		() => liveEffectSizeOf(live, id, resting.value),
		[live, id, resting],
	);
}

// Derived in two steps, as numbers, so unrelated `live` writes keep the same scales and don't rebuild the filter.
function LiveBlurBox({
	layer,
	effect,
	box,
	live,
}: {
	layer: RedactionBox;
	effect: Extract<FilterEffect, { type: "blur" }>;
	box: DerivedValue<SkRect>;
	live: LiveTransform;
}) {
	const { id, transform } = layer;
	const built = useBuilt();
	const radius = useLiveEffectSize(live, id, effect);
	const resting = useResting(transform);
	const scaleX = useDerivedValue(
		() => liveTransformOf(live, id, resting.value).scaleX,
		[live, id, resting],
	);
	const scaleY = useDerivedValue(
		() => liveTransformOf(live, id, resting.value).scaleY,
		[live, id, resting],
	);
	const filter = useDerivedValue(
		() => noted(built, blurFilter(radius.value, scaleX.value, scaleY.value)),
		[radius, scaleX, scaleY],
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
	const size = useLiveEffectSize(live, id, effect);
	const resting = useResting(transform);
	const current = useDerivedValue(
		() => liveTransformOf(live, id, resting.value),
		[live, id, resting],
	);
	const filter = useDerivedValue(
		() =>
			noted(
				built,
				redactionFilter({ type: "pixelate", size: size.value }, current.value),
			),
		[size, current],
	);
	useFreeReplaced(built, filter);
	return <BackdropFilter clip={box} filter={<ImageFilter filter={filter} />} />;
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
				const size = liveEffectSizeOf(live, id, effect);
				const wanted =
					transformsEqual(next, transform) && size === effectSize(effect)
						? committed
						: noted(
								built,
								recordLayerStrokes(
									withEffectSize(effect, size),
									marks,
									box,
									next,
								),
							);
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
	const { id } = layer;
	const committed = maskedRedactionPicture(layer, mask);
	const built = useBuilt();
	const resting = useResting(
		useMemo(() => ({ layer, mask, committed }), [layer, mask, committed]),
	);
	const current = useDerivedValue(
		() => liveTransformOf(live, id, resting.value.layer.transform),
		[live, id, resting],
	);
	const size = useDerivedValue(
		() => liveEffectSizeOf(live, id, resting.value.layer.effect),
		[live, id, resting],
	);
	const picture = useDerivedValue(() => {
		const rest = resting.value;
		return transformsEqual(current.value, rest.layer.transform) &&
			size.value === effectSize(rest.layer.effect)
			? rest.committed
			: noted(
					built,
					recordMaskedRedaction(
						withEffectSize(rest.layer.effect, size.value),
						rest.mask,
						rest.layer,
						current.value,
					),
				);
	}, [built, resting, current, size]);
	useFreeReplaced(built, picture);
	return <Picture picture={picture} />;
}
