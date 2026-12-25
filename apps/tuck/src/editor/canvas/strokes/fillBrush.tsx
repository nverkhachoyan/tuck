import { useCallback, useEffect } from "react";
import {
	useSharedValue,
	withRepeat,
	withTiming,
} from "react-native-reanimated";
import { Group, Path, type SkCanvas } from "react-native-skia";
import { colors } from "@/ui/theme";
import type { MaskStroke } from "../../layers/strokes";
import { pathFor } from "../../render/strokePaths";
import type { CanvasTool } from "../input/canvasTool";
import { BrushRing } from "./BrushRing";
import { drawLine } from "./drawLine";
import type { LiveStroke, StrokeRenderer } from "./strokeTypes";
import { UnlandedStrokes } from "./UnlandedStrokes";

type FillBrushTool = Extract<CanvasTool, { type: "fillBrush" }>;

// Clear enough to see what's under it, down to the fainter end of its pulse.
const OPACITY = 0.55;
const FAINT_OPACITY = 0.25;
const PULSE_MS = 700;

const BRUSH = {
	style: "stroke",
	strokeCap: "round",
	strokeJoin: "round",
	color: colors.selection,
} as const;

function LiveMarks({ stroke, width }: { stroke: LiveStroke; width: number }) {
	const draw = useCallback(
		(canvas: SkCanvas, points: number[]) => {
			"worklet";
			const { color } = BRUSH;
			drawLine(canvas, points, { width, color, opacity: OPACITY });
		},
		[width],
	);
	return <UnlandedStrokes stroke={stroke} draw={draw} />;
}

// Pulses from when it lands until it's filled.
function FillingMark({ mark }: { mark: MaskStroke }) {
	const opacity = useSharedValue(OPACITY);
	useEffect(() => {
		opacity.value = withRepeat(
			withTiming(FAINT_OPACITY, { duration: PULSE_MS }),
			-1,
			true,
		);
	}, [opacity]);
	return (
		<Path
			path={pathFor(mark)}
			{...BRUSH}
			strokeWidth={mark.width}
			opacity={opacity}
		/>
	);
}

export const fillBrushStrokeRenderer: StrokeRenderer<FillBrushTool> = {
	renderNewLayer: (stroke, tool) => (
		<Group>
			{tool.filling.map((mark, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: a stroke has no id, and the oldest leaves first
				<FillingMark key={index} mark={mark} />
			))}
			<LiveMarks stroke={stroke} width={tool.width} />
		</Group>
	),
	renderOverlay: ({ tool, ring, scale, stroke, selectionColor }) => (
		<BrushRing
			ring={ring}
			scale={scale}
			stroke={stroke}
			color={selectionColor}
			width={tool.width}
		/>
	),
};
