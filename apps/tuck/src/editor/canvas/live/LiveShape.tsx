import { useMemo } from "react";
import { type DerivedValue, useDerivedValue } from "react-native-reanimated";
import {
	Group,
	ImageFilter,
	Paint,
	Path,
	type SkImageFilter,
	type SkPath,
	type SkPicture,
	type SkRect,
} from "react-native-skia";
import { layerBlendMode, type NonNormalBlendMode } from "../../layers/base";
import { roughClipMargin } from "../../layers/shape/roughPath";
import {
	type BoxShapeKind,
	type CalloutTail,
	calloutTail,
	defaultCalloutTail,
	isLine,
	type LineParams,
	type LineRouting,
	type LineShapeKind,
	type LineTip,
	lineBend,
	lineEndTip,
	lineRouting,
	lineStartTip,
	type ShapeLayer,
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
} from "../../layers/shape/shape";
import {
	shapeBox,
	strokeDashIntervals,
} from "../../layers/shape/shapeGeometry";
import {
	getBadgeFallbackTypeface,
	getBadgeTypeface,
	getTextTypeface,
} from "../../render/fonts";
import {
	layoutShapeLabel,
	shapeLabelLivePicture,
} from "../../render/shapeLabel";
import {
	badgeLabelPicture,
	shapeFilledTipsPath,
	shapeMidlinePath,
	shapeStrokedTipsPath,
	shapeStrokePath,
} from "../../render/shapePaths";
import {
	type BoundLineSources,
	type LiveTransform,
	liveBoundLinePose,
	liveBoxOf,
	liveControlYOf,
	liveEndpointHalfLengthOf,
} from "../selection/liveTransform";
import {
	emptyPicture,
	noted,
	useBuilt,
	useFreeReplaced,
} from "../useFreeReplaced";
import {
	buildLiveBoxFillPath,
	expandBoundsWithShadow,
	LiveShapeParts,
	LiveShapeStroke,
	LiveShapeStrokedTips,
	type LiveShapeStyle,
	liveShapeBounds,
	liveShapeStyleKey,
	paintedShapeStrokeWidth,
	resolveLiveShapeStyle,
	useLiveShapeShadowFilter,
} from "./LiveShapeParts";

function liveLineParams(
	startTip: LineTip,
	endTip: LineTip,
	routing: LineRouting,
	bend: number,
): LineParams {
	"worklet";
	return {
		startTip,
		endTip,
		routing:
			routing === "straight" && Math.abs(bend) >= 0.01 ? "curved" : routing,
		bend,
	};
}

export function LiveShape({
	layer,
	live,
	boundEndpoints,
	opacity = 1,
}: {
	layer: ShapeLayer;
	live: LiveTransform;
	boundEndpoints?: BoundLineSources | null;
	opacity?: number | DerivedValue<number>;
}) {
	const line = isLine(layer);
	const appearance = resolveLiveShapeStyle({
		shape: layer.shape,
		color: layer.color,
		fillMode: shapeFillMode(layer),
		fillColor: shapeFillColor(layer),
		strokeStyle: shapeStrokeStyle(layer),
		roughSeed: shapeRoughSeed(layer),
		cornerRadius:
			!line && supportsCornerRadius(layer.shape)
				? (layer.cornerRadius ?? 0)
				: 0,
		lineParams: line ? layer : null,
		shadow: layer.shadow,
		needsTextLabel: shapeHasLabel(layer),
		splitLineStroke: true,
	});
	return (
		<LiveShapePaths
			key={liveShapeStyleKey(appearance)}
			layer={layer}
			live={live}
			boundEndpoints={boundEndpoints}
			opacity={opacity}
			appearance={appearance}
		/>
	);
}

