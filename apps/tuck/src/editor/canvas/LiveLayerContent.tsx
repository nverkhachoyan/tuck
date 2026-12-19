import { type ReactNode, useEffect, useLayoutEffect, useMemo } from "react";
import {
	type DerivedValue,
	makeMutable,
	type SharedValue,
	startMapper,
	stopMapper,
	useDerivedValue,
	useSharedValue,
} from "react-native-reanimated";
import {
	BackdropFilter,
	DashPathEffect,
	Group,
	ImageFilter,
	Oval,
	Paint,
	Path,
	Picture,
	Rect,
	RoundedRect,
	rect,
	rrect,
	type SkImage,
	type SkImageFilter,
	Skia,
	type SkPath,
	type SkPicture,
	type SkRect,
	type SkRRect,
} from "react-native-skia";
import { type Point, type Size, transformsEqual } from "../document/geometry";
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
} from "../layers/loupe/LoupeLayerView";
import {
	isLoupeSourceDetached,
	type LoupeLayer,
	type LoupeSubsceneTransform,
	loupeShadowScale,
	loupeSource,
	loupeSubsceneTransform,
} from "../layers/loupe/loupe";
import { RedactionLayerView } from "../layers/redaction/RedactionLayerView";
import type {
	RedactionBox,
	RedactionLayer,
	RedactionMask,
	RedactionStrokes,
} from "../layers/redaction/redaction";
import {
	hasLayerShadow,
	type ShadowReach,
	shadowOpacity,
	shadowReach,
} from "../layers/shadow";
import { roughClipMargin, roughStrokeWidth } from "../layers/shape/roughPath";
import {
	badgeLabelPicture,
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
	type CalloutTail,
	calloutTail,
	defaultCalloutTail,
	isLine,
	type LineShapeKind,
	lineBend,
	lineEndTip,
	lineRouting,
	lineStartTip,
	type ShapeFillMode,
	type ShapeLayer,
	type ShapeStrokeStyle,
	shapeBadgeText,
	shapeFillColor,
	shapeFillMode,
	shapeHasLabel,
	shapeLabelAlign,
	shapeLabelColor,
	shapeLabelFont,
	shapeLabelFontSize,
	shapeRoughSeed,
	shapeShadowScaleForBox,
	shapeShadowScaleForLine,
	shapeStrokeStyle,
	supportsCornerRadius,
	TINT_FILL_OPACITY,
} from "../layers/shape/shape";
import {
	calloutVisualBounds,
	lineBounds,
	shapeBox,
	strokeDashIntervals,
} from "../layers/shape/shapeGeometry";
import { spotlightVeilPath } from "../layers/spotlight/SpotlightLayerView";
import {
	clampSpotlightCornerRadius,
	type SpotlightLayer,
	spotlightBorderWidth,
} from "../layers/spotlight/spotlight";
import { drawingBox } from "../layers/strokes";
import {
	minTextWidth,
	type TextLayer,
	textBackgroundOpacity,
	textBackgroundRadius,
	textBackgroundStyle,
	textCaseOf,
	textLetterSpacing,
	textOutlineWidth,
	textSelectionPadding,
} from "../layers/text/text";
import { layoutTextLayer } from "../layers/text/textLayerLayout";
import {
	getBadgeFallbackTypeface,
	getBadgeTypeface,
	getTextTypeface,
} from "../render/fonts";
import { liveTextPicture } from "../render/liveText";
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
import { makeDropShadowFilterRaw } from "../render/shadowFilter";
import { layoutShapeLabel, shapeLabelLivePicture } from "../render/shapeLabel";
import { strokePath } from "../render/strokePaths";
import { useDecodedImage } from "../render/useDecodedImage";
import {
	type LiveTransform,
	liveBoxOf,
	liveControlYOf,
	liveEndpointHalfLengthOf,
	liveTransformOf,
	SELECTION_GROUP_ID,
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
	const needsBadgeLabel =
		!line &&
		layer.shape === "badge" &&
		(getBadgeTypeface() !== null || getBadgeFallbackTypeface() !== null);
	const needsTextLabel = shapeHasLabel(layer);
	const hasShadow = hasLayerShadow(layer.shadow);
	return (
		<LiveShapePaths
			key={`${strokeStyle}-${filledStroke ? 1 : 0}-${needsFill ? 1 : 0}-${needsStroke ? 1 : 0}-${needsFilledTips ? 1 : 0}-${needsStrokedTips ? 1 : 0}-${needsBadgeLabel ? 1 : 0}-${needsTextLabel ? 1 : 0}-${hasShadow ? 1 : 0}`}
			layer={layer}
			live={live}
			opacity={opacity}
			fillMode={fillMode}
			fillColor={fillColor}
			fillOpacity={fillMode === "tinted" ? TINT_FILL_OPACITY : 1}
			strokeStyle={strokeStyle}
			filledStroke={filledStroke}
			needsFill={needsFill}
			needsStroke={needsStroke}
			needsFilledTips={needsFilledTips}
			needsStrokedTips={needsStrokedTips}
			needsBadgeLabel={needsBadgeLabel}
			needsTextLabel={needsTextLabel}
			hasShadow={hasShadow}
		/>
	);
}

