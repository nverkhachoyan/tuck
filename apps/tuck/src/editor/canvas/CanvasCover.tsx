import { useLayoutEffect } from "react";
import { Fill } from "react-native-skia";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import { colors } from "@/ui/theme";

// Native Skia replays a new tree in one frame, presents it in the next, and has it on
// screen in the one after, without telling anyone. A slower one leaves the cover's
// color for a moment, never the old picture.
const FRAMES_TO_SHOW = 3;

function reportShown(onShown: () => void, frames: number) {
	"worklet";
	if (frames === 0) {
		scheduleOnRN(onShown);
		return;
	}
	requestAnimationFrame(() => reportShown(onShown, frames - 1));
}

/**
 * Goes inside a `<Canvas>`: runs `onShown` once the tree it mounts with should be on
 * screen. `onShown` must be stable.
 */
export function ReportShown({
	onShown,
	frames = FRAMES_TO_SHOW,
}: {
	onShown: () => void;
	frames?: number;
}) {
	useLayoutEffect(() => {
		scheduleOnUI(reportShown, onShown, frames);
	}, [onShown, frames]);
	return null;
}

// Goes last inside `<Canvas>`, whose own React tree commits some frames after the
// app's. Once the view over the canvas went, those frames would show the picture
// from before the tool, with what a crop had just cut off. So while `covered`
// there's nothing of it to show, and the view stays until `onUncovered`.
export function CanvasCover({
	covered,
	onCovered,
	onUncovered,
}: {
	covered: boolean;
	onCovered?: () => void;
	onUncovered?: () => void;
}) {
	if (covered) {
		return (
			<>
				<Fill color={colors.canvasWell} />
				{onCovered && <ReportShown onShown={onCovered} />}
			</>
		);
	}
	return onUncovered ? <ReportShown onShown={onUncovered} /> : null;
}