function LiveShapePaths({
	layer,
	live,
	boundEndpoints,
	opacity,
	appearance,
}: {
	layer: ShapeLayer;
	live: LiveTransform;
	boundEndpoints?: BoundLineSources | null;
	opacity: number | DerivedValue<number>;
	appearance: LiveShapeStyle;
}) {
	const {
		fillMode,
		fillColor,
		fillOpacity,
		strokeStyle,
		filledStroke,
		roughSeed,
		cornerRadius,
		needsFill,
		needsStroke,
		needsFilledTips,
		needsStrokedTips,
		needsBadgeLabel,
		needsTextLabel,
		hasShadow,
	} = appearance;
	const { id, shape, strokeWidth } = layer;
	const line = isLine(layer);
	const isCallout = !line && shape === "callout";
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
	const halfLen = useDerivedValue(() => {
		if (!line) return restingHalfLength;
		if (boundEndpoints) {
			const bound = liveBoundLinePose(
				live,
				id,
				layer.transform,
				restingHalfLength * 2,
				boundEndpoints,
			);
			if (bound) return bound.halfLength;
		}
		return liveEndpointHalfLengthOf(live, id, restingHalfLength);
	}, [line, id, restingHalfLength, boundEndpoints, layer.transform]);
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
			const lineParams = liveLineParams(
				startTip,
				endTip,
				routing,
				liveBendVal.value,
			);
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
			return noted(
				built,
				shapeFilledTipsPath(
					shape as LineShapeKind,
					halfLen.value,
					strokeWidth,
					liveLineParams(startTip, endTip, routing, liveBendVal.value),
				),
			);
		}
		if (!needsFill) return null;
		const tail = liveTailVal.value;
		const params = tail ? { ...boxParams, tail } : boxParams;
		return noted(
			built,
			buildLiveBoxFillPath(
				shape as BoxShapeKind,
				halfW.value,
				halfH.value,
				strokeWidth,
				cornerRadius,
				strokeStyle,
				roughSeed,
				needsStroke,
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
		return noted(
			built,
			shapeStrokedTipsPath(
				shape as LineShapeKind,
				halfLen.value,
				strokeWidth,
				liveLineParams(startTip, endTip, routing, liveBendVal.value),
			),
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
		if (atRest && restingLabelPic) return restingLabelPic;
		const liveParams = line
			? liveLineParams(startTip, endTip, routing, liveBendVal.value)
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

	const paintedStrokeWidth = useDerivedValue(
		() =>
			paintedShapeStrokeWidth(
				line,
				strokeWidth,
				strokeStyle,
				halfW.value * 2,
				halfH.value * 2,
			),
		[line, strokeWidth, strokeStyle, halfW, halfH],
	);
	const dashIntervals = useMemo(
		() => strokeDashIntervals(strokeStyle, strokeWidth),
		[strokeStyle, strokeWidth],
	);

	const layerOpacity = layer.opacity ?? 1;
	const blendMode = layerBlendMode(layer);
	const blend: NonNormalBlendMode | undefined =
		blendMode === "normal" ? undefined : blendMode;
	const shadowScaleVal = useDerivedValue(() => {
		if (!hasShadow) return 0;
		return line
			? shapeShadowScaleForLine(halfLen.value * 2, strokeWidth)
			: shapeShadowScaleForBox(halfW.value * 2, halfH.value * 2);
	}, [hasShadow, line, halfLen, halfW, halfH, strokeWidth]);
	const {
		shadowFilterVal,
		shadowColor,
		shadowBlur,
		shadowOffsetX,
		shadowOffsetY,
		shadowAlpha,
	} = useLiveShapeShadowFilter(layer.shadow, hasShadow, shadowScaleVal);

	const clipPad = strokeStyle === "rough" ? roughClipMargin(strokeWidth) : 1;
	const clipRect = useDerivedValue<SkRect>(() => {
		const bend = line ? liveBendVal.value : 0;
		const bounds = liveShapeBounds(
			shape,
			line,
			line ? halfLen.value : halfW.value,
			halfH.value,
			strokeWidth,
			line ? liveLineParams(startTip, endTip, routing, bend) : null,
			isCallout
				? (liveTailVal.value ?? defaultCalloutTail(halfW.value, halfH.value))
				: null,
		);
		let { minX, minY, maxX, maxY } = bounds;
		if (needsTextLabel && restingLabelBounds) {
			const dy = line ? bend - restingBend : 0;
			minX = Math.min(minX, restingLabelBounds.minX);
			minY = Math.min(minY, restingLabelBounds.minY + dy);
			maxX = Math.max(maxX, restingLabelBounds.maxX);
			maxY = Math.max(maxY, restingLabelBounds.maxY + dy);
		}
		return expandBoundsWithShadow(
			minX,
			minY,
			maxX,
			maxY,
			clipPad,
			hasShadow,
			shadowColor,
			shadowBlur,
			shadowOffsetX,
			shadowOffsetY,
			shadowAlpha,
			shadowScaleVal.value,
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

	const hasLabel = needsBadgeLabel || needsTextLabel;
	const partCount =
		(needsFill && fillColor !== null ? 1 : 0) +
		(needsStroke ? 1 : 0) +
		(needsFilledTips ? 1 : 0) +
		(needsStrokedTips ? 1 : 0) +
		(hasLabel ? 1 : 0);

	if (hasShadow || partCount > 1) {
		const content = (
			<LiveShapeParts
				appearance={appearance}
				color={layer.color}
				strokeWidth={strokeWidth}
				strokePathVal={strokePathVal}
				secondaryPathVal={secondaryPathVal}
				strokedTipsPathVal={strokedTipsPathVal}
				labelPictureVal={labelPictureVal}
				paintedStrokeWidth={paintedStrokeWidth}
				dashIntervals={dashIntervals}
			/>
		);
		if (hasShadow) {
			return (
				<Group clip={clipRect}>
					<Group
						layer={
							<Paint opacity={combinedOpacity} blendMode={blend}>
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
		if (typeof opacity === "number" && opacity * layerOpacity === 1 && !blend) {
			return content;
		}
		return (
			<Group clip={clipRect}>
				<Group layer={<Paint opacity={combinedOpacity} blendMode={blend} />}>
					{content}
				</Group>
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
					blendMode={blend}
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
					blendMode={blend}
				/>
			</Group>
		);
	}

	if (needsStrokedTips) {
		return (
			<Group opacity={opacity}>
				<LiveShapeStrokedTips
					strokedTipsPathVal={strokedTipsPathVal}
					color={layer.color}
					strokeWidth={strokeWidth}
					opacity={layer.opacity}
					blendMode={blend}
				/>
			</Group>
		);
	}

	return (
		<Group opacity={opacity}>
			<LiveShapeStroke
				filledStroke={filledStroke}
				strokePathVal={strokePathVal}
				color={layer.color}
				paintedStrokeWidth={paintedStrokeWidth}
				dashIntervals={dashIntervals}
				opacity={layer.opacity}
				blendMode={blend}
			/>
		</Group>
	);
}
