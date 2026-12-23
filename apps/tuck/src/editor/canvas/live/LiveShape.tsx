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
import { useResting } from "./useResting";

function liveLineParams(
	{
		startTip,
		endTip,
		routing,
	}: { startTip: LineTip; endTip: LineTip; routing: LineRouting },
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
	const { id, shape, strokeWidth, color } = layer;
	const line = isLine(layer);
	const sides = line ? undefined : layer.sides;
	const points = line ? undefined : layer.points;
	const innerRatio = line ? undefined : layer.innerRatio;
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
	const restingLabel = useResting(
		useMemo(
			() => ({
				badge: badgeLabel,
				badgeFace,
				badgeFallback,
				fillMode,
				fillColor,
				layerColor: color,
				text: labelText,
				fontSize: labelFontSize,
				color: labelColor,
				align: labelAlign,
				face: labelFace,
				picture: restingLabelPic,
				bounds: restingLabelBounds,
			}),
			[
				badgeLabel,
				badgeFace,
				badgeFallback,
				fillMode,
				fillColor,
				color,
				labelText,
				labelFontSize,
				labelColor,
				labelAlign,
				labelFace,
				restingLabelPic,
				restingLabelBounds,
			],
		),
	);

	const startTip = line ? lineStartTip(layer) : "none";
	const endTip = line ? lineEndTip(layer.shape, layer) : "none";
	const routing = line ? lineRouting(layer) : "straight";
	const restingOutline = useResting(
		useMemo(
			() => ({
				shape,
				strokeWidth,
				strokeStyle,
				roughSeed,
				cornerRadius,
				startTip,
				endTip,
				routing,
				boxParams: line ? null : { sides, points, innerRatio },
			}),
			[
				shape,
				strokeWidth,
				strokeStyle,
				roughSeed,
				cornerRadius,
				startTip,
				endTip,
				routing,
				line,
				sides,
				points,
				innerRatio,
			],
		),
	);

	const bend = line ? lineBend(layer) : 0;
	const halfLength = line ? layer.length / 2 : 0;
	const { halfWidth, halfHeight } = shapeBox(layer);
	const isCallout = !line && shape === "callout";
	const hasExplicitTail = isCallout && layer.tail !== undefined;
	const { x: tailX, y: tailY } = isCallout
		? calloutTail(halfWidth, halfHeight, layer)
		: { x: 0, y: 0 };
	const restingSize = useResting(
		useMemo(
			() => ({
				halfWidth,
				halfHeight,
				halfLength,
				bend,
				tail: isCallout
					? { x: tailX, y: tailY, explicit: hasExplicitTail }
					: null,
			}),
			[
				halfWidth,
				halfHeight,
				halfLength,
				bend,
				isCallout,
				tailX,
				tailY,
				hasExplicitTail,
			],
		),
	);
	const { transform } = layer;
	const restingBinding = useResting(
		useMemo(
			() => (boundEndpoints ? { transform, sources: boundEndpoints } : null),
			[transform, boundEndpoints],
		),
	);

	const built = useBuilt();
	const halfW = useDerivedValue(
		() => liveBoxOf(live, id, restingSize.value).halfWidth,
		[live, id, restingSize],
	);
	const halfH = useDerivedValue(
		() => liveBoxOf(live, id, restingSize.value).halfHeight,
		[live, id, restingSize],
	);
	const halfLen = useDerivedValue(() => {
		const resting = restingSize.value.halfLength;
		if (!line) return resting;
		const binding = restingBinding.value;
		const bound = binding
			? liveBoundLinePose(
					live,
					id,
					binding.transform,
					resting * 2,
					binding.sources,
				)
			: null;
		return bound?.halfLength ?? liveEndpointHalfLengthOf(live, id, resting);
	}, [live, line, id, restingSize, restingBinding]);
	const liveBendVal = useDerivedValue(
		() => (line ? liveControlYOf(live, id, restingSize.value.bend) : 0),
		[live, line, id, restingSize],
	);
	const liveTailVal = useDerivedValue<CalloutTail | null>(() => {
		const resting = restingSize.value;
		const tail = resting.tail;
		if (!tail) return null;
		if (live.activeId.value === id) {
			if (
				live.controlActive.value ||
				Math.abs(live.controlX.value - tail.x) > 0.01 ||
				Math.abs(live.controlY.value - tail.y) > 0.01
			) {
				return { x: live.controlX.value, y: live.controlY.value };
			}
		}
		const w = halfW.value;
		const h = halfH.value;
		if (tail.explicit && resting.halfWidth > 0 && resting.halfHeight > 0) {
			return {
				x: tail.x * (w / resting.halfWidth),
				y: tail.y * (h / resting.halfHeight),
			};
		}
		return defaultCalloutTail(w, h);
	}, [live, id, restingSize, halfW, halfH]);
	const strokePathVal = useDerivedValue<SkPath | null>(() => {
		if (!needsStroke) return null;
		const outline = restingOutline.value;
		if (line) {
			const lineParams = liveLineParams(outline, liveBendVal.value);
			const builtPath =
				outline.strokeStyle === "rough"
					? shapeStrokePath(
							outline.shape,
							halfLen.value,
							halfH.value,
							outline.strokeWidth,
							0,
							"rough",
							outline.roughSeed,
							lineParams,
						)
					: shapeMidlinePath(
							outline.shape,
							halfLen.value,
							halfH.value,
							outline.strokeWidth,
							0,
							outline.strokeStyle,
							lineParams,
						);
			return noted(built, builtPath);
		}
		const tail = liveTailVal.value;
		return noted(
			built,
			shapeStrokePath(
				outline.shape,
				halfW.value,
				halfH.value,
				outline.strokeWidth,
				outline.cornerRadius,
				outline.strokeStyle,
				outline.roughSeed,
				tail ? { ...outline.boxParams, tail } : outline.boxParams,
			),
		);
	}, [
		needsStroke,
		line,
		restingOutline,
		halfW,
		halfH,
		halfLen,
		liveBendVal,
		liveTailVal,
	]);
	// `needsFill` (boxes) and `needsFilledTips` (lines) are mutually exclusive.
	const secondaryPathVal = useDerivedValue<SkPath | null>(() => {
		const outline = restingOutline.value;
		if (needsFilledTips && line) {
			return noted(
				built,
				shapeFilledTipsPath(
					outline.shape as LineShapeKind,
					halfLen.value,
					outline.strokeWidth,
					liveLineParams(outline, liveBendVal.value),
				),
			);
		}
		if (!needsFill) return null;
		const tail = liveTailVal.value;
		return noted(
			built,
			buildLiveBoxFillPath(
				outline.shape as BoxShapeKind,
				halfW.value,
				halfH.value,
				outline.strokeWidth,
				outline.cornerRadius,
				outline.strokeStyle,
				outline.roughSeed,
				needsStroke,
				tail ? { ...outline.boxParams, tail } : outline.boxParams,
			),
		);
	}, [
		needsFill,
		needsFilledTips,
		needsStroke,
		line,
		restingOutline,
		halfW,
		halfH,
		halfLen,
		liveBendVal,
		liveTailVal,
	]);
	const strokedTipsPathVal = useDerivedValue<SkPath | null>(() => {
		if (!needsStrokedTips || !line) return null;
		const outline = restingOutline.value;
		return noted(
			built,
			shapeStrokedTipsPath(
				outline.shape as LineShapeKind,
				halfLen.value,
				outline.strokeWidth,
				liveLineParams(outline, liveBendVal.value),
			),
		);
	}, [needsStrokedTips, line, restingOutline, halfLen, liveBendVal]);
	const labelPictureVal = useDerivedValue<SkPicture | null>(() => {
		const label = restingLabel.value;
		const outline = restingOutline.value;
		if (needsBadgeLabel) {
			const pic = badgeLabelPicture(
				label.badge,
				halfW.value,
				halfH.value,
				outline.strokeWidth,
				label.fillMode,
				label.layerColor,
				label.fillColor,
				label.badgeFace,
				label.badgeFallback,
			);
			return noted(built, pic ?? emptyPicture());
		}
		if (!needsTextLabel) return null;
		const resting = restingSize.value;
		const atRest = line
			? Math.abs(halfLen.value - resting.halfLength) < 0.5 &&
				Math.abs(liveBendVal.value - resting.bend) < 0.5
			: Math.abs(halfW.value - resting.halfWidth) < 0.5 &&
				Math.abs(halfH.value - resting.halfHeight) < 0.5;
		if (atRest && label.picture) return label.picture;
		const pic = shapeLabelLivePicture(
			label.text,
			outline.shape,
			line ? halfLen.value : halfW.value,
			halfH.value,
			outline.strokeWidth,
			line ? liveLineParams(outline, liveBendVal.value) : outline.boxParams,
			label.fontSize,
			label.color,
			label.align,
			label.layerColor,
			label.face,
		);
		return noted(built, pic ?? emptyPicture());
	}, [
		needsBadgeLabel,
		needsTextLabel,
		line,
		restingLabel,
		restingOutline,
		restingSize,
		halfW,
		halfH,
		halfLen,
		liveBendVal,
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
				restingOutline.value.strokeWidth,
				restingOutline.value.strokeStyle,
				halfW.value * 2,
				halfH.value * 2,
			),
		[line, restingOutline, halfW, halfH],
	);
	const dashIntervals = useMemo(
		() => strokeDashIntervals(strokeStyle, strokeWidth),
		[strokeStyle, strokeWidth],
	);

	const layerOpacity = layer.opacity ?? 1;
	const restingOpacity = useResting(layerOpacity);
	const blendMode = layerBlendMode(layer);
	const blend: NonNormalBlendMode | undefined =
		blendMode === "normal" ? undefined : blendMode;
	const shadowScaleVal = useDerivedValue(() => {
		if (!hasShadow) return 0;
		return line
			? shapeShadowScaleForLine(
					halfLen.value * 2,
					restingOutline.value.strokeWidth,
				)
			: shapeShadowScaleForBox(halfW.value * 2, halfH.value * 2);
	}, [hasShadow, line, halfLen, halfW, halfH, restingOutline]);
	const {
		shadowFilterVal,
		shadowColor,
		shadowBlur,
		shadowOffsetX,
		shadowOffsetY,
		shadowAlpha,
	} = useLiveShapeShadowFilter(layer.shadow, hasShadow, shadowScaleVal);

	const clipRect = useDerivedValue<SkRect>(() => {
		const outline = restingOutline.value;
		const bounds = liveShapeBounds(
			outline.shape,
			line,
			line ? halfLen.value : halfW.value,
			halfH.value,
			outline.strokeWidth,
			line ? liveLineParams(outline, liveBendVal.value) : null,
			liveTailVal.value,
		);
		let { minX, minY, maxX, maxY } = bounds;
		const labelBounds = restingLabel.value.bounds;
		if (labelBounds) {
			const dy = line ? liveBendVal.value - restingSize.value.bend : 0;
			minX = Math.min(minX, labelBounds.minX);
			minY = Math.min(minY, labelBounds.minY + dy);
			maxX = Math.max(maxX, labelBounds.maxX);
			maxY = Math.max(maxY, labelBounds.maxY + dy);
		}
		return expandBoundsWithShadow(
			minX,
			minY,
			maxX,
			maxY,
			outline.strokeStyle === "rough"
				? roughClipMargin(outline.strokeWidth)
				: 1,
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
		restingOutline,
		restingLabel,
		restingSize,
		halfW,
		halfH,
		halfLen,
		liveBendVal,
		liveTailVal,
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
			(typeof opacity === "number" ? opacity : opacity.value) *
			restingOpacity.value,
		[opacity, restingOpacity],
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
				color={color}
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
					color={color}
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
					color={color}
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
				color={color}
				paintedStrokeWidth={paintedStrokeWidth}
				dashIntervals={dashIntervals}
				opacity={layer.opacity}
				blendMode={blend}
			/>
		</Group>
	);
}
