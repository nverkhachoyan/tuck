import { type ReactNode, useLayoutEffect } from "react";
import {
	type DerivedValue,
	useDerivedValue,
	useSharedValue,
} from "react-native-reanimated";
import {
	Group,
	ImageFilter,
	Oval,
	Paint,
	Path,
	RoundedRect,
	rect,
	rrect,
	type SkImageFilter,
	type SkPath,
	type SkRect,
	type SkRRect,
} from "react-native-skia";
import type { Point, Size } from "../../document/geometry";
import {
	LOUPE_CONNECTOR_HALO_COLOR,
	LOUPE_INNER_HAIRLINE_COLOR,
	LOUPE_RETICLE_HALO_COLOR,
	loupeConnectorPath,
	loupeConnectorStrokeWidth,
	loupeInnerHairlineRRect,
	loupeLayerClipRect,
	loupeLensRRect,
	loupeReticleDotPath,
	loupeReticlePath,
	loupeReticleStrokeWidth,
} from "../../layers/loupe/LoupeLayerView";
import {
	isLoupeSourceDetached,
	type LoupeLayer,
	type LoupeSubsceneTransform,
	loupeShadowScale,
	loupeSource,
	loupeSubsceneTransform,
} from "../../layers/loupe/loupe";
import { hasLayerShadow, shadowOpacity } from "../../layers/shadow";
import { spotlightVeilPath } from "../../layers/spotlight/SpotlightLayerView";
import {
	clampSpotlightCornerRadius,
	type SpotlightLayer,
	spotlightBorderWidth,
} from "../../layers/spotlight/spotlight";
import { makeDropShadowFilterRaw } from "../../render/shadowFilter";
import {
	type LiveTransform,
	liveBoxOf,
	liveTransformOf,
	SELECTION_GROUP_ID,
} from "../selection/liveTransform";
import { noted, useBuilt, useFreeReplaced } from "../useFreeReplaced";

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

	// Sync resting pose and box in `useLayoutEffect` alongside `live` reset so
	// release never flashes a 1-frame veil mismatch (docs/GOTCHAS.md).
	const resting = useSharedValue({
		x: transform.x,
		y: transform.y,
		scaleX: transform.scaleX,
		scaleY: transform.scaleY,
		rotation: transform.rotation,
		halfWidth: width / 2,
		halfHeight: height / 2,
	});
	useLayoutEffect(() => {
		resting.value = {
			x: transform.x,
			y: transform.y,
			scaleX: transform.scaleX,
			scaleY: transform.scaleY,
			rotation: transform.rotation,
			halfWidth: width / 2,
			halfHeight: height / 2,
		};
	}, [
		resting,
		transform.x,
		transform.y,
		transform.scaleX,
		transform.scaleY,
		transform.rotation,
		width,
		height,
	]);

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
	const hasShadow = hasLayerShadow(layer.shadow);
	return (
		<LiveLoupeBody
			key={hasShadow ? 1 : 0}
			layer={layer}
			live={live}
			subscene={subscene}
			hasShadow={hasShadow}
		/>
	);
}

