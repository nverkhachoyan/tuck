import type { Point, Rect, Size } from "../../document/geometry";

// Inner margin inside the canvas area so layers past the edge and handles fit.
export const PHOTO_INSET = 12;

export type DocumentViewport = {
	scale: number;
	offsetX: number;
	offsetY: number;
};

/** Rounded zoom percentage for a document-pixel scale, or 0 when unmeasured. */
export function zoomPercentForScale(scale: number): number {
	"worklet";
	return scale > 0 ? Math.round(scale * 100) : 0;
}

export function fitDocumentToView(
	documentSize: Size,
	viewSize: Size,
	inset = 0,
): DocumentViewport {
	"worklet";
	const width = viewSize.width - inset * 2;
	const height = viewSize.height - inset * 2;
	if (width <= 0 || height <= 0) {
		return { scale: 0, offsetX: 0, offsetY: 0 };
	}

	const scale = Math.min(
		width / documentSize.width,
		height / documentSize.height,
	);
	return {
		scale,
		offsetX: (viewSize.width - documentSize.width * scale) / 2,
		offsetY: (viewSize.height - documentSize.height * scale) / 2,
	};
}

export function fitRectToView(
	bounds: Rect,
	viewSize: Size,
	inset = 0,
): DocumentViewport {
	const { scale, offsetX, offsetY } = fitDocumentToView(
		bounds,
		viewSize,
		inset,
	);
	return {
		scale,
		offsetX: offsetX - bounds.x * scale,
		offsetY: offsetY - bounds.y * scale,
	};
}

export function viewPointToDocument(
	viewport: DocumentViewport,
	point: Point,
): Point {
	"worklet";
	return {
		x: (point.x - viewport.offsetX) / viewport.scale,
		y: (point.y - viewport.offsetY) / viewport.scale,
	};
}

export function documentPointToView(
	viewport: DocumentViewport,
	point: Point,
): Point {
	"worklet";
	return {
		x: viewport.offsetX + point.x * viewport.scale,
		y: viewport.offsetY + point.y * viewport.scale,
	};
}

export function blendViewports(
	from: DocumentViewport,
	to: DocumentViewport,
	progress: number,
): DocumentViewport {
	"worklet";
	const blend = (a: number, b: number) => a + (b - a) * progress;
	return {
		scale: blend(from.scale, to.scale),
		offsetX: blend(from.offsetX, to.offsetX),
		offsetY: blend(from.offsetY, to.offsetY),
	};
}

export function viewRectToDocument(
	viewport: DocumentViewport,
	viewSize: Size,
	inset = 0,
): Rect {
	"worklet";
	const { scale, offsetX, offsetY } = viewport;
	return {
		x: (inset - offsetX) / scale,
		y: (inset - offsetY) / scale,
		width: (viewSize.width - inset * 2) / scale,
		height: (viewSize.height - inset * 2) / scale,
	};
}

// Max zoom: at most MAX_PIXEL_SCALE screen pixels per document pixel, or
// MIN_MAX_ZOOM times the fit, whichever is larger.
const MAX_PIXEL_SCALE = 8;
const MIN_MAX_ZOOM = 4;

// `covered` is the bottom height covered by a phone tray: fit ignores it so the
// photo holds still, while zoomed views and visible-area checks can clear it.
export type ViewFrame = {
	documentSize: Size;
	area: Rect;
	inset: number;
	covered?: number;
};

export type ZoomTarget = "in" | "out" | "fit" | "actual";

// Stored relative to the fit so area changes (tray, keyboard) refit around `center`.
export type ViewZoom = {
	zoom: number;
	center: Point;
};

export function areaMiddle(area: Rect): Point {
	"worklet";
	return { x: area.x + area.width / 2, y: area.y + area.height / 2 };
}

function clamp(value: number, min: number, max: number): number {
	"worklet";
	return Math.min(Math.max(value, min), max);
}

