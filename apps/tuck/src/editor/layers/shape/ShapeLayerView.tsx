import {
	BlendMode,
	DashPathEffect,
	Group,
	Paint,
	PaintStyle,
	Path,
	Picture,
	rect,
	Skia,
	type SkPath,
	type SkPicture,
	StrokeCap,
	StrokeJoin,
} from "react-native-skia";
import { getBadgeFallbackTypeface, getBadgeTypeface } from "../../render/fonts";
import {
	colorWithOpacity,
	makeDropShadowFilter,
} from "../../render/shadowFilter";
import {
	layoutShapeLabel,
	type ShapeLabelLayout,
} from "../../render/shapeLabel";
import {
	badgeLabelPicture,
	shapeFilledTipsPath,
	shapeNeedsFilledTips,
	shapeNeedsStroke,
	shapeNeedsStrokedTips,
	shapeStrokedTipsPath,
	shapeStrokeIsFilled,
	shapeStrokePath,
	shapeStyledFillPath,
} from "../../render/shapePaths";
import { freeWhenCollected } from "../../render/skiaMemory";
import { layerBlendMode, type NonNormalBlendMode } from "../base";
import { hasLayerShadow, type LayerShadow, shadowReach } from "../shadow";
import { lineFrame } from "./elbowRoute";
import { roughClipMargin, roughStrokeWidth } from "./roughPath";
import {
	calloutTail,
	isLine,
	type ShapeLayer,
	shapeBadgeText,
	shapeFillColor,
	shapeFillMode,
	shapeHasLabel,
	shapeRoughSeed,
	shapeShadowScale,
	shapeStrokeStyle,
	supportsCornerRadius,
	TINT_FILL_OPACITY,
} from "./shape";
import {
	calloutVisualBounds,
	outlineThickness,
	shapeBox,
	strokeDashIntervals,
} from "./shapeGeometry";

type ShapePaths = {
	fill: SkPath | null;
	stroke: SkPath | null;
	filledTips: SkPath | null;
	strokedTips: SkPath | null;
	badgeLabel: SkPicture | null;
	shadowPicture: {
		picture: SkPicture;
		labelPicture: SkPicture | null;
	} | null;
};

type ClipBounds = {
	minX: number;
	minY: number;
	maxX: number;
	maxY: number;
};

export const SKIA_BLEND_MODE: Record<NonNormalBlendMode, BlendMode> = {
	multiply: BlendMode.Multiply,
	screen: BlendMode.Screen,
	overlay: BlendMode.Overlay,
	softLight: BlendMode.SoftLight,
	darken: BlendMode.Darken,
	lighten: BlendMode.Lighten,
};