function LiveLoupeBody({
	layer,
	live,
	subscene,
	hasShadow,
}: {
	layer: LoupeLayer;
	live: LiveTransform;
	subscene?: ReactNode;
	hasShadow: boolean;
}) {
	const {
		id,
		shape,
		width,
		height,
		zoom,
		connector,
		borderColor,
		borderWidth,
		transform,
	} = layer;
	const opacity = layer.opacity ?? 1;
	const rawCornerRadius = shape === "rect" ? (layer.cornerRadius ?? 0) : 0;
	const restingSource = loupeSource(layer);
	const hasExplicitSource = layer.source !== undefined;
	const shadow = hasShadow ? (layer.shadow ?? null) : null;
	const shadowColor = shadow?.color ?? "";
	const shadowBlur = shadow?.blur ?? 0;
	const shadowOffsetX = shadow?.offsetX ?? 0;
	const shadowOffsetY = shadow?.offsetY ?? 0;
	const shadowAlpha = shadow ? shadowOpacity(shadow) : 0;

	// Sync resting pose, box, and source in `useLayoutEffect` alongside `live`
	// reset so release never flashes a 1-frame magnification mismatch.
	const resting = useSharedValue({
		x: transform.x,
		y: transform.y,
		scaleX: transform.scaleX,
		scaleY: transform.scaleY,
		rotation: transform.rotation,
		halfWidth: width / 2,
		halfHeight: height / 2,
		sourceX: restingSource.x,
		sourceY: restingSource.y,
		hasExplicitSource,
	});
	useLayoutEffect(() => {
		resting.value = {
			x: transform.x,
			y: transform.y,
			scaleX: transform.scaleX,
			scaleY: transform.scaleY,
			rotation: transform.rotation,
			halfWidth: width / 2,
			halfHeight: height / 2,
			sourceX: restingSource.x,
			sourceY: restingSource.y,
			hasExplicitSource,
		};
	}, [
		resting,
		transform.x,
		transform.y,
		transform.scaleX,
		transform.scaleY,
		transform.rotation,
		width,
		height,
		restingSource.x,
		restingSource.y,
		hasExplicitSource,
	]);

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

	const showConnector = useDerivedValue(
		() => connector !== false && isLoupeSourceDetached(liveSource.value),
		[connector, liveSource],
	);
	const subsceneTransform = useDerivedValue<LoupeSubsceneTransform>(() => {
		return (
			loupeSubsceneTransform(currentTransform.value, liveSource.value, zoom) ??
			IDENTITY_LOUPE_TRANSFORM
		);
	}, [currentTransform, liveSource, zoom]);
	const lensRRect = useDerivedValue<SkRRect>(
		() => loupeLensRRect(shape, halfW.value, halfH.value, rawCornerRadius),
		[shape, halfW, halfH, rawCornerRadius],
	);
	const innerRRect = useDerivedValue<SkRRect>(
		() =>
			loupeInnerHairlineRRect(
				shape,
				halfW.value,
				halfH.value,
				rawCornerRadius,
				borderWidth,
			),
		[shape, halfW, halfH, rawCornerRadius, borderWidth],
	);

	const built = useBuilt();
	const connectorPath = useDerivedValue<SkPath>(
		() =>
			noted(
				built,
				loupeConnectorPath(
					shape,
					halfW.value,
					halfH.value,
					rawCornerRadius,
					borderWidth,
					liveSource.value,
					showConnector.value,
				),
			),
		[
			built,
			shape,
			rawCornerRadius,
			borderWidth,
			halfW,
			halfH,
			liveSource,
			showConnector,
		],
	);
	const reticlePath = useDerivedValue<SkPath>(
		() =>
			noted(
				built,
				loupeReticlePath(
					halfW.value,
					halfH.value,
					borderWidth,
					liveSource.value,
					showConnector.value,
				),
			),
		[built, borderWidth, halfW, halfH, liveSource, showConnector],
	);
	const reticleDotPath = useDerivedValue<SkPath>(
		() =>
			noted(
				built,
				loupeReticleDotPath(borderWidth, liveSource.value, showConnector.value),
			),
		[built, borderWidth, liveSource, showConnector],
	);
	useFreeReplaced(built, connectorPath, reticlePath, reticleDotPath);

	const shadowBuilt = useBuilt();
	const shadowScaleVal = useDerivedValue(
		() => (hasShadow ? loupeShadowScale(halfW.value * 2, halfH.value * 2) : 0),
		[hasShadow, halfW, halfH],
	);
	const shadowFilterVal = useDerivedValue<SkImageFilter | null>(() => {
		if (!hasShadow) return null;
		return noted(
			shadowBuilt,
			makeDropShadowFilterRaw(
				shadowColor,
				shadowBlur,
				shadowOffsetX,
				shadowOffsetY,
				shadowAlpha,
				shadowScaleVal.value,
			),
		);
	}, [
		hasShadow,
		shadowBuilt,
		shadowColor,
		shadowBlur,
		shadowOffsetX,
		shadowOffsetY,
		shadowAlpha,
		shadowScaleVal,
	]);
	useFreeReplaced(shadowBuilt, shadowFilterVal);

	const clipRect = useDerivedValue<SkRect>(
		() =>
			loupeLayerClipRect(
				halfW.value,
				halfH.value,
				borderWidth,
				liveSource.value,
				showConnector.value,
				shadow,
			),
		[halfW, halfH, borderWidth, liveSource, showConnector, shadow],
	);

	if (opacity <= 0) return null;

	const connectorStroke = loupeConnectorStrokeWidth(borderWidth);
	const reticleStroke = loupeReticleStrokeWidth(borderWidth);

	const content = (
		<Group>
			<Path
				path={connectorPath}
				style="stroke"
				strokeWidth={connectorStroke + 2}
				strokeCap="round"
				color={LOUPE_CONNECTOR_HALO_COLOR}
			/>
			<Path
				path={connectorPath}
				style="stroke"
				strokeWidth={connectorStroke}
				strokeCap="round"
				color={borderColor}
			/>
			<Path
				path={reticlePath}
				style="stroke"
				strokeWidth={reticleStroke + 2}
				color={LOUPE_RETICLE_HALO_COLOR}
			/>
			<Path
				path={reticlePath}
				style="stroke"
				strokeWidth={reticleStroke}
				color={borderColor}
			/>
			<Path path={reticleDotPath} color={borderColor} />
			<Group clip={lensRRect}>
				{subscene && <Group transform={subsceneTransform}>{subscene}</Group>}
			</Group>
			<RoundedRect
				rect={innerRRect}
				style="stroke"
				strokeWidth={1}
				color={LOUPE_INNER_HAIRLINE_COLOR}
			/>
			<RoundedRect
				rect={lensRRect}
				style="stroke"
				strokeWidth={borderWidth}
				color={borderColor}
			/>
		</Group>
	);

	if (hasShadow) {
		return (
			<Group clip={clipRect}>
				<Group
					layer={
						<Paint opacity={opacity < 1 ? opacity : undefined}>
							<ImageFilter
								filter={shadowFilterVal as DerivedValue<SkImageFilter>}
							/>
						</Paint>
					}
				>
					{content}
				</Group>
			</Group>
		);
	}

	if (opacity < 1) {
		return (
			<Group clip={clipRect}>
				<Group layer={<Paint opacity={opacity} />}>{content}</Group>
			</Group>
		);
	}

	return content;
}
