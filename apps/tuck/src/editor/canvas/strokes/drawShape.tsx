import { useMemo } from "react";
import {
	type DerivedValue,
	useAnimatedReaction,
	useDerivedValue,
} from "react-native-reanimated";
import {
	Group,
	ImageFilter,
	Paint,
	rect,
	type SkImageFilter,
	type SkPath,
	type SkPicture,
	type SkRect,
} from "react-native-skia";
import { scheduleOnRN } from "react-native-worklets";
import { hapticTick } from "@/platform/haptics";
import { shortSide } from "../../document/geometry";
import { identityTransform } from "../../layers/base";
import { toTransformList } from "../../layers/layerTransform";
import {
	CONNECTOR_SNAP_PX,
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
import { getBadgeFallbackTypeface, getBadgeTypeface } from "../../render/fonts";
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
	LiveShapeParts,
	type LiveShapeStyle,
	liveShapeBounds,
	liveShapeStyleKey,
	paintedShapeStrokeWidth,
	resolveLiveShapeStyle,
	useLiveShapeShadowFilter,
} from "../live/LiveShapeParts";
import { shapeFromDrag, snappedLinePlacement } from "../selection/shapeDrag";
import {
	emptyPicture,
	noted,
	useBuilt,
	useFreeReplaced,
} from "../useFreeReplaced";
import {
	dragEnds,
	type LiveStroke,
	type StrokeRenderer,
	unlanded,
} from "./strokeTypes";

type DrawShapeTool = Extract<CanvasTool, { type: "drawShape" }>;

