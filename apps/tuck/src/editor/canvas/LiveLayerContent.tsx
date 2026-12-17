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
	DashPathEffect,
	Group,
	ImageFilter,
	Paint,
	Path,
	Picture,
	Rect,
	rect,
	type SkImage,
	type SkPath,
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
import { roughClipMargin, roughStrokeWidth } from "../layers/shape/roughPath";
import {
	shapeFilledTipsPath,
	shapeMidlinePath,
	shapeNeedsFilledTips,
	shapeNeedsStroke,
	shapeNeedsStrokedTips,
	shapeStrokedTipsPath,
	shapeStrokeIsFilled,
	shapeStrokePath,
	shapeStyledFillPath,
} from "../layers/shape/ShapeLayerView";
import {
	type BoxShapeKind,
	isLine,
	type LineShapeKind,
	lineBend,
	lineEndTip,
	lineRouting,
	lineStartTip,
	type ShapeLayer,
	type ShapeStrokeStyle,
	shapeFillColor,
	shapeFillMode,
	shapeRoughSeed,
	shapeStrokeStyle,
	supportsCornerRadius,
	TINT_FILL_OPACITY,
} from "../layers/shape/shape";
import {
	lineBounds,
	shapeBox,
	strokeDashIntervals,
} from "../layers/shape/shapeGeometry";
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
import { strokePath } from "../render/strokePaths";
import { useDecodedImage } from "../render/useDecodedImage";
import {
	type LiveTransform,
	liveBoxOf,
	liveControlYOf,
	liveEndpointHalfLengthOf,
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
	opacity?: number | DerivedValue<number>;
}) {
	const line = isLine(layer);
	const fillMode = shapeFillMode(layer);
	const fillColor = shapeFillColor(layer);
	const strokeStyle = shapeStrokeStyle(layer);
	const needsFill = !line && fillColor !== null;
	const needsStroke = shapeNeedsStroke(
		layer.shape,
		fillMode,
		fillColor,
		layer.color,
		strokeStyle,
	);
	// Live lines always render as stroked shaft + separate tips so dragging a
	// straight line's midpoint control handle bends it at 60fps on the UI thread
	// without switching Skia path modes mid-gesture.
	const filledStroke = line
		? false
		: shapeStrokeIsFilled(layer.shape, strokeStyle);
	const needsFilledTips = shapeNeedsFilledTips(
		layer.shape,
		strokeStyle,
		line ? layer : null,
		false,
	);
	const needsStrokedTips = shapeNeedsStrokedTips(
		layer.shape,
		strokeStyle,
		line ? layer : null,
	);
	return (
		<LiveShapePaths
			key={`${strokeStyle}-${filledStroke ? 1 : 0}-${needsFill ? 1 : 0}-${needsStroke ? 1 : 0}-${needsFilledTips ? 1 : 0}-${needsStrokedTips ? 1 : 0}`}
			layer={layer}
			live={live}
			opacity={opacity}
			fillColor={fillColor}
			fillOpacity={fillMode === "tinted" ? TINT_FILL_OPACITY : 1}
			strokeStyle={strokeStyle}
			filledStroke={filledStroke}
			needsFill={needsFill}
			needsStroke={needsStroke}
			needsFilledTips={needsFilledTips}
			needsStrokedTips={needsStrokedTips}
		/>
	);
}

