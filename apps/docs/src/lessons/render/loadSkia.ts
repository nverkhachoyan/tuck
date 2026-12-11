import wasm from "canvaskit-wasm/bin/full/canvaskit.wasm?url";
import { type ComponentType, lazy } from "react";

let loading: Promise<void> | null = null;

// Skia binds to CanvasKit the moment its module is evaluated, so nothing
// importing Skia may load before this resolves.
function loadSkia(): Promise<void> {
	// Imported here, so CanvasKit's script loads with the first rendering
	// lesson rather than the docs.
	loading ??= import("react-native-skia/lib/module/web").then(
		({ LoadSkiaWeb }) => LoadSkiaWeb({ locateFile: () => wasm }),
	);
	return loading;
}

// Defers a Skia lesson until CanvasKit is ready. The lesson's import must be
// dynamic so the bundler doesn't evaluate it with the page.
export function withSkia(
	load: () => Promise<{ default: ComponentType }>,
): ComponentType {
	return lazy(() => loadSkia().then(load));
}
