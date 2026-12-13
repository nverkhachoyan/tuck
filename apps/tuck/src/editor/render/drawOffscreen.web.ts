import type { ReactElement } from "react";
import { drawAsPicture, type SkImage, Skia } from "react-native-skia";
import { JsiSkSurface } from "react-native-skia/lib/module/skia/web/JsiSkSurface";
import { peekSharedWebGLContext } from "react-native-skia/lib/module/skia/web/SharedWebGLContext";
import { retainDrawingPictures } from "./drawingPainter";

// Restores `<Canvas>`'s shared WebGL context as Emscripten's current context
// so lazy `canvasPhotos` textures never upload onto the offscreen (or deleted) one.
function restoreSharedContext() {
	peekSharedWebGLContext(CanvasKit)
		?.getGrContext()
		?.getResourceCacheUsageBytes();
}

// How long the shared surface outlives its last drawing, so its GPU memory
// (a camera photo's is hundreds of megabytes) goes once export is done.
const IDLE_MS = 10_000;

// A surface with the WebGL context it draws with, all freed together.
type Offscreen = {
	surface: JsiSkSurface;
	free: () => void;
};

// One offscreen surface for every drawing, grown as larger ones come.
let shared: Offscreen | null = null;
let idleTimer: ReturnType<typeof setTimeout> | undefined;

// Drawings run one at a time, so only one holds the surface. A drawing that
// started another and waited for it would wait forever.
let queue: Promise<unknown> = Promise.resolve();

// Skia's `drawAsImage` never disposes its surface, hundreds of megabytes for a
// camera photo. This draws into one it keeps, and frees once idle.
export function drawOffscreen(
	element: ReactElement,
	size: { width: number; height: number },
): Promise<SkImage | null> {
	const drawn = queue.then(() => draw(element, size));
	queue = drawn.catch(() => undefined);
	return drawn;
}

async function draw(
	element: ReactElement,
	size: { width: number; height: number },
): Promise<SkImage | null> {
	const release = retainDrawingPictures();
	try {
		const picture = await drawAsPicture(element);
		try {
			const surface = surfaceFor(size.width, size.height);
			if (!surface) return null;
			const canvas = surface.getCanvas();
			canvas.clear(Skia.Color("transparent"));
			// Flushing makes this WebGL context current again, after an onscreen
			// canvas's, since `offscreenPhotos` upload into whichever one is.
			surface.flush();
			canvas.drawPicture(picture);
			surface.flush();
			const snapshot = surface.makeImageSnapshot(
				Skia.XYWHRect(0, 0, size.width, size.height),
			);
			try {
				// At Skia 3.9.0 this readback is synchronous. If an upgrade makes it
				// async, `queue` is what keeps drawings apart.
				return await snapshot.makeRasterImage();
			} finally {
				snapshot.dispose();
			}
		} finally {
			picture.dispose();
			restoreSharedContext();
			clearTimeout(idleTimer);
			idleTimer = setTimeout(() => {
				shared?.free();
				shared = null;
			}, IDLE_MS);
		}
	} finally {
		release();
	}
}

// The shared surface, made or grown to hold `width` by `height`.
function surfaceFor(width: number, height: number): JsiSkSurface | null {
	if (
		shared &&
		shared.surface.width() >= width &&
		shared.surface.height() >= height
	) {
		return shared.surface;
	}
	const grownWidth = Math.max(width, shared?.surface.width() ?? 0);
	const grownHeight = Math.max(height, shared?.surface.height() ?? 0);
	shared?.free();
	shared = makeOffscreen(grownWidth, grownHeight);
	return shared?.surface ?? null;
}

// Skia's `MakeOffscreen` draws on a shared WebGL context that's never freed. This
// has its own, which `free` gives back with its textures (docs/GOTCHAS.md).
function makeOffscreen(width: number, height: number): Offscreen | null {
	const offscreen = new OffscreenCanvas(width, height);
	const handle = CanvasKit.GetWebGLContext(offscreen);
	if (!handle) return null;
	const gl = offscreen.getContext("webgl2") ?? offscreen.getContext("webgl");
	const grContext = CanvasKit.MakeWebGLContext(handle);
	const surface =
		grContext && CanvasKit.MakeRenderTarget(grContext, width, height);
	const free = () => {
		surface?.delete();
		grContext?.releaseResourcesAndAbandonContext();
		grContext?.delete();
		// The context's GPU memory goes now rather than when it's collected.
		gl?.getExtension("WEBGL_lose_context")?.loseContext();
		CanvasKit.deleteContext(handle);
		// Making the deleted handle current clears CanvasKit's references to
		// the context, as Skia's web canvas does when it unmounts.
		CanvasKit.MakeWebGLContext(handle);
		restoreSharedContext();
	};
	if (!surface) {
		free();
		return null;
	}
	return { surface: new JsiSkSurface(CanvasKit, surface), free };
}