function recordShadowedShape(
	built: ShapePaths,
	layer: ShapeLayer,
	shadow: LayerShadow,
	scale: number,
	fillColor: string | null,
	fillOpacity: number,
	filledStroke: boolean,
	paintedStrokeWidth: number,
	thickness: number,
	dashIntervals: [number, number] | null,
	clipBox: ClipBounds,
	clipPad: number,
	textLabel: ShapeLabelLayout | null,
	opacity: number,
	blend: NonNormalBlendMode | undefined,
): SkPicture {
	const reach = shadowReach(shadow, scale);
	const recX = clipBox.minX - clipPad - reach.left;
	const recY = clipBox.minY - clipPad - reach.top;
	const recW =
		clipBox.maxX - clipBox.minX + clipPad * 2 + reach.left + reach.right;
	const recH =
		clipBox.maxY - clipBox.minY + clipPad * 2 + reach.top + reach.bottom;

	const recorder = Skia.PictureRecorder();
	const canvas = recorder.beginRecording(Skia.XYWHRect(recX, recY, recW, recH));
	const filter = makeDropShadowFilter(shadow, scale);
	const shadowPaint = Skia.Paint();
	shadowPaint.setImageFilter(filter);
	if (opacity < 1) {
		shadowPaint.setAlphaf(opacity);
	}
	if (blend) {
		shadowPaint.setBlendMode(SKIA_BLEND_MODE[blend]);
	}
	// Draw fill, stroke, tips, and embedded label/badge inside one drop-shadow
	// saved layer so the whole shape casts a single unified shadow without
	// double-darkening where stroke meets fill or label (or at opacity < 1).
	canvas.saveLayer(shadowPaint);
	if (built.fill && fillColor) {
		const fillPaint = Skia.Paint();
		fillPaint.setAntiAlias(true);
		fillPaint.setStyle(PaintStyle.Fill);
		fillPaint.setColor(colorWithOpacity(fillColor, fillOpacity));
		canvas.drawPath(built.fill, fillPaint);
		fillPaint.dispose();
	}
	if (built.stroke) {
		const strokePaint = Skia.Paint();
		strokePaint.setAntiAlias(true);
		strokePaint.setColor(Skia.Color(layer.color));
		let dashEffect: ReturnType<typeof Skia.PathEffect.MakeDash> | null = null;
		if (filledStroke) {
			strokePaint.setStyle(PaintStyle.Fill);
		} else {
			strokePaint.setStyle(PaintStyle.Stroke);
			strokePaint.setStrokeWidth(paintedStrokeWidth);
			strokePaint.setStrokeCap(StrokeCap.Round);
			strokePaint.setStrokeJoin(StrokeJoin.Round);
			if (dashIntervals) {
				dashEffect = Skia.PathEffect.MakeDash(dashIntervals, 0);
				strokePaint.setPathEffect(dashEffect);
			}
		}
		canvas.drawPath(built.stroke, strokePaint);
		dashEffect?.dispose();
		strokePaint.dispose();
	}
	if (built.filledTips) {
		const tipPaint = Skia.Paint();
		tipPaint.setAntiAlias(true);
		tipPaint.setStyle(PaintStyle.Fill);
		tipPaint.setColor(Skia.Color(layer.color));
		canvas.drawPath(built.filledTips, tipPaint);
		tipPaint.dispose();
	}
	if (built.strokedTips) {
		const tipPaint = Skia.Paint();
		tipPaint.setAntiAlias(true);
		tipPaint.setStyle(PaintStyle.Stroke);
		tipPaint.setStrokeWidth(thickness);
		tipPaint.setStrokeCap(StrokeCap.Round);
		tipPaint.setStrokeJoin(StrokeJoin.Round);
		tipPaint.setColor(Skia.Color(layer.color));
		canvas.drawPath(built.strokedTips, tipPaint);
		tipPaint.dispose();
	}
	if (built.badgeLabel) {
		canvas.drawPicture(built.badgeLabel);
	}
	if (textLabel) {
		canvas.drawPicture(textLabel.picture);
	}
	canvas.restore();
	shadowPaint.dispose();
	filter.dispose();
	const picture = freeWhenCollected(recorder.finishRecordingAsPicture());
	recorder.dispose();
	return picture;
}

// A layer's paths never change in place, and the editor's crop preview and
// export draw the same layer objects.
const paths = new WeakMap<ShapeLayer, ShapePaths>();

