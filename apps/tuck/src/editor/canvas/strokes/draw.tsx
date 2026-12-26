import { useDerivedValue } from "react-native-reanimated";
import { Group, Paint } from "react-native-skia";
import { BrushStroke } from "../../layers/drawing/DrawingLayerView";
import {
	type PenBrush,
	ROUNDED_END,
	strokeEnds,
	strokeOpacity,
	visibleReach,
} from "../../layers/drawing/drawing";
import { LayerContent } from "../../layers/LayerContent";
import { toInverseTransformList } from "../../layers/layerTransform";
import {
	inkBounds,
	roundedEndsOutline,
	strokePath,
} from "../../render/strokePaths";
import type { CanvasTool } from "../input/canvasTool";
import { noted, useBuilt, useFreeReplaced } from "../useFreeReplaced";
import { BrushRing } from "./BrushRing";
import { EachStroke } from "./EachStroke";
import { LiveTaperedPath } from "./LiveTaperedPath";
import {
	DIMMED_OPACITY,
	type LiveStroke,
	type StrokeRenderer,
	unlanded,
} from "./strokeTypes";

type DrawTool = Extract<CanvasTool, { type: "draw" }>;

function LivePath({
	stroke,
	brush,
	full = false,
}: {
	stroke: LiveStroke;
	brush: PenBrush;
	full?: boolean;
}) {
	const built = useBuilt();
	const path = useDerivedValue(() =>
		noted(built, strokePath(unlanded(stroke))),
	);
	const rounded = strokeEnds(brush) === "rounded";
	const { width } = brush;
	// Built on the UI thread with each frame's path. Falls back to an empty
	// path rather than the centerline, which RoundedEnds would fill.
	const outline = useDerivedValue(
		() =>
			rounded
				? noted(built, roundedEndsOutline(path.value, width) ?? strokePath([]))
				: path.value,
		[path, rounded, width],
	);
	useFreeReplaced(built, path, outline);
	const faded = brush.tip === "neon" && strokeOpacity(brush) < 1;
	const reach = visibleReach(brush);
	// Only a faded neon stroke saves a layer to bound.
	const bounds = useDerivedValue(
		() => (faded ? inkBounds(path.value, reach) : undefined),
		[path, faded, reach],
	);
	return (
		<BrushStroke
			path={path}
			outline={rounded ? outline : undefined}
			bounds={faded ? bounds : undefined}
			brush={brush}
			full={full}
		/>
	);
}

function LivePen({ stroke, tool }: { stroke: LiveStroke; tool: DrawTool }) {
	const { brush, tapered } = tool;
	return tapered ? (
		<LiveTaperedPath stroke={stroke} brush={brush} />
	) : (
		<LivePath stroke={stroke} brush={brush} full={brush.tip === "marker"} />
	);
}

function LivePens({ stroke, tool }: { stroke: LiveStroke; tool: DrawTool }) {
	return (
		<EachStroke stroke={stroke}>
			{(each) => <LivePen stroke={each} tool={tool} />}
		</EachStroke>
	);
}

const RING_CORNER = { round: 0.5, rounded: ROUNDED_END, square: 0 };

export const drawStrokeRenderer: StrokeRenderer<DrawTool> = {
	renderOverlay: ({ tool, ring, scale, stroke, selectionColor, sizing }) => (
		<BrushRing
			ring={ring}
			scale={scale}
			stroke={stroke}
			color={selectionColor}
			width={tool.brush.width}
			corner={RING_CORNER[strokeEnds(tool.brush)]}
			sizing={sizing}
			ink={{ color: tool.brush.color, opacity: strokeOpacity(tool.brush) }}
		/>
	),
	renderInLayer: ({
		layer,
		uri,
		stroke,
		tool,
		matrix,
		selectionColor,
		dimmed,
		onImageError,
	}) => (
		<LayerContent
			layer={layer}
			uri={uri}
			stroke={
				<Group transform={toInverseTransformList(layer.transform)}>
					<LivePens stroke={stroke} tool={tool} />
				</Group>
			}
			matrix={matrix}
			selectionColor={selectionColor}
			opacity={dimmed ? DIMMED_OPACITY : undefined}
			onImageError={onImageError}
		/>
	),
	renderNewLayer: (stroke, tool) => {
		const paths = <LivePens stroke={stroke} tool={tool} />;
		// A new highlighter multiplies as it's drawn. It lands as its own
		// layer, which multiplies the same way.
		return tool.brush.tip === "marker" ? (
			<Group layer={<Paint blendMode="multiply" />}>{paths}</Group>
		) : (
			paths
		);
	},
};
