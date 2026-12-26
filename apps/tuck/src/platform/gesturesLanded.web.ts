/** Gestures run on the JavaScript thread, so what they send never lags behind a press. */
export function gesturesLanded(): Promise<void> {
	return Promise.resolve();
}
