import { useCallback, useMemo } from "react";
import {
	type DerivedValue,
	useAnimatedReaction,
} from "react-native-reanimated";
import {
	ClipOp,
	processTransform3d,
	rect,
	type SkCanvas,
	Skia,
} from "react-native-skia";
import { scheduleOnRN } from "react-native-worklets";
import { hapticTick } from "@/platform/haptics";
import { shortSide } from "../../document/geometry";
import { identityTransform } from "../../layers/base";
import { toTransformList } from "../../layers/layerTransform";
import { type LayerShadow, shadowOpacity } from "../../layers/shadow";
import {
	CONNECTOR_SNAP_PX,
	type ConnectorPortTarget,
	nearestConnectorPort,
} from "../../layers/shape/connectorBindings";
import { type LineFrame, lineSide } from "../../layers/shape/elbowRoute";
import { lineReach } from "../../layers/shape/lineGeometry";
import { roughClipMargin } from "../../layers/shape/roughPath";
import {
	type BoxShapeKind,
	calloutTail,
	isLineShape,
	type LineShapeKind,
	lineRouting,
	newShapeStyle,
	shapeBadgeText,
	shapeShadowScaleForBox,
	shapeShadowScaleForLine,
	startingBend,
	supportsCornerRadius,
} from "../../layers/shape/shape";
import { strokeDashIntervals } from "../../layers/shape/shapeGeometry";
import { drawShapeParts } from "../../render/drawShapeParts";
import { getBadgeFallbackTypeface, getBadgeTypeface } from "../../render/fonts";
import { makeDropShadowFilter } from "../../render/shadowFilter";
import {
	badgeLabelPicture,
	shapeFilledTipsPath,
	shapeStrokedTipsPath,
	shapeStrokePath,
} from "../../render/shapePaths";
import { strokePath } from "../../render/strokePaths";
import type { CanvasTool } from "../input/canvasTool";
import {
	buildLiveBoxFillPath,
	expandBoundsWithShadow,
	liveShapeBounds,
	paintedShapeStrokeWidth,
	resolveLiveShapeStyle,
} from "../live/LiveShapeParts";
import { shapeFromDrag, snappedLinePlacement } from "../selection/shapeDrag";
import {
	dragEnds,
	type LiveStroke,
	type StrokeRenderer,
	unlanded,
} from "./strokeTypes";
import { UnlandedStrokes } from "./UnlandedStrokes";

type DrawShapeTool = Extract<CanvasTool, { type: "drawShape" }>;

function snapToPorts(
	points: number[],
	targets: readonly ConnectorPortTarget[],
	scale: number,
) {
	"worklet";
	const [from, to] = dragEnds(points);
	const radius = CONNECTOR_SNAP_PX / Math.max(0.01, scale);
	return {
		from,
		to,
		start: nearestConnectorPort(from, targets, radius),
		end: nearestConnectorPort(to, targets, radius),
	};
}

function saveShadowLayer(canvas: SkCanvas, shadow: LayerShadow, scale: number) {
	"worklet";
	const filter = makeDropShadowFilter(shadow, scale);
	const paint = Skia.Paint();
	paint.setImageFilter(filter);
	canvas.saveLayer(paint);
	paint.dispose();
	filter.dispose();
}

const NO_TARGETS: readonly ConnectorPortTarget[] = [];

// The port the line being drawn would connect to.
function LivePort({
	stroke,
	viewScale,
}: {
	stroke: LiveStroke;
	viewScale: DerivedValue<number>;
}) {
	useAnimatedReaction(
		() => {
			const points = unlanded(stroke);
			if (points.length === 0 || stroke.singleHeld?.value) return null;
			const targets = stroke.connectorTargets?.value ?? NO_TARGETS;
			const { start, end } = snapToPorts(points, targets, viewScale.value);
			const hit = end ?? start;
			const target = hit && targets.find(({ id }) => id === hit.layerId);
			return hit && target ? { target, activeAnchor: hit.anchor } : null;
		},
		(port, previous) => {
			if (!stroke.live) return;
			stroke.live.connectorPort.value = port;
			if (
				port &&
				(port.target.id !== previous?.target.id ||
					port.activeAnchor !== previous.activeAnchor)
			) {
				scheduleOnRN(hapticTick);
			}
		},
		[stroke, viewScale],
	);
	return null;
}

