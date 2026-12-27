import type { Rect } from "../../document/geometry";
import {
	type CutStroke,
	type ImageLayer,
	imageChromeHeight,
	imagePixelToLocal,
} from "../../layers/image/image";
import { imageVisibleSize } from "../../layers/image/imageCrop";
import { addMaskStroke } from "../../layers/image/mask";
import { boxesOverlap, lineBox, type MaskStroke } from "../../layers/strokes";

export type FillSettings = { sizeIndex: number };

export const defaultFillSettings: FillSettings = { sizeIndex: 2 };

// Shares of the canvas's shorter side. Wider than Cut's, whose brushes follow
// an edge: this one covers a whole thing.
export const FILL_SIZES = [0.02, 0.04, 0.07, 0.11, 0.17];

// How much of an object the brush has to cover to take all of it, and less when
// this much of the brush is on it.
const MOST_COVERED = 0.5;
const PARTLY_COVERED = 0.25;
const KEPT_TO = 0.7;

export function parseFillSettings(saved: unknown): FillSettings {
	if (typeof saved !== "object" || saved === null) return defaultFillSettings;
	const { sizeIndex } = saved as Record<string, unknown>;
	return typeof sizeIndex === "number" && FILL_SIZES[sizeIndex] !== undefined
		? { sizeIndex }
		: defaultFillSettings;
}

export function stepFillSize(
	settings: FillSettings,
	step: 1 | -1,
): FillSettings {
	const sizeIndex = settings.sizeIndex + step;
	return FILL_SIZES[sizeIndex] === undefined ? settings : { sizeIndex };
}

// A stroke waiting to be filled: as painted on the canvas, which shows it, and
// in the image's own pixels, which stay right if the image moves meanwhile.
export type FillMark = {
	imageId: string;
	painted: MaskStroke;
	stroke: CutStroke;
};

// Null when the stroke misses the image.
export function fillMark(
	image: ImageLayer,
	painted: MaskStroke,
): FillMark | null {
	const stroke = addMaskStroke(image, painted).maskStrokes?.at(-1);
	if (!stroke) return null;
	const { points, width } = stroke;
	const visible = imageVisibleSize(image);
	const middle = imageChromeHeight(image) / 2;
	for (let i = 0; i < points.length; i += 2) {
		const local = imagePixelToLocal(image, {
			x: points[i] + image.width / 2,
			y: points[i + 1] + image.height / 2,
		});
		const outsideX = Math.max(0, Math.abs(local.x) - visible.width / 2);
		const outsideY = Math.max(
			0,
			Math.abs(local.y - middle) - visible.height / 2,
		);
		if (Math.hypot(outsideX, outsideY) < width / 2) {
			return { imageId: image.id, painted, stroke };
		}
	}
	return null;
}

/**
 * The marks to fill next: the first, with every one that touches it, directly
 * or through another. Strokes over one thing make one hole, or the first fill
 * would copy the rest of it back in.
 */
export function nextMarks(marks: readonly FillMark[]): FillMark[] {
	const boxOf = ({ stroke }: FillMark) =>
		lineBox(stroke.points, stroke.width / 2);
	const next = marks.slice(0, 1);
	for (let i = 0; i < next.length; i++) {
		const box = boxOf(next[i]);
		for (const mark of marks) {
			if (
				mark.imageId === next[i].imageId &&
				!next.includes(mark) &&
				boxesOverlap(box, boxOf(mark))
			) {
				next.push(mark);
			}
		}
	}
	return next;
}

export const strokesOf = (marks: readonly FillMark[]): CutStroke[] =>
	marks.map(({ stroke }) => stroke);

// The marks' box in fractions of the image's size, from its top left, with `room`
// around it as a share of its longer side.
export function brushedBox(
	image: ImageLayer,
	marks: readonly FillMark[],
	room: number,
): Rect {
	const boxes = marks.map(({ stroke }) =>
		lineBox(stroke.points, stroke.width / 2),
	);
	const minX = Math.min(...boxes.map((box) => box.minX));
	const minY = Math.min(...boxes.map((box) => box.minY));
	const maxX = Math.max(...boxes.map((box) => box.maxX));
	const maxY = Math.max(...boxes.map((box) => box.maxY));
	const reach = room * Math.max(maxX - minX, maxY - minY);
	const along = (value: number, length: number) =>
		Math.max(0, Math.min(1, value / length + 0.5));
	const left = along(minX - reach, image.width);
	const top = along(minY - reach, image.height);
	const right = along(maxX + reach, image.width);
	const bottom = along(maxY + reach, image.height);
	return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * Whether the brush meant the whole object: it covers most of it, or a fair
 * part while keeping to it. Otherwise it's something larger than what was
 * brushed, like the shirt around a logo. Both are RGBA of the same size, white
 * where they are.
 */
export function brushesObject(brush: Uint8Array, object: Uint8Array): boolean {
	let [brushed, whole, both] = [0, 0, 0];
	for (let i = 0; i < brush.length; i += 4) {
		const inBrush = brush[i] > 127;
		const inObject = object[i] > 127;
		if (inBrush) brushed++;
		if (inObject) whole++;
		if (inBrush && inObject) both++;
	}
	if (both === 0) return false;
	const covered = both / whole;
	return (
		covered >= MOST_COVERED ||
		(covered >= PARTLY_COVERED && both / brushed >= KEPT_TO)
	);
}

// `image` with a cut that shows only `marks`. The first stroke covers the whole
// image, since one without a mask starts out all shown.
export function brushedSelection(
	image: ImageLayer,
	marks: readonly FillMark[],
): ImageLayer {
	const { mask: _, ...rest } = image;
	return {
		...rest,
		maskStrokes: [
			{
				type: "eraser",
				width: 2 * Math.hypot(image.width, image.height),
				points: [0, 0],
			},
			...strokesOf(marks),
		],
	};
}

// Whether a fill worked out from `before` still fits `now`: moving or adjusting
// the image doesn't matter, but undoing a fill or cutting it does.
export function stillFits(before: ImageLayer, now: ImageLayer): boolean {
	return (
		before.uri === now.uri &&
		before.mask === now.mask &&
		before.maskStrokes === now.maskStrokes &&
		sameFills(before.fills, now.fills)
	);
}

// By item: the steps of an open tool's session each hold their own list.
function sameFills(
	before: ImageLayer["fills"] = [],
	now: ImageLayer["fills"] = [],
): boolean {
	return (
		before.length === now.length &&
		before.every((fill, index) => fill === now[index])
	);
}
