import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";

const LIMIT_MS = 1000;

function answer(landed: () => void) {
	"worklet";
	scheduleOnRN(landed);
}

/**
 * Resolves once what gestures have sent from the UI thread has run. A press, Back
 * or a link can reach JavaScript before a stroke that was lifted earlier. The
 * answer takes the same queue as the stroke, so it comes behind it.
 */
export function gesturesLanded(): Promise<void> {
	return new Promise((resolve) => {
		// For a UI thread that's stuck. A timer may overtake the queue, and being
		// idle means the queue is empty.
		const limit = setTimeout(
			() => requestIdleCallback(() => resolve()),
			LIMIT_MS,
		);
		scheduleOnUI(answer, () => {
			clearTimeout(limit);
			resolve();
		});
	});
}
