import { useEffect } from "react";
import {
	useDerivedValue,
	useSharedValue,
	withRepeat,
	withTiming,
} from "react-native-reanimated";
import { Group, Path } from "react-native-skia";
import { colors } from "@/ui/theme";
import type { MaskStroke } from "../../layers/strokes";
import { pathFor, strokePath } from "../../render/strokePaths";
import type { CanvasTool } from "../input/canvasTool";
import { noted, useBuilt, useFreeReplaced } from "../useFreeReplaced";
import { BrushRing } from "./BrushRing";
import { type LiveStroke, type StrokeKind, unlanded } from "./strokeTypes";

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

function LiveMark({ stroke, width }: { stroke: LiveStroke; width: number }) {
	const built = useBuilt();
	const path = useDerivedValue(() =>
		noted(built, strokePath(unlanded(stroke))),
	);
	useFreeReplaced(built, path);
	return <Path path={path} {...BRUSH} strokeWidth={width} opacity={OPACITY} />;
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

export const fillStrokeKind: StrokeKind<FillBrushTool> = {
	reaches: () => false,
	startsLayer: () => true,
	renderNewLayer: (stroke, tool) => (
		<Group>
			{tool.filling.map((mark, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: a stroke has no id, and the oldest leaves first
				<FillingMark key={index} mark={mark} />
			))}
			<LiveMark stroke={stroke} width={tool.width} />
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
