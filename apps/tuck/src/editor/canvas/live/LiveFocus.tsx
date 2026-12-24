import { type ReactNode, useMemo } from "react";
import { useDerivedValue } from "react-native-reanimated";
import {
	Group,
	Oval,
	Path,
	RoundedRect,
	rect,
	rrect,
	type SkPath,
	type SkRect,
	type SkRRect,
} from "react-native-skia";
import type { Point, Size } from "../../document/geometry";
import {
	isLoupeSourceDetached,
	type LoupeLayer,
	type LoupeSubsceneTransform,
	loupeSource,
	loupeSubsceneTransform,
} from "../../layers/loupe/loupe";
import { spotlightVeilPath } from "../../layers/spotlight/SpotlightLayerView";
import {
	clampSpotlightCornerRadius,
	type SpotlightLayer,
	spotlightBorderWidth,
} from "../../layers/spotlight/spotlight";
import {
	type LiveTransform,
	liveBoxOf,
	liveTransformOf,
	SELECTION_GROUP_ID,
} from "../selection/liveTransform";
import { noted, useBuilt, useFreeReplaced } from "../useFreeReplaced";
import { AnimatedLoupe } from "./AnimatedLoupe";
import { useResting } from "./useResting";

export function LiveSpotlight({
	layer,
	live,
	canvasSize,
}: {
	layer: SpotlightLayer;
	live: LiveTransform;
	canvasSize: Size;
}) {
	const { id, shape, width, height, dimColor, dimOpacity, transform } = layer;
	const opacity = layer.opacity ?? 1;
	const rawCornerRadius = shape === "rect" ? (layer.cornerRadius ?? 0) : 0;
	const borderWidth = spotlightBorderWidth(layer);
	const borderColor = borderWidth > 0 ? (layer.borderColor ?? null) : null;
	const canvasWidth = canvasSize.width;
	const canvasHeight = canvasSize.height;

	const resting = useResting(
		useMemo(
			() => ({ ...transform, halfWidth: width / 2, halfHeight: height / 2 }),
			[transform, width, height],
		),
	);

	const built = useBuilt();
	const currentTransform = useDerivedValue(() => {
		const fallback = resting.value;
		return liveTransformOf(live, id, fallback);
	}, [live, id, resting]);
	const halfW = useDerivedValue(() => {
		const fallback = resting.value;
		return liveBoxOf(live, id, fallback).halfWidth;
	}, [live, id, resting]);
	const halfH = useDerivedValue(() => {
		const fallback = resting.value;
		return liveBoxOf(live, id, fallback).halfHeight;
	}, [live, id, resting]);
	const veilPath = useDerivedValue<SkPath>(() => {
		return noted(
			built,
			spotlightVeilPath(
				shape,
				halfW.value,
				halfH.value,
				rawCornerRadius,
				currentTransform.value,
				canvasWidth,
				canvasHeight,
			),
		);
	}, [
		built,
		shape,
		rawCornerRadius,
		canvasWidth,
		canvasHeight,
		halfW,
		halfH,
		currentTransform,
	]);
	useFreeReplaced(built, veilPath);

	const cutoutRect = useDerivedValue<SkRect>(() => {
		const w = halfW.value;
		const h = halfH.value;
		return rect(-w, -h, w * 2, h * 2);
	}, [halfW, halfH]);
	const cutoutRRect = useDerivedValue<SkRRect>(() => {
		const w = halfW.value;
		const h = halfH.value;
		const r = clampSpotlightCornerRadius(w, h, rawCornerRadius);
		return rrect(rect(-w, -h, w * 2, h * 2), r, r);
	}, [halfW, halfH, rawCornerRadius]);

	if (opacity <= 0) return null;

	return (
		<Group>
			<Path path={veilPath} color={dimColor} opacity={dimOpacity * opacity} />
			{borderColor !== null &&
				(shape === "ellipse" ? (
					<Oval
						rect={cutoutRect}
						style="stroke"
						strokeWidth={borderWidth}
						color={borderColor}
						opacity={opacity}
					/>
				) : (
					<RoundedRect
						rect={cutoutRRect}
						style="stroke"
						strokeWidth={borderWidth}
						color={borderColor}
						opacity={opacity}
					/>
				))}
		</Group>
	);
}

const IDENTITY_LOUPE_TRANSFORM: LoupeSubsceneTransform = [
	{ scaleX: 1 },
	{ scaleY: 1 },
	{ rotate: 0 },
	{ scale: 1 },
	{ translateX: 0 },
	{ translateY: 0 },
];

export function LiveLoupe({
	layer,
	live,
	subscene,
}: {
	layer: LoupeLayer;
	live: LiveTransform;
	subscene?: ReactNode;
}) {
	const { id, width, height, zoom, transform } = layer;
	const restingSource = loupeSource(layer);
	const hasExplicitSource = layer.source !== undefined;
	const { x: sourceX, y: sourceY } = restingSource;
	const resting = useResting(
		useMemo(
			() => ({
				...transform,
				halfWidth: width / 2,
				halfHeight: height / 2,
				sourceX,
				sourceY,
				hasExplicitSource,
			}),
			[transform, width, height, sourceX, sourceY, hasExplicitSource],
		),
	);

	const currentTransform = useDerivedValue(() => {
		const fallback = resting.value;
		return liveTransformOf(live, id, fallback);
	}, [live, id, resting]);
	const halfW = useDerivedValue(() => {
		const fallback = resting.value;
		return liveBoxOf(live, id, fallback).halfWidth;
	}, [live, id, resting]);
	const halfH = useDerivedValue(() => {
		const fallback = resting.value;
		return liveBoxOf(live, id, fallback).halfHeight;
	}, [live, id, resting]);
	const liveSource = useDerivedValue<Point>(() => {
		const rest = resting.value;
		if (live.activeId.value === id) {
			if (live.controlActive.value) {
				const candidate = { x: live.controlX.value, y: live.controlY.value };
				return isLoupeSourceDetached(candidate) ? candidate : { x: 0, y: 0 };
			}
			const w = halfW.value;
			const h = halfH.value;
			if (rest.hasExplicitSource && rest.halfWidth > 0 && rest.halfHeight > 0) {
				return {
					x: rest.sourceX * (w / rest.halfWidth),
					y: rest.sourceY * (h / rest.halfHeight),
				};
			}
			return { x: rest.sourceX, y: rest.sourceY };
		}
		if (
			live.activeId.value === SELECTION_GROUP_ID &&
			live.groupIds.value.includes(id) &&
			rest.hasExplicitSource
		) {
			const scale = live.scaleX.value;
			return { x: rest.sourceX * scale, y: rest.sourceY * scale };
		}
		return { x: rest.sourceX, y: rest.sourceY };
	}, [live, id, resting, halfW, halfH]);

	const subsceneTransform = useDerivedValue<LoupeSubsceneTransform>(() => {
		return (
			loupeSubsceneTransform(currentTransform.value, liveSource.value, zoom) ??
			IDENTITY_LOUPE_TRANSFORM
		);
	}, [currentTransform, liveSource, zoom]);
	return (
		<AnimatedLoupe
			layer={layer}
			halfWidth={halfW}
			halfHeight={halfH}
			source={liveSource}
			lens={subscene && <Group transform={subsceneTransform}>{subscene}</Group>}
		/>
	);
}