function LiveNewShape({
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
	const fillMode = line ? "outline" : (style.fillMode ?? "outline");
	const appearance = resolveLiveShapeStyle({
		shape,
		color: style.color,
		fillMode,
		fillColor: fillMode === "outline" ? null : (style.fill ?? style.color),
		strokeStyle: style.strokeStyle ?? "solid",
		roughSeed: style.roughSeed ?? 1,
		cornerRadius: supportsCornerRadius(shape) ? (style.cornerRadius ?? 0) : 0,
		lineParams: line ? style : null,
		shadow: style.shadow,
	});

	return (
		<LiveNewShapePaths
			key={liveShapeStyleKey(appearance)}
			stroke={stroke}
			tool={tool}
			viewScale={viewScale}
			canvasShortSide={canvasShortSide}
			appearance={appearance}
		/>
	);
}

function LiveNewShapePaths({
	stroke,
	tool,
	viewScale,
	canvasShortSide,
	appearance,
}: {
	stroke: LiveStroke;
	tool: DrawShapeTool;
	viewScale: DerivedValue<number>;
	canvasShortSide: number;
	appearance: LiveShapeStyle;
}) {
	const {
		fillMode,
		fillColor,
		strokeStyle,
		roughSeed,
		cornerRadius,
		needsFill,
		needsStroke,
		needsFilledTips,
		needsStrokedTips,
		needsBadgeLabel,
		hasShadow,
	} = appearance;
	const { shape, style } = tool;
	const line = isLineShape(shape);
	const routing = line ? lineRouting(style) : "straight";
	const badgeLabel = shape === "badge" ? shapeBadgeText(style) : "";
	const badgeFace = needsBadgeLabel ? getBadgeTypeface() : null;
	const badgeFallback = needsBadgeLabel ? getBadgeFallbackTypeface() : null;
	const snappedLine = useDerivedValue(() => {
		const points = unlanded(stroke);
		if (points.length === 0) return null;
		const [rawFrom, rawTo] = dragEnds(points);
		if (!line || !stroke.connectorTargets || stroke.singleHeld?.value) {
			return {
				from: rawFrom,
				to: rawTo,
				startSnapped: false,
				endSnapped: false,
				startSide: null,
				endSide: null,
				portState: null,
				portKey: "",
			};
		}
		const snapRadius = CONNECTOR_SNAP_PX / Math.max(0.01, viewScale.value);
		const targets = stroke.connectorTargets.value;
		const startHit = nearestConnectorPort(rawFrom, targets, snapRadius);
		const endHit = nearestConnectorPort(rawTo, targets, snapRadius);
		const activeHit = endHit ?? startHit;
		const matchedTarget = activeHit
			? (targets.find((target) => target.id === activeHit.layerId) ?? null)
			: null;
		return {
			from: startHit ? startHit.point : rawFrom,
			to: endHit ? endHit.point : rawTo,
			startSnapped: startHit !== null,
			endSnapped: endHit !== null,
			startSide: lineSide(startHit?.anchor),
			endSide: lineSide(endHit?.anchor),
			portState:
				activeHit && matchedTarget
					? { target: matchedTarget, activeAnchor: activeHit.anchor }
					: null,
			portKey: activeHit ? `${activeHit.layerId}:${activeHit.anchor}` : "",
		};
	}, [line, stroke, viewScale]);
	useAnimatedReaction(
		() => {
			const snap = snappedLine.value;
			return snap ? snap.portKey : "";
		},
		(now, prev) => {
			if (!line || !stroke.live) return;
			const snap = snappedLine.value;
			stroke.live.connectorPort.value = snap ? snap.portState : null;
			if (now !== "" && now !== (prev ?? "")) {
				scheduleOnRN(hapticTick);
			}
		},
		[line, stroke, snappedLine],
	);
	const placement = useDerivedValue(() => {
		const snap = snappedLine.value;
		if (!snap) return null;
		const modifiers = {
			shift: stroke.shiftHeld?.value ?? false,
			alt: stroke.altHeld?.value ?? false,
		};
		if (line && (snap.startSnapped || snap.endSnapped)) {
			return snappedLinePlacement(
				snap.from,
				snap.to,
				snap.startSnapped,
				snap.endSnapped,
				modifiers,
			);
		}
		return shapeFromDrag(shape, snap.from, snap.to, modifiers);
	}, [line, shape, stroke, snappedLine]);
	const transform = useDerivedValue(() => {
		const { x = 0, y = 0, rotation = 0 } = placement.value ?? {};
		return toTransformList({ ...identityTransform, x, y, rotation });
	});
	const frameVal = useDerivedValue(
		(): LineFrame => ({
			rotation: placement.value?.rotation ?? 0,
			startSide: snappedLine.value?.startSide ?? null,
			endSide: snappedLine.value?.endSide ?? null,
		}),
	);
	const drawn = useDerivedValue(() => {
		if (!line) {
			const shown = placement.value;
			return shown
				? newShapeStyle(shape, shown, style, canvasShortSide)
				: style;
		}
		if (style.bend !== undefined) return style;
		return {
			...style,
			bend: startingBend(
				routing,
				placement.value?.width ?? 0,
				style.strokeWidth,
				frameVal.value,
			),
		};
	});
	const built = useBuilt();
	const strokePathVal = useDerivedValue<SkPath | null>(() => {
		if (!needsStroke) return null;
		const shown = placement.value;
		if (!shown || shown.width === 0) return noted(built, strokePath([]));
		return noted(
			built,
			shapeStrokePath(
				shape,
				shown.width / 2,
				line ? lineReach(shape, style.strokeWidth) : shown.height / 2,
				style.strokeWidth,
				cornerRadius,
				strokeStyle,
				roughSeed,
				drawn.value,
				frameVal.value,
			),
		);
	});
	// `needsFill` (boxes) and `needsFilledTips` (lines) are mutually exclusive.
	const secondaryPathVal = useDerivedValue<SkPath | null>(() => {
		if (needsFilledTips && line) {
			const shown = placement.value;
			if (!shown || shown.width === 0) return noted(built, strokePath([]));
			return noted(
				built,
				shapeFilledTipsPath(
					shape as LineShapeKind,
					shown.width / 2,
					style.strokeWidth,
					drawn.value,
					frameVal.value,
				),
			);
		}
		if (!needsFill) return null;
		const shown = placement.value;
		if (!shown || shown.width === 0 || shown.height === 0) {
			return noted(built, strokePath([]));
		}
		return noted(
			built,
			buildLiveBoxFillPath(
				shape as BoxShapeKind,
				shown.width / 2,
				shown.height / 2,
				style.strokeWidth,
				cornerRadius,
				strokeStyle,
				roughSeed,
				needsStroke,
				drawn.value,
			),
		);
	});
	const strokedTipsPathVal = useDerivedValue<SkPath | null>(() => {
		if (!needsStrokedTips || !line) return null;
		const shown = placement.value;
		if (!shown || shown.width === 0) return noted(built, strokePath([]));
		return noted(
			built,
			shapeStrokedTipsPath(
				shape as LineShapeKind,
				shown.width / 2,
				style.strokeWidth,
				drawn.value,
				frameVal.value,
			),
		);
	});
	const badgePictureVal = useDerivedValue<SkPicture | null>(() => {
		if (!needsBadgeLabel) return null;
		const shown = placement.value;
		if (!shown || shown.width === 0 || shown.height === 0) {
			return noted(built, emptyPicture());
		}
		const pic = badgeLabelPicture(
			badgeLabel,
			shown.width / 2,
			shown.height / 2,
			style.strokeWidth,
			fillMode,
			style.color,
			fillColor,
			badgeFace,
			badgeFallback,
		);
		return noted(built, pic ?? emptyPicture());
	});
	useFreeReplaced(
		built,
		strokePathVal,
		secondaryPathVal,
		strokedTipsPathVal,
		badgePictureVal,
	);

	const paintedStrokeWidth = useDerivedValue(() => {
		const shown = placement.value;
		return paintedShapeStrokeWidth(
			line || !shown,
			style.strokeWidth,
			strokeStyle,
			shown ? shown.width : 0,
			shown ? shown.height : 0,
		);
	});
	const dashIntervals = useMemo(
		() => strokeDashIntervals(strokeStyle, style.strokeWidth),
		[strokeStyle, style.strokeWidth],
	);

	const shadowScaleVal = useDerivedValue(() => {
		if (!hasShadow) return 0;
		const shown = placement.value;
		if (!shown || shown.width === 0) return shapeShadowScaleForBox(0, 0);
		return line
			? shapeShadowScaleForLine(shown.width, style.strokeWidth)
			: shapeShadowScaleForBox(shown.width, shown.height);
	}, [hasShadow, line, style.strokeWidth, placement]);
	const {
		shadowFilterVal,
		shadowColor,
		shadowBlur,
		shadowOffsetX,
		shadowOffsetY,
		shadowAlpha,
	} = useLiveShapeShadowFilter(style.shadow, hasShadow, shadowScaleVal);

	const clipRect = useDerivedValue<SkRect>(() => {
		const shown = placement.value;
		if (!hasShadow || !shown || shown.width === 0) return rect(0, 0, 1, 1);
		const hw = shown.width / 2;
		const hh = shown.height / 2;
		const bounds = liveShapeBounds(
			shape,
			line,
			hw,
			hh,
			style.strokeWidth,
			line ? drawn.value : null,
			frameVal.value,
			shape === "callout" ? calloutTail(hw, hh, drawn.value) : null,
		);
		return expandBoundsWithShadow(
			bounds.minX,
			bounds.minY,
			bounds.maxX,
			bounds.maxY,
			strokeStyle === "rough"
				? roughClipMargin(shape, hw, hh, style.strokeWidth)
				: 1,
			true,
			shadowColor,
			shadowBlur,
			shadowOffsetX,
			shadowOffsetY,
			shadowAlpha,
			shadowScaleVal.value,
		);
	}, [
		hasShadow,
		line,
		shape,
		drawn,
		frameVal,
		style.strokeWidth,
		strokeStyle,
		shadowColor,
		shadowBlur,
		shadowOffsetX,
		shadowOffsetY,
		shadowAlpha,
		shadowScaleVal,
		placement,
	]);

	const content = (
		<LiveShapeParts
			appearance={appearance}
			color={style.color}
			strokeWidth={style.strokeWidth}
			strokePathVal={strokePathVal}
			secondaryPathVal={secondaryPathVal}
			strokedTipsPathVal={strokedTipsPathVal}
			labelPictureVal={badgePictureVal}
			paintedStrokeWidth={paintedStrokeWidth}
			dashIntervals={dashIntervals}
		/>
	);

	return (
		<Group transform={transform}>
			{hasShadow ? (
				<Group clip={clipRect}>
					<Group
						layer={
							<Paint>
								<ImageFilter
									filter={shadowFilterVal as DerivedValue<SkImageFilter>}
								/>
							</Paint>
						}
					>
						{content}
					</Group>
				</Group>
			) : (
				content
			)}
		</Group>
	);
}

export const drawShapeStrokeRenderer: StrokeRenderer<DrawShapeTool> = {
	renderNewLayer: (stroke, tool, viewScale, documentSize) =>
		documentSize ? (
			<LiveNewShape
				stroke={stroke}
				tool={tool}
				viewScale={viewScale}
				canvasShortSide={shortSide(documentSize)}
			/>
		) : null,
};
