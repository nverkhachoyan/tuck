import { useLayoutEffect } from "react";
import { Fill } from "react-native-skia";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import { colors } from "@/ui/theme";

// Native Skia replays a new tree in one frame, presents it in the next, and has it on
// screen in the one after, without telling anyone. A slower one leaves the cover's
// color for a moment, never the old picture.
const FRAMES_TO_SHOW = 3;

function reportShown(onUncovered: () => void, frames: number) {
	"worklet";
	if (frames === 0) {
		scheduleOnRN(onUncovered);
		return;
	}
	requestAnimationFrame(() => reportShown(onUncovered, frames - 1));
}

function ReportUncovered({ onUncovered }: { onUncovered: () => void }) {
	useLayoutEffect(() => {
		scheduleOnUI(reportShown, onUncovered, FRAMES_TO_SHOW);
	}, [onUncovered]);
	return null;
}

// Goes last inside `<Canvas>`, whose own React tree commits some frames after the
// app's. Once the view over the canvas went, those frames would show the picture
// from before the tool, with what a crop had just cut off. So while `covered`
// there's nothing of it to show, and the view stays until `onUncovered`.
export function CanvasCover({
	covered,
	onUncovered,
}: {
	covered: boolean;
	onUncovered?: () => void;
}) {
	if (covered) return <Fill color={colors.canvasWell} />;
	return onUncovered ? <ReportUncovered onUncovered={onUncovered} /> : null;
}