function emptyPicture(): SkPicture {
	"worklet";
	const recorder = Skia.PictureRecorder();
	recorder.beginRecording(Skia.XYWHRect(0, 0, 1, 1));
	const picture = recorder.finishRecordingAsPicture();
	recorder.dispose();
	return picture;
}

function LiveShapePaths({
	layer,
	live,
	opacity,
	fillMode,
	fillColor,
	fillOpacity,
	strokeStyle,
	filledStroke,
	needsFill,
	needsStroke,
	needsFilledTips,
	needsStrokedTips,
	needsBadgeLabel,
	needsTextLabel,
	hasShadow,
}: {
	layer: ShapeLayer;
	live: LiveTransform;
	opacity: number | DerivedValue<number>;
	fillMode: ShapeFillMode;
	fillColor: string | null;
	fillOpacity: number;
	strokeStyle: ShapeStrokeStyle;
	filledStroke: boolean;
	needsFill: boolean;
	needsStroke: boolean;
	needsFilledTips: boolean;
	needsStrokedTips: boolean;
	needsBadgeLabel: boolean;
	needsTextLabel: boolean;
	hasShadow: boolean;
}) {
	const { id, shape, strokeWidth } = layer;
	const line = isLine(layer);
	const isCallout = !line && shape === "callout";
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
	const badgeLabel = !line && shape === "badge" ? shapeBadgeText(layer) : "";
	const badgeFace = needsBadgeLabel ? getBadgeTypeface() : null;
	const badgeFallback = needsBadgeLabel ? getBadgeFallbackTypeface() : null;
	const restingLabelLayout = needsTextLabel ? layoutShapeLabel(layer) : null;
	const restingLabelPic = restingLabelLayout?.picture ?? null;
	const restingLabelBounds = restingLabelLayout?.bounds ?? null;
	const labelText = needsTextLabel ? (layer.label ?? "") : "";
	const labelFontSize = needsTextLabel ? shapeLabelFontSize(layer) : 0;
	const labelColor = needsTextLabel ? shapeLabelColor(layer) : "";
	const labelAlign = needsTextLabel ? shapeLabelAlign(layer) : "center";
	const labelFace = needsTextLabel
		? getTextTypeface(shapeLabelFont(layer))
		: null;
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
	const hasExplicitTail = isCallout && layer.tail !== undefined;
	const restingTail = useMemo(
		() =>
			isCallout ? calloutTail(halfWidth, halfHeight, layer) : { x: 0, y: 0 },
		[isCallout, halfWidth, halfHeight, layer],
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
	const liveTailVal = useDerivedValue<CalloutTail | null>(() => {
		if (!isCallout) return null;
		if (live.activeId.value === id) {
			if (
				live.controlActive.value ||
				Math.abs(live.controlX.value - restingTail.x) > 0.01 ||
				Math.abs(live.controlY.value - restingTail.y) > 0.01
			) {
				return { x: live.controlX.value, y: live.controlY.value };
			}
		}
		const w = halfW.value;
		const h = halfH.value;
		if (
			hasExplicitTail &&
			restingBox.halfWidth > 0 &&
			restingBox.halfHeight > 0
		) {
			return {
				x: restingTail.x * (w / restingBox.halfWidth),
				y: restingTail.y * (h / restingBox.halfHeight),
			};
		}
		return defaultCalloutTail(w, h);
	}, [isCallout, id, restingTail, hasExplicitTail, restingBox, halfW, halfH]);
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
		const tail = liveTailVal.value;
		const params = tail ? { ...boxParams, tail } : boxParams;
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
				params,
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
		liveTailVal,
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
		const tail = liveTailVal.value;
		const params = tail ? { ...boxParams, tail } : boxParams;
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
				params,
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
		liveTailVal,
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
	const labelPictureVal = useDerivedValue<SkPicture | null>(() => {
		if (needsBadgeLabel) {
			const pic = badgeLabelPicture(
				badgeLabel,
				halfW.value,
				halfH.value,
				strokeWidth,
				fillMode,
				layer.color,
				fillColor,
				badgeFace,
				badgeFallback,
			);
			return noted(built, pic ?? emptyPicture());
		}
		if (!needsTextLabel) return null;
		const atRest = line
			? Math.abs(halfLen.value - restingHalfLength) < 0.5 &&
				Math.abs(liveBendVal.value - restingBend) < 0.5
			: Math.abs(halfW.value - restingBox.halfWidth) < 0.5 &&
				Math.abs(halfH.value - restingBox.halfHeight) < 0.5;
		if (atRest && restingLabelPic) {
			return restingLabelPic;
		}
		const liveParams = line
			? {
					startTip,
					endTip,
					routing:
						routing === "straight" && Math.abs(liveBendVal.value) >= 0.01
							? ("curved" as const)
							: routing,
					bend: liveBendVal.value,
				}
			: boxParams;
		const pic = shapeLabelLivePicture(
			labelText,
			shape,
			line ? halfLen.value : halfW.value,
			halfH.value,
			strokeWidth,
			liveParams,
			labelFontSize,
			labelColor,
			labelAlign,
			layer.color,
			labelFace,
		);
		return noted(built, pic ?? emptyPicture());
	}, [
		needsBadgeLabel,
		needsTextLabel,
		badgeLabel,
		labelText,
		shape,
		line,
		halfW,
		halfH,
		halfLen,
		liveBendVal,
		restingBox,
		restingHalfLength,
		restingBend,
		restingLabelPic,
		strokeWidth,
		fillMode,
		layer.color,
		fillColor,
		badgeFace,
		badgeFallback,
		boxParams,
		startTip,
		endTip,
		routing,
		labelFontSize,
		labelColor,
		labelAlign,
		labelFace,
	]);
	useFreeReplaced(
		built,
		strokePathVal,
		secondaryPathVal,
		strokedTipsPathVal,
		labelPictureVal,
	);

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
	const shadow = hasShadow ? (layer.shadow ?? null) : null;
	const shadowColor = shadow?.color ?? "";
	const shadowBlur = shadow?.blur ?? 0;
	const shadowOffsetX = shadow?.offsetX ?? 0;
	const shadowOffsetY = shadow?.offsetY ?? 0;
	const shadowAlpha = shadow ? shadowOpacity(shadow) : 0;
	const shadowBuilt = useBuilt();
	const shadowScaleVal = useDerivedValue(() => {
		if (!hasShadow) return 0;
		return line
			? shapeShadowScaleForLine(halfLen.value * 2, strokeWidth)
			: shapeShadowScaleForBox(halfW.value * 2, halfH.value * 2);
	}, [hasShadow, line, halfLen, halfW, halfH, strokeWidth]);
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
		shadowColor,
		shadowBlur,
		shadowOffsetX,
		shadowOffsetY,
		shadowAlpha,
		shadowScaleVal,
	]);
	useFreeReplaced(shadowBuilt, shadowFilterVal);

	const clipPad = strokeStyle === "rough" ? roughClipMargin(strokeWidth) : 1;
	const clipRect = useDerivedValue<SkRect>(() => {
		let minX: number;
		let minY: number;
		let maxX: number;
		let maxY: number;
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
			minX = -bounds.halfWidth;
			minY = -bounds.halfHeight;
			maxX = bounds.halfWidth;
			maxY = bounds.halfHeight;
			if (needsTextLabel && restingLabelBounds) {
				const dy = bend - restingBend;
				minX = Math.min(minX, restingLabelBounds.minX);
				minY = Math.min(minY, restingLabelBounds.minY + dy);
				maxX = Math.max(maxX, restingLabelBounds.maxX);
				maxY = Math.max(maxY, restingLabelBounds.maxY + dy);
			}
		} else {
			const w = halfW.value;
			const h = halfH.value;
			if (isCallout) {
				const bounds = calloutVisualBounds(
					w,
					h,
					strokeWidth,
					liveTailVal.value ?? defaultCalloutTail(w, h),
				);
				minX = bounds.minX;
				minY = bounds.minY;
				maxX = bounds.maxX;
				maxY = bounds.maxY;
			} else {
				minX = -w;
				minY = -h;
				maxX = w;
				maxY = h;
			}
			if (needsTextLabel && restingLabelBounds) {
				minX = Math.min(minX, restingLabelBounds.minX);
				minY = Math.min(minY, restingLabelBounds.minY);
				maxX = Math.max(maxX, restingLabelBounds.maxX);
				maxY = Math.max(maxY, restingLabelBounds.maxY);
			}
		}
		let padL = clipPad;
		let padT = clipPad;
		let padR = clipPad;
		let padB = clipPad;
		if (hasShadow) {
			const reach = shadowReach(
				{
					color: shadowColor,
					blur: shadowBlur,
					offsetX: shadowOffsetX,
					offsetY: shadowOffsetY,
					opacity: shadowAlpha,
				},
				shadowScaleVal.value,
			);
			padL += reach.left;
			padT += reach.top;
			padR += reach.right;
			padB += reach.bottom;
		}
		return rect(
			minX - padL,
			minY - padT,
			maxX - minX + padL + padR,
			maxY - minY + padT + padB,
		);
	}, [
		line,
		isCallout,
		shape,
		strokeWidth,
		startTip,
		endTip,
		routing,
		halfW,
		halfH,
		halfLen,
		liveBendVal,
		restingBend,
		liveTailVal,
		needsTextLabel,
		restingLabelBounds,
		clipPad,
		hasShadow,
		shadowColor,
		shadowBlur,
		shadowOffsetX,
		shadowOffsetY,
		shadowAlpha,
		shadowScaleVal,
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

	const hasLabel = needsBadgeLabel || needsTextLabel;
	const partCount =
		(needsFill && fillColor !== null ? 1 : 0) +
		(needsStroke ? 1 : 0) +
		(needsFilledTips ? 1 : 0) +
		(needsStrokedTips ? 1 : 0) +
		(hasLabel ? 1 : 0);

	if (hasShadow || partCount > 1) {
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
				{hasLabel && (
					<Picture picture={labelPictureVal as DerivedValue<SkPicture>} />
				)}
			</>
		);
		if (hasShadow) {
			return (
				<Group clip={clipRect}>
					<Group
						layer={
							<Paint opacity={combinedOpacity}>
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

/**
 * Draws a text layer from its committed `SkParagraph` layout at rest (and
 * during move, rotate, or corner scale) with zero extra Skia allocations,
 * switching to a Paragraph-free worklet `SkPicture` only while dragging its
 * left/right width handles.
 */
export function LiveText({
	layer,
	live,
}: {
	layer: TextLayer;
	live: LiveTransform;
}) {
	const {
		id,
		text,
		font,
		fontWeight,
		fontSize,
		color,
		outlineColor,
		backgroundColor,
		align,
	} = layer;
	const outlineWidth = textOutlineWidth(layer);
	const backgroundStyle = textBackgroundStyle(layer);
	const backgroundRadius = textBackgroundRadius(layer);
	const backgroundOpacity = textBackgroundOpacity(layer);
	const letterSpacing = textLetterSpacing(layer);
	const textCase = textCaseOf(layer);
	const shadow = hasLayerShadow(layer.shadow) ? layer.shadow : null;
	const reach = useMemo(
		() => shadowReach(shadow, fontSize),
		[shadow, fontSize],
	);
	const layout = layoutTextLayer(layer);
	const committedText = layout.text;
	const restingBg = shadow ? null : layout.background;
	const { x: padX, y: padY } = textSelectionPadding(
		fontSize,
		backgroundColor !== null,
	);
	const restingHalfWidth = layout.width / 2 + padX;
	const restingHalfHeight = layout.height / 2 + padY;
	const {
		lineHeight,
		lineCount,
		height: restingHeight,
		ascent,
		descent,
		firstBaseline,
	} = layout;
	const typeface = getTextTypeface(font, fontWeight);
	const built = useBuilt();

	// Fresh mutables per committed layout so releasing a width drag lands on the
	// new SkParagraph picture on the same frame as `SceneLayer`'s transform.
	const { picture, restingBgOpacity, lastLiveWidth } = useMemo(
		() => ({
			picture: makeMutable(committedText),
			restingBgOpacity: makeMutable(backgroundOpacity),
			lastLiveWidth: makeMutable(-1),
		}),
		[committedText, backgroundOpacity],
	);

	useEffect(() => {
		const mapperId = startMapper(
			() => {
				"worklet";
				const resizing =
					live.activeId.value === id &&
					live.resizeMode.value === "textWidth" &&
					Math.abs(live.halfWidth.value - restingHalfWidth) > 0.01;
				if (!resizing) {
					if (picture.value !== committedText) picture.value = committedText;
					if (restingBgOpacity.value !== backgroundOpacity) {
						restingBgOpacity.value = backgroundOpacity;
					}
					lastLiveWidth.value = -1;
					return;
				}
				const maxWidth = Math.max(
					minTextWidth(fontSize),
					(live.halfWidth.value - padX) * 2,
				);
				if (
					lastLiveWidth.value >= 0 &&
					Math.abs(maxWidth - lastLiveWidth.value) < 0.25
				) {
					return;
				}
				const livePic = liveTextPicture({
					text,
					font,
					fontSize,
					maxWidth,
					color,
					outlineColor,
					outlineWidth,
					backgroundColor,
					backgroundStyle,
					backgroundRadius,
					backgroundOpacity,
					shadow,
					align,
					lineHeight,
					lineCount,
					restingHeight,
					ascent,
					descent,
					firstBaseline,
					letterSpacing,
					textCase,
					typeface,
				});
				if (!livePic) return;
				lastLiveWidth.value = maxWidth;
				restingBgOpacity.value = 0;
				picture.value = noted(built, livePic);
			},
			[live.activeId, live.resizeMode, live.halfWidth],
			[
				picture as unknown as SharedValue,
				restingBgOpacity as unknown as SharedValue,
				lastLiveWidth as unknown as SharedValue,
			],
		);
		return () => {
			stopMapper(mapperId);
		};
	}, [
		live.activeId,
		live.resizeMode,
		live.halfWidth,
		id,
		text,
		font,
		fontSize,
		color,
		outlineColor,
		outlineWidth,
		backgroundColor,
		backgroundStyle,
		backgroundRadius,
		backgroundOpacity,
		shadow,
		align,
		padX,
		restingHalfWidth,
		lineHeight,
		lineCount,
		restingHeight,
		ascent,
		descent,
		firstBaseline,
		letterSpacing,
		textCase,
		typeface,
		committedText,
		built,
		picture,
		restingBgOpacity,
		lastLiveWidth,
	]);
	useFreeReplaced(built, picture);

	const opacity = layer.opacity ?? 1;
	const content = (
		<>
			{restingBg && backgroundColor && (
				<Path
					path={restingBg}
					color={backgroundColor}
					opacity={restingBgOpacity}
				/>
			)}
			<Picture picture={picture} />
		</>
	);
	if (opacity === 1) return content;

	return (
		<LiveFadedText
			id={id}
			live={live}
			restingHalfWidth={restingHalfWidth}
			restingHalfHeight={restingHalfHeight}
			reach={reach}
			opacity={opacity}
		>
			{content}
		</LiveFadedText>
	);
}

function LiveFadedText({
	id,
	live,
	restingHalfWidth,
	restingHalfHeight,
	reach,
	opacity,
	children,
}: {
	id: string;
	live: LiveTransform;
	restingHalfWidth: number;
	restingHalfHeight: number;
	reach: ShadowReach;
	opacity: number;
	children: ReactNode;
}) {
	const clipRect = useMemo(
		() =>
			makeMutable<SkRect>(
				rect(
					-restingHalfWidth - reach.left,
					-restingHalfHeight - reach.top,
					restingHalfWidth * 2 + reach.left + reach.right,
					restingHalfHeight * 2 + reach.top + reach.bottom,
				),
			),
		[restingHalfWidth, restingHalfHeight, reach],
	);
	useEffect(() => {
		const mapperId = startMapper(
			() => {
				"worklet";
				const w =
					live.activeId.value === id ? live.halfWidth.value : restingHalfWidth;
				const h =
					live.activeId.value === id
						? live.halfHeight.value
						: restingHalfHeight;
				const x = -w - reach.left;
				const y = -h - reach.top;
				const width = w * 2 + reach.left + reach.right;
				const height = h * 2 + reach.top + reach.bottom;
				const shown = clipRect.value;
				if (
					shown.x === x &&
					shown.y === y &&
					shown.width === width &&
					shown.height === height
				) {
					return;
				}
				clipRect.value = rect(x, y, width, height);
			},
			[live.activeId, live.halfWidth, live.halfHeight],
			[clipRect as unknown as SharedValue],
		);
		return () => {
			stopMapper(mapperId);
		};
	}, [
		live.activeId,
		live.halfWidth,
		live.halfHeight,
		id,
		restingHalfWidth,
		restingHalfHeight,
		reach,
		clipRect,
	]);
	return (
		<Group clip={clipRect}>
			<Group layer={<Paint opacity={opacity} />}>{children}</Group>
		</Group>
	);
}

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