// The lowest and highest offset along one axis at which a document `extent` long on
// screen covers the area, less `inset`, or sits in its middle where it's shorter.
function settledOffsets(
	extent: number,
	start: number,
	size: number,
	inset: number,
): [number, number] {
	"worklet";
	const near = start + inset;
	const far = start + size - inset - extent;
	if (far < near) return [far, near];
	const middle = (near + far) / 2;
	return [middle, middle];
}

function settledYOffsets(frame: ViewFrame, extent: number): [number, number] {
	"worklet";
	const { area, inset, covered = 0 } = frame;
	const [min, max] = settledOffsets(extent, area.y, area.height, inset);
	const clear = area.y + area.height - covered - inset - extent;
	return [Math.min(min, clear), max];
}

function shownArea(frame: ViewFrame): Rect {
	const { area, covered = 0 } = frame;
	return { ...area, height: Math.max(0, area.height - covered) };
}

function limitScale(fit: DocumentViewport, scale: number): number {
	"worklet";
	const max = Math.max(MAX_PIXEL_SCALE, fit.scale * MIN_MAX_ZOOM);
	return Math.min(Math.max(scale, fit.scale), max);
}

export function fitToFrame(frame: ViewFrame): DocumentViewport {
	"worklet";
	const { area } = frame;
	const fit = fitDocumentToView(frame.documentSize, area, frame.inset);
	return {
		scale: fit.scale,
		offsetX: fit.offsetX + area.x,
		offsetY: fit.offsetY + area.y,
	};
}

export function clampViewport(
	frame: ViewFrame,
	viewport: DocumentViewport,
): DocumentViewport {
	"worklet";
	const fit = fitToFrame(frame);
	if (fit.scale <= 0 || viewport.scale <= 0) return fit;
	const { area, inset, documentSize } = frame;
	const scale = limitScale(fit, viewport.scale);
	const middle = areaMiddle(area);
	const k = scale / viewport.scale;
	const [minX, maxX] = settledOffsets(
		documentSize.width * scale,
		area.x,
		area.width,
		inset,
	);
	const [minY, maxY] = settledYOffsets(frame, documentSize.height * scale);
	return {
		scale,
		offsetX: clamp(middle.x - (middle.x - viewport.offsetX) * k, minX, maxX),
		offsetY: clamp(middle.y - (middle.y - viewport.offsetY) * k, minY, maxY),
	};
}

// During a zoom, the document only has to span the area's middle so it stays
// under the fingers without snapping to the settled edges until release.
export function zoomViewportAbout(
	frame: ViewFrame,
	viewport: DocumentViewport,
	factor: number,
	point: Point,
): DocumentViewport {
	"worklet";
	const fit = fitToFrame(frame);
	if (fit.scale <= 0 || viewport.scale <= 0) return fit;
	const { width, height } = frame.documentSize;
	const scale = limitScale(fit, viewport.scale * factor);
	const middle = areaMiddle(frame.area);
	const k = scale / viewport.scale;
	return {
		scale,
		offsetX: clamp(
			point.x - (point.x - viewport.offsetX) * k,
			middle.x - width * scale,
			middle.x,
		),
		offsetY: clamp(
			point.y - (point.y - viewport.offsetY) * k,
			middle.y - height * scale,
			middle.y,
		),
	};
}

// One document pixel per point about the area's middle, or as near as zoom limits allow.
export function actualSizeViewport(
	frame: ViewFrame,
	viewport: DocumentViewport,
): DocumentViewport {
	if (viewport.scale <= 0) return fitToFrame(frame);
	return zoomViewportAbout(
		frame,
		viewport,
		1 / viewport.scale,
		areaMiddle(frame.area),
	);
}

// Moves by `dx`/`dy` screen pixels without jumping if a prior zoom left the
// viewport outside the settled bounds.
export function panViewport(
	frame: ViewFrame,
	viewport: DocumentViewport,
	dx: number,
	dy: number,
): DocumentViewport {
	"worklet";
	const fit = fitToFrame(frame);
	if (fit.scale <= 0 || viewport.scale <= 0) return fit;
	const { area, inset, documentSize } = frame;
	const { scale, offsetX, offsetY } = viewport;
	const [minX, maxX] = settledOffsets(
		documentSize.width * scale,
		area.x,
		area.width,
		inset,
	);
	const [minY, maxY] = settledYOffsets(frame, documentSize.height * scale);
	return {
		scale,
		offsetX: clamp(
			offsetX + dx,
			Math.min(minX, offsetX),
			Math.max(maxX, offsetX),
		),
		offsetY: clamp(
			offsetY + dy,
			Math.min(minY, offsetY),
			Math.max(maxY, offsetY),
		),
	};
}