export function ShapeLayerView({ layer }: { layer: ShapeLayer }) {
	const fillMode = shapeFillMode(layer);
	const fillColor = shapeFillColor(layer);
	const strokeStyle = shapeStrokeStyle(layer);
	const roughSeed = shapeRoughSeed(layer);
	const box = shapeBox(layer);
	const { halfWidth, halfHeight } = box;
	const line = isLine(layer);
	const halfLen = line ? layer.length / 2 : halfWidth;
	const frame = lineFrame(layer);
	let built = paths.get(layer);
	if (!built) {
		const cornerRadius =
			!line && supportsCornerRadius(layer.shape)
				? (layer.cornerRadius ?? 0)
				: 0;
		const needsFill = !line && fillColor !== null;
		const needsStroke = shapeNeedsStroke(
			layer.shape,
			fillMode,
			fillColor,
			layer.color,
			strokeStyle,
		);
		const needsFilledTips = shapeNeedsFilledTips(
			layer.shape,
			strokeStyle,
			line ? layer : null,
		);
		const needsStrokedTips = shapeNeedsStrokedTips(
			layer.shape,
			strokeStyle,
			line ? layer : null,
		);
		const inset = Math.min(layer.strokeWidth, halfWidth, halfHeight);
		const strokeCoversAll = halfWidth <= inset || halfHeight <= inset;
		const badgePic =
			!line && layer.shape === "badge"
				? badgeLabelPicture(
						shapeBadgeText(layer),
						halfWidth,
						halfHeight,
						layer.strokeWidth,
						fillMode,
						layer.color,
						fillColor,
						getBadgeTypeface(),
						getBadgeFallbackTypeface(),
					)
				: null;
		built = {
			fill:
				!line && needsFill && !(needsStroke && strokeCoversAll)
					? freeWhenCollected(
							shapeStyledFillPath(
								layer.shape,
								halfWidth,
								halfHeight,
								cornerRadius,
								needsStroke ? inset / 2 : 0,
								layer.strokeWidth,
								strokeStyle,
								roughSeed,
								layer,
							),
						)
					: null,
			stroke: needsStroke
				? freeWhenCollected(
						shapeStrokePath(
							layer.shape,
							halfLen,
							halfHeight,
							layer.strokeWidth,
							cornerRadius,
							strokeStyle,
							roughSeed,
							layer,
							frame,
						),
					)
				: null,
			filledTips:
				line && needsFilledTips
					? freeWhenCollected(
							shapeFilledTipsPath(
								layer.shape,
								halfLen,
								layer.strokeWidth,
								layer,
								frame,
							),
						)
					: null,
			strokedTips:
				line && needsStrokedTips
					? freeWhenCollected(
							shapeStrokedTipsPath(
								layer.shape,
								halfLen,
								layer.strokeWidth,
								layer,
								frame,
							),
						)
					: null,
			badgeLabel: badgePic ? freeWhenCollected(badgePic) : null,
			shadowPicture: null,
		};
		paths.set(layer, built);
	}

	const opacity = layer.opacity ?? 1;
	const blendMode = layerBlendMode(layer);
	const blend: NonNormalBlendMode | undefined =
		blendMode === "normal" ? undefined : blendMode;
	const fillOpacity = fillMode === "tinted" ? TINT_FILL_OPACITY : 1;
	const thickness = line
		? layer.strokeWidth
		: outlineThickness(box, layer.strokeWidth);
	const dashIntervals = strokeDashIntervals(strokeStyle, thickness);
	const paintedStrokeWidth =
		strokeStyle === "rough" ? roughStrokeWidth(thickness) : thickness;
	const clipPad =
		strokeStyle === "rough"
			? roughClipMargin(layer.shape, halfWidth, halfHeight, layer.strokeWidth)
			: 1;
	const filledStroke = shapeStrokeIsFilled(
		layer.shape,
		strokeStyle,
		line ? layer : null,
	);

	const renderStroke = (
		strokeOpacity?: number,
		blendMode?: NonNormalBlendMode,
	) => {
		if (!built.stroke) return null;
		if (filledStroke) {
			return (
				<Path
					path={built.stroke}
					color={layer.color}
					opacity={strokeOpacity}
					blendMode={blendMode}
				/>
			);
		}
		return (
			<Path
				path={built.stroke}
				color={layer.color}
				opacity={strokeOpacity}
				blendMode={blendMode}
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

	const renderStrokedTips = (
		tipOpacity?: number,
		blendMode?: NonNormalBlendMode,
	) =>
		built.strokedTips && (
			<Path
				path={built.strokedTips}
				color={layer.color}
				opacity={tipOpacity}
				blendMode={blendMode}
				style="stroke"
				strokeWidth={thickness}
				strokeCap="round"
				strokeJoin="round"
			/>
		);

	const textLabel = shapeHasLabel(layer) ? layoutShapeLabel(layer) : null;
	const shadow = hasLayerShadow(layer.shadow) ? layer.shadow : null;

	const resolveClipBox = (): ClipBounds => {
		const baseClip =
			!line && layer.shape === "callout"
				? calloutVisualBounds(
						halfWidth,
						halfHeight,
						layer.strokeWidth,
						calloutTail(halfWidth, halfHeight, layer),
					)
				: {
						minX: -halfWidth,
						minY: -halfHeight,
						maxX: halfWidth,
						maxY: halfHeight,
					};
		return textLabel
			? {
					minX: Math.min(baseClip.minX, textLabel.bounds.minX),
					minY: Math.min(baseClip.minY, textLabel.bounds.minY),
					maxX: Math.max(baseClip.maxX, textLabel.bounds.maxX),
					maxY: Math.max(baseClip.maxY, textLabel.bounds.maxY),
				}
			: baseClip;
	};

	if (shadow) {
		if (opacity <= 0) return null;
		const labelPic = textLabel?.picture ?? null;
		if (!built.shadowPicture || built.shadowPicture.labelPicture !== labelPic) {
			built.shadowPicture = {
				picture: recordShadowedShape(
					built,
					layer,
					shadow,
					shapeShadowScale(layer),
					fillColor,
					fillOpacity,
					filledStroke,
					paintedStrokeWidth,
					thickness,
					dashIntervals,
					resolveClipBox(),
					clipPad,
					textLabel,
					opacity,
					blend,
				),
				labelPicture: labelPic,
			};
		}
		return <Picture picture={built.shadowPicture.picture} />;
	}

	const partCount =
		(built.fill !== null && fillColor !== null ? 1 : 0) +
		(built.stroke !== null ? 1 : 0) +
		(built.filledTips !== null ? 1 : 0) +
		(built.strokedTips !== null ? 1 : 0) +
		(built.badgeLabel !== null ? 1 : 0) +
		(textLabel !== null ? 1 : 0);

	if (partCount > 1) {
		const content = (
			<>
				{built.fill && fillColor && (
					<Path path={built.fill} color={fillColor} opacity={fillOpacity} />
				)}
				{renderStroke()}
				{built.filledTips && (
					<Path path={built.filledTips} color={layer.color} />
				)}
				{renderStrokedTips()}
				{built.badgeLabel && <Picture picture={built.badgeLabel} />}
				{textLabel && <Picture picture={textLabel.picture} />}
			</>
		);
		if (opacity === 1 && !blend) return content;
		// Isolate multi-path shapes before applying layer opacity/blend so stroke/
		// tips/badge numerals/embedded labels composite once without double-blending.
		const clipBox = resolveClipBox();
		return (
			<Group
				clip={rect(
					clipBox.minX - clipPad,
					clipBox.minY - clipPad,
					clipBox.maxX - clipBox.minX + clipPad * 2,
					clipBox.maxY - clipBox.minY + clipPad * 2,
				)}
			>
				<Group
					layer={
						<Paint
							opacity={opacity < 1 ? opacity : undefined}
							blendMode={blend}
						/>
					}
				>
					{content}
				</Group>
			</Group>
		);
	}

	if (built.fill && fillColor) {
		return (
			<Path
				path={built.fill}
				color={fillColor}
				opacity={opacity * fillOpacity}
				blendMode={blend}
			/>
		);
	}
	if (built.stroke) {
		return renderStroke(opacity, blend);
	}
	if (built.filledTips) {
		return (
			<Path
				path={built.filledTips}
				color={layer.color}
				opacity={opacity}
				blendMode={blend}
			/>
		);
	}
	if (built.strokedTips) {
		return renderStrokedTips(opacity, blend);
	}
	return null;
}
