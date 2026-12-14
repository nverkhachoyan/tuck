type CanvasKitHandle = { isDeleted?: () => boolean; delete?: () => void };

const canvasKitFinalizer =
	typeof FinalizationRegistry === "function"
		? new FinalizationRegistry<CanvasKitHandle>((handle) => {
				if (handle.delete && !handle.isDeleted?.()) handle.delete();
			})
		: null;

/**
 * Registers a CanvasKit WASM handle (exposed as `.ref` on react-native-skia
 * web wrappers) so an abandoned object is eventually freed if `dispose()` is
 * never called (e.g. an uncommitted concurrent render).
 */
export function registerCanvasKitFallback(
	target: object,
	token: object,
): boolean {
	if (!canvasKitFinalizer) return false;
	const ref = (target as { ref?: CanvasKitHandle }).ref;
	if (!ref || typeof ref.delete !== "function") return false;
	canvasKitFinalizer.register(target, ref, token);
	return true;
}

export function unregisterCanvasKitFallback(token: object): void {
	canvasKitFinalizer?.unregister(token);
}