// Extra room around a zoomed-to rect (in multiples of its size) and max pixel
// scale so small regions are not blown up into a blur.
const AREA_MARGIN = 1;
const AREA_MAX_PIXEL_SCALE = 2;

export function zoomForArea(frame: ViewFrame, rect: Rect): ViewZoom | null {
	const fit = fitToFrame(frame);
	if (fit.scale <= 0 || rect.width <= 0 || rect.height <= 0) return null;
	const { inset, covered = 0 } = frame;
	const area = shownArea(frame);
	const grow = 1 + AREA_MARGIN * 2;
	const scale = limitScale(
		fit,
		Math.min(
			(area.width - inset * 2) / (rect.width * grow),
			(area.height - inset * 2) / (rect.height * grow),
			AREA_MAX_PIXEL_SCALE,
		),
	);
	const zoom = scale / fit.scale;
	if (zoom < 1.01) return null;
	// The zoom's center sits in the middle of the whole area, half the
	// covered part below the middle of what shows.
	const middle = areaMiddle(rect);
	return { zoom, center: { x: middle.x, y: middle.y + covered / 2 / scale } };
}

export function viewportForZoom(
	frame: ViewFrame,
	zoom: ViewZoom | null,
): DocumentViewport {
	"worklet";
	const fit = fitToFrame(frame);
	if (!zoom || fit.scale <= 0) return fit;
	const scale = fit.scale * zoom.zoom;
	const middle = areaMiddle(frame.area);
	return clampViewport(frame, {
		scale,
		offsetX: middle.x - zoom.center.x * scale,
		offsetY: middle.y - zoom.center.y * scale,
	});
}

// Returns null when at (or within 1% of) the fit so a pinch back out settles cleanly.
export function zoomForViewport(
	frame: ViewFrame,
	viewport: DocumentViewport,
): ViewZoom | null {
	"worklet";
	const fit = fitToFrame(frame);
	if (fit.scale <= 0) return null;
	const zoom = viewport.scale / fit.scale;
	if (zoom < 1.01) return null;
	return {
		zoom,
		center: viewPointToDocument(viewport, areaMiddle(frame.area)),
	};
}

// What `frame.area` shows in document space without clamping to the document,
// or undefined before layout.
export function visibleFrameArea(
	frame: ViewFrame,
	viewport: DocumentViewport,
): Rect | undefined {
	const { area } = frame;
	const { scale, offsetX, offsetY } = viewport;
	if (scale <= 0 || area.width <= 0 || area.height <= 0) {
		return undefined;
	}
	return {
		x: (area.x - offsetX) / scale,
		y: (area.y - offsetY) / scale,
		width: area.width / scale,
		height: area.height / scale,
	};
}

export function visibleDocumentArea(
	frame: ViewFrame,
	viewport: DocumentViewport,
): Rect | undefined {
	const { documentSize } = frame;
	const area = shownArea(frame);
	const { scale, offsetX, offsetY } = viewport;
	if (scale <= 0 || area.width <= 0 || area.height <= 0) {
		return undefined;
	}
	const left = Math.max(0, (area.x - offsetX) / scale);
	const top = Math.max(0, (area.y - offsetY) / scale);
	const right = Math.min(
		documentSize.width,
		(area.x + area.width - offsetX) / scale,
	);
	const bottom = Math.min(
		documentSize.height,
		(area.y + area.height - offsetY) / scale,
	);
	const width = right - left;
	const height = bottom - top;
	if (width <= 0 || height <= 0) {
		return undefined;
	}
	return { x: left, y: top, width, height };
}
