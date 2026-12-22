import { type Point, type Rect, toLayerSpace } from "../../document/geometry";
import { MIN_STORED_SIZE } from "../../document/values";
import { type CutStroke, type ImageLayer, imageLocalToPixel } from "./image";

// Rounded to keep saved projects small. Adding 0 turns a flipped -0 into 0.
const roundPixel = (value: number) => Math.round(value * 100) / 100 + 0;
const roundSize = (value: number) =>
	Math.max(MIN_STORED_SIZE, roundPixel(value));

// Drawn without its mask, a cut-out would show what it cut away. A selection
// hides nothing, so it can draw right away.
export function canDrawCut(
	layer: ImageLayer,
	hasMask: boolean,
	asSelection: boolean,
): boolean {
	return layer.mask === undefined || hasMask || asSelection;
}

export function isCutOut(layer: ImageLayer): boolean {
	return layer.mask !== undefined || layer.maskStrokes !== undefined;
}

export function selectsNothing(
	layer: ImageLayer,
	emptyMask: string | null,
): boolean {
	if (!isCutOut(layer)) return true;
	return (
		emptyMask !== null &&
		layer.mask === emptyMask &&
		!layer.maskStrokes?.some((stroke) => stroke.type === "pen")
	);
}

export function removalOf(
	before: ImageLayer,
	selection: ImageLayer,
	emptyMask: string | null,
): { from: ImageLayer | null; selection: ImageLayer } | null {
	if (selectsNothing(selection, emptyMask)) return null;
	return { from: isCutOut(before) ? before : null, selection };
}

// Strokes were painted against the old mask, so they go with it, unless the new
// one grew or shrank from it (`keepStrokes`).
export function withMask(
	layer: ImageLayer,
	mask: string | null,
	{ keepStrokes = false } = {},
): ImageLayer {
	const strokes = keepStrokes ? layer.maskStrokes : undefined;
	if ((layer.mask ?? null) === mask && layer.maskStrokes === strokes) {
		return layer;
	}
	const { mask: _, maskStrokes: __, ...rest } = layer;
	const shown = mask === null ? rest : { ...rest, mask };
	return strokes ? { ...shown, maskStrokes: strokes } : shown;
}

export function withInvertedCut(layer: ImageLayer, mask: string): ImageLayer {
	const inverted = { ...layer, mask };
	if (!layer.maskStrokes) return inverted;
	return {
		...inverted,
		maskStrokes: layer.maskStrokes.map((stroke) => ({
			...stroke,
			type: stroke.type === "pen" ? "eraser" : "pen",
		})),
	};
}

export function addMaskStroke(
	layer: ImageLayer,
	stroke: CutStroke,
): ImageLayer {
	const { transform } = layer;
	const points: number[] = [];
	for (let i = 0; i < stroke.points.length; i += 2) {
		const local = toLayerSpace(transform, {
			x: stroke.points[i],
			y: stroke.points[i + 1],
		});
		const pixel = imageLocalToPixel(layer, local);
		points.push(roundPixel(pixel.x - layer.width / 2));
		points.push(roundPixel(pixel.y - layer.height / 2));
	}
	const scale = Math.sqrt(Math.abs(transform.scaleX * transform.scaleY));
	return {
		...layer,
		maskStrokes: [
			...(layer.maskStrokes ?? []),
			{
				type: stroke.type,
				width: roundSize(stroke.width / scale),
				...(stroke.feather === undefined
					? {}
					: { feather: roundSize(stroke.feather / scale) }),
				points,
			},
		],
	};
}

export function imagePointAt(
	layer: ImageLayer,
	point: Point,
): { x: number; y: number } | null {
	const { x, y } = imageFraction(layer, point);
	return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y } : null;
}

export function imageRectAt(layer: ImageLayer, rect: Rect): Rect | null {
	const corners = [
		{ x: rect.x, y: rect.y },
		{ x: rect.x + rect.width, y: rect.y },
		{ x: rect.x, y: rect.y + rect.height },
		{ x: rect.x + rect.width, y: rect.y + rect.height },
	].map((corner) => imageFraction(layer, corner));
	const xs = corners.map((corner) => corner.x);
	const ys = corners.map((corner) => corner.y);
	const left = Math.max(0, Math.min(...xs));
	const top = Math.max(0, Math.min(...ys));
	const right = Math.min(1, Math.max(...xs));
	const bottom = Math.min(1, Math.max(...ys));
	if (right <= left || bottom <= top) return null;
	return { x: left, y: top, width: right - left, height: bottom - top };
}

// As fractions of the image's width and height, from its top left.
function imageFraction(layer: ImageLayer, point: Point): Point {
	const pixel = imageLocalToPixel(layer, toLayerSpace(layer.transform, point));
	return {
		x: pixel.x / layer.width,
		y: pixel.y / layer.height,
	};
}