function LiveNewShapes({
	stroke,
	tool,
	viewScale,
	canvasShortSide,
}: {
	stroke: LiveStroke;
	tool: DrawShapeTool;
	viewScale: DerivedValue<number>;
	canvasShortSide: number;
}) {
	const { shape, style } = tool;
	const line = isLineShape(shape);
	const connects = line && stroke.connectorTargets !== undefined;
	const look = useMemo(() => {
		const fillMode = line ? "outline" : (style.fillMode ?? "outline");
		const { color, shadow, strokeWidth } = style;
		const live = resolveLiveShapeStyle({
			shape,
			color,
			fillMode,
			fillColor: fillMode === "outline" ? null : (style.fill ?? color),
			strokeStyle: style.strokeStyle ?? "solid",
			roughSeed: style.roughSeed ?? 1,
			cornerRadius: supportsCornerRadius(shape) ? (style.cornerRadius ?? 0) : 0,
			lineParams: line ? style : null,
			shadow,
		});
		return {
			...live,
			shadow: live.hasShadow ? (shadow ?? null) : null,
			dashIntervals: strokeDashIntervals(live.strokeStyle, strokeWidth),
			routing: line ? lineRouting(style) : ("straight" as const),
			badgeText: live.needsBadgeLabel ? shapeBadgeText(style) : null,
			badgeFace: live.needsBadgeLabel ? getBadgeTypeface() : null,
			badgeFallback: live.needsBadgeLabel ? getBadgeFallbackTypeface() : null,
		};
	}, [line, shape, style]);
	const { connectorTargets, singleHeld, shiftHeld, altHeld } = stroke;
	const draw = useCallback(
		(canvas: SkCanvas, points: number[]) => {
			"worklet";
			const { color, strokeWidth } = style;
			const { cornerRadius, fillColor, roughSeed, shadow, strokeStyle } = look;
			if (points.length === 0) {
				const empty = strokePath([]);
				canvas.save();
				if (shadow) {
					canvas.clipRect(rect(0, 0, 1, 1), ClipOp.Intersect, true);
					saveShadowLayer(canvas, shadow, shapeShadowScaleForBox(0, 0));
				}
				drawShapeParts(
					canvas,
					{
						fill: look.needsFill ? empty : null,
						stroke: look.needsStroke ? empty : null,
						filledTips: look.needsFilledTips ? empty : null,
						strokedTips: look.needsStrokedTips ? empty : null,
						badgeLabel: null,
					},
					{
						...look,
						color,
						paintedStrokeWidth: strokeWidth,
						tipStrokeWidth: strokeWidth,
					},
				);
				if (shadow) canvas.restore();
				canvas.restore();
				empty.dispose();
				return;
			}
			const snap = snapToPorts(
				points,
				line && !singleHeld?.value
					? (connectorTargets?.value ?? NO_TARGETS)
					: NO_TARGETS,
				viewScale.value,
			);
			const modifiers = {
				shift: shiftHeld?.value ?? false,
				alt: altHeld?.value ?? false,
			};
			const { from, to, start, end } = snap;
			const { x, y, width, height, rotation } =
				start || end
					? snappedLinePlacement(
							start ? start.point : from,
							end ? end.point : to,
							start !== null,
							end !== null,
							modifiers,
						)
					: shapeFromDrag(shape, from, to, modifiers);
			if (width === 0) return;
			const frame: LineFrame = {
				rotation,
				startSide: lineSide(start?.anchor),
				endSide: lineSide(end?.anchor),
			};
			let drawn = style;
			if (!line) {
				drawn = newShapeStyle(shape, { width, height }, style, canvasShortSide);
			} else if (style.bend === undefined) {
				const bend = startingBend(look.routing, width, strokeWidth, frame);
				drawn = { ...style, bend };
			}
			const halfWidth = width / 2;
			const halfHeight = height / 2;
			const parts = {
				fill:
					look.needsFill && height > 0
						? buildLiveBoxFillPath(
								shape as BoxShapeKind,
								halfWidth,
								halfHeight,
								strokeWidth,
								cornerRadius,
								strokeStyle,
								roughSeed,
								look.needsStroke,
								drawn,
							)
						: null,
				stroke: look.needsStroke
					? shapeStrokePath(
							shape,
							halfWidth,
							line ? lineReach(shape, strokeWidth) : halfHeight,
							strokeWidth,
							cornerRadius,
							strokeStyle,
							roughSeed,
							drawn,
							frame,
						)
					: null,
				filledTips: look.needsFilledTips
					? shapeFilledTipsPath(
							shape as LineShapeKind,
							halfWidth,
							strokeWidth,
							drawn,
							frame,
						)
					: null,
				strokedTips: look.needsStrokedTips
					? shapeStrokedTipsPath(
							shape as LineShapeKind,
							halfWidth,
							strokeWidth,
							drawn,
							frame,
						)
					: null,
				badgeLabel:
					look.badgeText !== null
						? badgeLabelPicture(
								look.badgeText,
								halfWidth,
								halfHeight,
								strokeWidth,
								look.fillMode,
								color,
								fillColor,
								look.badgeFace,
								look.badgeFallback,
							)
						: null,
			};
			canvas.save();
			canvas.concat(
				processTransform3d(
					toTransformList({ ...identityTransform, x, y, rotation }),
				),
			);
			if (shadow) {
				const scale = line
					? shapeShadowScaleForLine(width, strokeWidth)
					: shapeShadowScaleForBox(width, height);
				const bounds = liveShapeBounds(
					shape,
					line,
					halfWidth,
					halfHeight,
					strokeWidth,
					line ? drawn : null,
					frame,
					shape === "callout"
						? calloutTail(halfWidth, halfHeight, drawn)
						: null,
				);
				canvas.clipRect(
					expandBoundsWithShadow(
						bounds.minX,
						bounds.minY,
						bounds.maxX,
						bounds.maxY,
						strokeStyle === "rough"
							? roughClipMargin(shape, halfWidth, halfHeight, strokeWidth)
							: 1,
						true,
						shadow.color,
						shadow.blur,
						shadow.offsetX,
						shadow.offsetY,
						shadowOpacity(shadow),
						scale,
					),
					ClipOp.Intersect,
					true,
				);
				saveShadowLayer(canvas, shadow, scale);
			}
			drawShapeParts(canvas, parts, {
				...look,
				color,
				paintedStrokeWidth: paintedShapeStrokeWidth(
					line,
					strokeWidth,
					strokeStyle,
					width,
					height,
				),
				tipStrokeWidth: strokeWidth,
			});
			if (shadow) canvas.restore();
			canvas.restore();
			for (const part of Object.values(parts)) part?.dispose();
		},
		[
			shape,
			style,
			line,
			look,
			canvasShortSide,
			viewScale,
			connectorTargets,
			singleHeld,
			shiftHeld,
			altHeld,
		],
	);
	return (
		<>
			{connects && <LivePort stroke={stroke} viewScale={viewScale} />}
			<UnlandedStrokes stroke={stroke} draw={draw} />
		</>
	);
}

export const drawShapeStrokeRenderer: StrokeRenderer<DrawShapeTool> = {
	renderNewLayer: (stroke, tool, viewScale, documentSize) =>
		documentSize ? (
			<LiveNewShapes
				stroke={stroke}
				tool={tool}
				viewScale={viewScale}
				canvasShortSide={shortSide(documentSize)}
			/>
		) : null,
};