function LiveShapePaths({
	layer,
	live,
	opacity,
	fillColor,
	fillOpacity,
	strokeStyle,
	filledStroke,
	needsFill,
	needsStroke,
	needsFilledTips,
	needsStrokedTips,
}: {
	layer: ShapeLayer;
	live: LiveTransform;
	opacity: number | DerivedValue<number>;
	fillColor: string | null;
	fillOpacity: number;
	strokeStyle: ShapeStrokeStyle;
	filledStroke: boolean;
	needsFill: boolean;
	needsStroke: boolean;
	needsFilledTips: boolean;
	needsStrokedTips: boolean;
}) {
	const { id, shape, strokeWidth } = layer;
	const line = isLine(layer);
	const roughSeed = shapeRoughSeed(layer);
	const cornerRadius =
		!line && supportsCornerRadius(layer.shape) ? (layer.cornerRadius ?? 0) : 0;
	const sides = line ? undefined : layer.sides;
	const points = line ? undefined : layer.points;
	const innerRatio = line ? undefined : layer.innerRatio;
	const boxParams = useMemo(
		() => (line ? null : { sides, points, innerRatio }),
		[line, sides, points, innerRatio],
	);
	const startTip = line ? lineStartTip(layer) : "none";
	const endTip = line ? lineEndTip(layer.shape, layer) : "none";
	const routing = line ? lineRouting(layer) : "straight";
	const restingBend = line ? lineBend(layer) : 0;
	const restingHalfLength = line ? layer.length / 2 : 0;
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
	const halfLen = useDerivedValue(
		() =>
			line
				? liveEndpointHalfLengthOf(live, id, restingHalfLength)
				: restingHalfLength,
		[line, id, restingHalfLength],
	);
	const liveBendVal = useDerivedValue(
		() => (line ? liveControlYOf(live, id, restingBend) : 0),
		[line, id, restingBend],
	);
	const strokePathVal = useDerivedValue<SkPath | null>(() => {
		if (!needsStroke) return null;
		if (line) {
			const bend = liveBendVal.value;
			const effectiveRouting =
				routing === "straight" && Math.abs(bend) >= 0.01 ? "curved" : routing;
			const lineParams = {
				startTip,
				endTip,
				routing: effectiveRouting,
				bend,
			};
			const builtPath =
				strokeStyle === "rough"
					? shapeStrokePath(
							shape,
							halfLen.value,
							halfH.value,
							strokeWidth,
							0,
							"rough",
							roughSeed,
							lineParams,
						)
					: shapeMidlinePath(
							shape,
							halfLen.value,
							halfH.value,
							strokeWidth,
							0,
							strokeStyle,
							lineParams,
						);
			return noted(built, builtPath);
		}
		return noted(
			built,
			shapeStrokePath(
				shape,
				halfW.value,
				halfH.value,
				strokeWidth,
				cornerRadius,
				strokeStyle,
				roughSeed,
				boxParams,
			),
		);
	}, [
		needsStroke,
		line,
		shape,
		strokeWidth,
		cornerRadius,
		strokeStyle,
		roughSeed,
		boxParams,
		startTip,
		endTip,
		routing,
		halfW,
		halfH,
		halfLen,
		liveBendVal,
	]);
	// `needsFill` (boxes) and `needsFilledTips` (lines) are mutually exclusive.
	const secondaryPathVal = useDerivedValue<SkPath | null>(() => {
		if (needsFilledTips && line) {
			const bend = liveBendVal.value;
			const effectiveRouting =
				routing === "straight" && Math.abs(bend) >= 0.01 ? "curved" : routing;
			return noted(
				built,
				shapeFilledTipsPath(
					shape as LineShapeKind,
					halfLen.value,
					strokeWidth,
					{
						startTip,
						endTip,
						routing: effectiveRouting,
						bend,
					},
				),
			);
		}
		if (!needsFill) return null;
		const w = halfW.value;
		const h = halfH.value;
		const inset = needsStroke ? Math.min(strokeWidth, w, h) : 0;
		if (needsStroke && (w <= inset || h <= inset)) {
			return noted(built, strokePath([]));
		}
		return noted(
			built,
			shapeStyledFillPath(
				shape as BoxShapeKind,
				w,
				h,
				cornerRadius,
				needsStroke ? inset / 2 : 0,
				strokeStyle,
				roughSeed,
				boxParams,
			),
		);
	}, [
		needsFill,
		needsFilledTips,
		needsStroke,
		line,
		shape,
		strokeWidth,
		cornerRadius,
		strokeStyle,
		roughSeed,
		boxParams,
		startTip,
		endTip,
		routing,
		halfW,
		halfH,
		halfLen,
		liveBendVal,
	]);
	const strokedTipsPathVal = useDerivedValue<SkPath | null>(() => {
		if (!needsStrokedTips || !line) return null;
		const bend = liveBendVal.value;
		const effectiveRouting =
			routing === "straight" && Math.abs(bend) >= 0.01 ? "curved" : routing;
		return noted(
			built,
			shapeStrokedTipsPath(shape as LineShapeKind, halfLen.value, strokeWidth, {
				startTip,
				endTip,
				routing: effectiveRouting,
				bend,
			}),
		);
	}, [
		needsStrokedTips,
		line,
		shape,
		strokeWidth,
		startTip,
		endTip,
		routing,
		halfLen,
		liveBendVal,
	]);
	useFreeReplaced(built, strokePathVal, secondaryPathVal, strokedTipsPathVal);

	const paintedStrokeWidth = useDerivedValue(() => {
		const thickness = line
			? strokeWidth
			: Math.min(strokeWidth, halfW.value * 2, halfH.value * 2);
		return strokeStyle === "rough" ? roughStrokeWidth(thickness) : thickness;
	}, [line, strokeWidth, strokeStyle, halfW, halfH]);
	const dashIntervals = useMemo(
		() => strokeDashIntervals(strokeStyle, strokeWidth),
		[strokeStyle, strokeWidth],
	);

	const layerOpacity = layer.opacity ?? 1;
	const clipPad = strokeStyle === "rough" ? roughClipMargin(strokeWidth) : 1;
	const clipRect = useDerivedValue<SkRect>(() => {
		if (line) {
			const bend = liveBendVal.value;
			const effectiveRouting =
				routing === "straight" && Math.abs(bend) >= 0.01 ? "curved" : routing;
			const bounds = lineBounds(
				shape as LineShapeKind,
				halfLen.value,
				strokeWidth,
				{ startTip, endTip, routing: effectiveRouting, bend },
			);
			return rect(
				-bounds.halfWidth - clipPad,
				-bounds.halfHeight - clipPad,
				bounds.halfWidth * 2 + clipPad * 2,
				bounds.halfHeight * 2 + clipPad * 2,
			);
		}
		const w = halfW.value;
		const h = halfH.value;
		return rect(
			-w - clipPad,
			-h - clipPad,
			w * 2 + clipPad * 2,
			h * 2 + clipPad * 2,
		);
	}, [
		line,
		shape,
		strokeWidth,
		startTip,
		endTip,
		routing,
		halfW,
		halfH,
		halfLen,
		liveBendVal,
		clipPad,
	]);
	const combinedOpacity = useDerivedValue(
		() =>
			(typeof opacity === "number" ? opacity : opacity.value) * layerOpacity,
		[opacity, layerOpacity],
	);

	const renderStroke = (strokeOpacity?: number) => {
		if (filledStroke) {
			return (
				<Path
					path={strokePathVal as DerivedValue<SkPath>}
					color={layer.color}
					opacity={strokeOpacity}
				/>
			);
		}
		return (
			<Path
				path={strokePathVal as DerivedValue<SkPath>}
				color={layer.color}
				opacity={strokeOpacity}
				style="stroke"
				strokeWidth={paintedStrokeWidth}
				strokeCap="round"
				strokeJoin="round"
			>
				{dashIntervals && (
					<DashPathEffect intervals={dashIntervals} phase={0} />
				)}
			</Path>
		);
	};

	const renderStrokedTips = (tipOpacity?: number) =>
		needsStrokedTips && (
			<Path
				path={strokedTipsPathVal as DerivedValue<SkPath>}
				color={layer.color}
				opacity={tipOpacity}
				style="stroke"
				strokeWidth={strokeWidth}
				strokeCap="round"
				strokeJoin="round"
			/>
		);

	const partCount =
		(needsFill && fillColor !== null ? 1 : 0) +
		(needsStroke ? 1 : 0) +
		(needsFilledTips ? 1 : 0) +
		(needsStrokedTips ? 1 : 0);

	if (partCount > 1) {
		const content = (
			<>
				{needsFill && fillColor && (
					<Path
						path={secondaryPathVal as DerivedValue<SkPath>}
						color={fillColor}
						opacity={fillOpacity}
					/>
				)}
				{needsStroke && renderStroke()}
				{needsFilledTips && (
					<Path
						path={secondaryPathVal as DerivedValue<SkPath>}
						color={layer.color}
					/>
				)}
				{renderStrokedTips()}
			</>
		);
		if (typeof opacity === "number" && opacity * layerOpacity === 1) {
			return content;
		}
		return (
			<Group clip={clipRect}>
				<Group layer={<Paint opacity={combinedOpacity} />}>{content}</Group>
			</Group>
		);
	}

	if (needsFill && fillColor) {
		return (
			<Group opacity={opacity}>
				<Path
					path={secondaryPathVal as DerivedValue<SkPath>}
					color={fillColor}
					opacity={layerOpacity * fillOpacity}
				/>
			</Group>
		);
	}

	if (needsFilledTips) {
		return (
			<Group opacity={opacity}>
				<Path
					path={secondaryPathVal as DerivedValue<SkPath>}
					color={layer.color}
					opacity={layer.opacity}
				/>
			</Group>
		);
	}

	if (needsStrokedTips) {
		return <Group opacity={opacity}>{renderStrokedTips(layer.opacity)}</Group>;
	}

	return <Group opacity={opacity}>{renderStroke(layer.opacity)}</Group>;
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
