import {
	type ComponentProps,
	Fragment,
	type ReactNode,
	useEffect,
	useLayoutEffect,
	useMemo,
} from "react";
import {
	BlurMask,
	CornerPathEffect,
	Group,
	Paint,
	Path,
	Picture,
	type SkPath,
} from "react-native-skia";
import { mixColors } from "@/ui/color/color";
import {
	drawingPicture,
	holdDrawingPicture,
} from "../../render/drawingPainter";
import { holdUntilDrawn } from "../../render/skiaMemory";
import {
	inkBounds,
	outlineFor,
	pathFor,
	roundedEndsOutline,
} from "../../render/strokePaths";
import {
	type Brush,
	type DrawingLayer,
	inkOpacity,
	inkRect,
	layerBlend,
	NEON_CORE,
	NEON_CORE_WHITE,
	NEON_GLOW,
	NEON_GLOW_BLUR,
	NEON_TUBE,
	needsOwnLayer,
	type PenBrush,
	ROUNDED_END,
	strokeEnds,
	strokeOpacity,
	strokeWidths,
	visibleReach,
} from "./drawing";

function useSettledOutline(path: SkPath | null, width: number) {
	const outline = useMemo(
		() => (path ? roundedEndsOutline(path, width) : null),
		[path, width],
	);
	useEffect(() => (outline ? holdUntilDrawn(outline) : undefined), [outline]);
	return outline;
}

// `children` is a stroke still being drawn. `liveInside` says it stays within the
// layer's ink, so the saved layer can be clipped to that.
export function DrawingLayerView({
	layer,
	opacity: dimming = 1,
	wrapStroke,
	liveInside = false,
	children,
}: {
	layer: DrawingLayer;
	// Dims it while another layer is chosen, on top of its own opacity.
	opacity?: number;
	wrapStroke?: (index: number, stroke: ReactNode) => ReactNode;
	liveInside?: boolean;
	children?: ReactNode;
}) {
	const blend = layerBlend(layer);
	const multiply = blend === "multiply";
	const opacity = dimming * (layer.opacity ?? 1);
	// Held by the picture, not the layer's id: a thumbnail of older strokes
	// records the same id again.
	const recorded = wrapStroke ? null : drawingPicture(layer, multiply);
	useLayoutEffect(
		() => (recorded ? holdDrawingPicture(recorded) : undefined),
		[recorded],
	);
	const live =
		children !== undefined && children !== null && children !== false;

	const content = recorded ? (
		<Picture picture={recorded} />
	) : (
		layer.strokes.map((stroke, index) => {
			const widths = strokeWidths(stroke);
			const drawn = (
				<BrushStroke
					// biome-ignore lint/suspicious/noArrayIndexKey: strokes are only added or removed at the end
					key={index}
					path={pathFor(stroke)}
					outline={
						widths ||
						(stroke.type === "pen" && strokeEnds(stroke) === "rounded")
							? outlineFor(stroke, widths)
							: undefined
					}
					brush={stroke}
					full={multiply}
				/>
			);
			return stroke.type === "pen" && wrapStroke ? (
				// biome-ignore lint/suspicious/noArrayIndexKey: as above
				<Fragment key={index}>{wrapStroke(index, drawn)}</Fragment>
			) : (
				drawn
			);
		})
	);

	// A recorded picture already isolates its erasers inside its own saved layer.
	const ownLayer = recorded ? blend !== undefined : needsOwnLayer(layer);
	if (!ownLayer && opacity === 1 && !live) {
		return <Group>{content}</Group>;
	}
	const layered = (
		<Group
			layer={
				blend ? (
					<Paint blendMode={blend} opacity={opacity} />
				) : opacity < 1 ? (
					<Paint opacity={opacity} />
				) : (
					true
				)
			}
		>
			{content}
			{children}
		</Group>
	);
	// The clip is outside the layer: a Group saves its layer before its own
	// clip, which wouldn't bound it.
	return live && !liveInside ? (
		layered
	) : (
		<Group clip={inkRect(layer)}>{layered}</Group>
	);
}

type PathProp = ComponentProps<typeof Path>["path"];

// A live stroke's `path` is a shared value, so its `outline` and `bounds` are built
// beside it: the docs draw this file without Reanimated. A round stroke has an
// `outline` only when its width varies.
export function BrushStroke({
	path,
	outline,
	bounds,
	brush,
	full = false,
}: {
	path: PathProp;
	outline?: PathProp | null;
	bounds?: ComponentProps<typeof Group>["clip"];
	brush: Brush;
	full?: boolean;
}) {
	if (brush.type === "pen" && brush.tip === "neon") {
		const { color, width } = brush;
		const opacity = strokeOpacity(brush);
		const tube = (
			<>
				<Path
					path={path}
					{...ROUND_STROKE}
					strokeWidth={width * NEON_GLOW}
					color={color}
				>
					<BlurMask blur={width * NEON_GLOW_BLUR} style="normal" />
				</Path>
				<Path
					path={path}
					{...ROUND_STROKE}
					strokeWidth={width * NEON_TUBE}
					color={color}
				/>
				<Path
					path={path}
					{...ROUND_STROKE}
					strokeWidth={width * NEON_CORE}
					color={mixColors(color, "#FFFFFF", NEON_CORE_WHITE)}
				/>
			</>
		);
		// Faded as a whole, so the glow doesn't show through the tube.
		return opacity < 1 ? (
			<Group clip={bounds ?? inkBounds(path as SkPath, visibleReach(brush))}>
				<Group layer={<Paint opacity={opacity} />}>{tube}</Group>
			</Group>
		) : (
			tube
		);
	}
	if (brush.type === "pen" && strokeEnds(brush) === "rounded") {
		return (
			<RoundedEnds
				settled={outline === undefined ? (path as SkPath) : null}
				outline={outline ?? undefined}
				brush={brush}
				full={full}
			/>
		);
	}
	if (brush.type === "pen" && outline) {
		return (
			<Path
				path={outline}
				style="fill"
				color={brush.color}
				opacity={inkOpacity(brush, full)}
			/>
		);
	}
	return <Path path={path} {...brushPaint(brush, full)} />;
}

function RoundedEnds({
	settled,
	outline,
	brush,
	full,
}: {
	settled: SkPath | null;
	outline?: PathProp;
	brush: PenBrush;
	full: boolean;
}) {
	const own = useSettledOutline(settled, brush.width);
	const drawn = outline ?? own;
	if (!drawn) return null;
	return (
		<Path
			path={drawn}
			style="fill"
			color={brush.color}
			opacity={inkOpacity(brush, full)}
		>
			<CornerPathEffect r={brush.width * ROUNDED_END} />
		</Path>
	);
}

const ROUND_STROKE = {
	style: "stroke",
	strokeCap: "round",
	strokeJoin: "round",
} as const;

function brushPaint(brush: Brush, full: boolean) {
	if (brush.type === "eraser") {
		return {
			...ROUND_STROKE,
			strokeWidth: brush.width,
			color: "black",
			blendMode: "clear",
		} as const;
	}
	return {
		...ROUND_STROKE,
		strokeWidth: brush.width,
		strokeCap: strokeEnds(brush) === "square" ? "square" : "round",
		color: brush.color,
		opacity: inkOpacity(brush, full),
	} as const;
}
