import { useEffect } from "react";
import { Platform } from "react-native";
import { useDerivedValue, useSharedValue } from "react-native-reanimated";
import { Skia, type SkPath } from "react-native-skia";
import { isUIRuntime } from "react-native-worklets";
import { BrushStroke } from "../../layers/drawing/DrawingLayerView";
import type { PenBrush } from "../../layers/drawing/drawing";
import { addVariedOutline, buildPath } from "../../render/strokePaths";
import { noted, useBuilt, useFreeReplaced } from "../useFreeReplaced";
import {
	createLiveWidths,
	type LiveWidths,
	updateLiveWidths,
} from "./liveWidths";
import { type LiveStroke, unlanded } from "./strokeTypes";

// `kept` outlines the points before `keptTo`, which can't change any more, so a
// frame's work doesn't grow with the line. It's copied into each frame's path and
// never drawn itself, so it can be freed right away.
type LiveOutline = {
	strokeId: number;
	live: LiveWidths;
	kept: SkPath | null;
	keptTo: number;
};

const KEEP_POINTS = 32;
const web = Platform.OS === "web";

function createOutline(): LiveOutline {
	"worklet";
	return { strokeId: -1, live: createLiveWidths(), kept: null, keptTo: 0 };
}

function startOutline(outline: LiveOutline, strokeId: number) {
	"worklet";
	outline.kept?.dispose();
	outline.kept = null;
	outline.keptTo = 0;
	outline.strokeId = strokeId;
	outline.live = createLiveWidths();
}

function outlinePath(
	outline: LiveOutline,
	strokeId: number,
	points: number[],
	shares: number[],
	width: number,
): SkPath {
	"worklet";
	const count = points.length / 2;
	// Straightening takes the widths away, and replaces the points.
	if (outline.strokeId !== strokeId || shares.length === 0) {
		startOutline(outline, strokeId);
	}
	const builder = Skia.PathBuilder.Make();
	if (count === 0) return buildPath(builder);
	const { live } = outline;
	updateLiveWidths(live, points, shares, width);
	// A stretch's last width is halfway to the next point's.
	const keepTo = live.settled - 1;
	if (keepTo - outline.keptTo >= KEEP_POINTS) {
		const grown = Skia.PathBuilder.Make();
		if (outline.kept) grown.addPath(outline.kept);
		addVariedOutline(
			grown,
			points,
			live.widths,
			width,
			outline.keptTo,
			keepTo - 1,
		);
		outline.kept?.dispose();
		outline.kept = buildPath(grown);
		outline.keptTo = keepTo;
	}
	if (outline.kept) builder.addPath(outline.kept);
	addVariedOutline(
		builder,
		points,
		live.widths,
		width,
		outline.keptTo,
		count - 1,
	);
	return buildPath(builder);
}

export function LiveTaperedPath({
	stroke,
	brush,
}: {
	stroke: LiveStroke;
	brush: PenBrush;
}) {
	const built = useBuilt();
	const { width } = brush;
	// Changed in place on the UI thread: assigning it would run the derived value
	// that reads it again. The first run is on the JS thread, where Worklets has
	// frozen it and a change would be lost, so that one starts its own.
	const outline = useSharedValue(createOutline());
	const path = useDerivedValue(
		() =>
			noted(
				built,
				outlinePath(
					web || isUIRuntime() ? outline.value : createOutline(),
					stroke.id.value,
					unlanded(stroke),
					stroke.shares.value,
					width,
				),
			),
		[stroke, width],
	);
	useFreeReplaced(built, path);
	useEffect(() => {
		if (!web) return;
		return () => startOutline(outline.value, -1);
	}, [outline]);
	return <BrushStroke path={path} outline={path} brush={brush} />;
}
