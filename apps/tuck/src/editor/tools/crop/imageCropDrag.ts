import type { Point, Size } from "../../document/geometry";
import {
	clampImageCrop,
	coverCrop,
	type ImageCrop,
	MIN_IMAGE_CROP_PIXELS,
} from "../../layers/image/imageCrop";
import { type CropHandle, SNAP } from "./cropDrag";

export type ImageCropLimits = {
	image: Size;
	ratio: number | null;
	minPixels: number;
	// Optional snap tolerance in unflipped image pixels (omit or <= 0 to disable snapping).
	tolerance?: number;
};

function clamp(value: number, low: number, high: number): number {
	"worklet";
	return Math.min(Math.max(value, low), Math.max(low, high));
}

function isFinitePositive(value: number): boolean {
	"worklet";
	return Number.isFinite(value) && value > 0;
}

function snapAxis(
	position: number,
	min: number,
	max: number,
	tolerance: number,
	lowBit: number,
	highBit: number,
	centerBit: number,
): { position: number; snapped: number } {
	"worklet";
	if (!(tolerance > 0)) return { position, snapped: 0 };
	const candidates: [number, number][] = [
		[min, lowBit],
		[max, highBit],
		[(min + max) / 2, centerBit],
	];
	let bestPosition = position;
	let bestSnapped = 0;
	let bestDistance = tolerance + 1;
	let found = false;
	for (let i = 0; i < candidates.length; i++) {
		const candidate = candidates[i];
		const distance = Math.abs(candidate[0] - position);
		if (distance <= tolerance && (!found || distance < bestDistance)) {
			found = true;
			bestDistance = distance;
			bestPosition = candidate[0];
			bestSnapped = candidate[1];
		}
	}
	if (!found) return { position, snapped: 0 };
	return { position: bestPosition, snapped: bestSnapped };
}

function snapResizeEdge(
	value: number,
	low: number,
	high: number,
	target: number,
	tolerance: number,
	bit: number,
): { value: number; snapped: number } {
	"worklet";
	if (
		tolerance > 0 &&
		target >= low &&
		target <= high &&
		Math.abs(value - target) <= tolerance
	) {
		return { value: target, snapped: bit };
	}
	return { value, snapped: 0 };
}

// [target scale, pixels per scale unit, snap bit]
function snapLockedScale(
	scale: number,
	minScale: number,
	maxScale: number,
	tolerance: number,
	candidates: [number, number, number][],
): { scale: number; snapped: number } {
	"worklet";
	if (!(tolerance > 0)) return { scale, snapped: 0 };
	let bestScale = scale;
	let bestSnapped = 0;
	let bestDistance = tolerance + 1;
	let found = false;
	for (let i = 0; i < candidates.length; i++) {
		const candidate = candidates[i];
		const targetScale = candidate[0];
		if (targetScale < minScale || targetScale > maxScale) continue;
		const distance = Math.abs(targetScale - scale) * candidate[1];
		if (distance <= tolerance && (!found || distance < bestDistance)) {
			found = true;
			bestDistance = distance;
			bestScale = targetScale;
			bestSnapped = candidate[2];
		}
	}
	if (!found) return { scale, snapped: 0 };
	return { scale: bestScale, snapped: bestSnapped };
}

function dragMove(
	start: ImageCrop,
	dx: number,
	dy: number,
	W: number,
	H: number,
	tolerance: number,
): { crop: ImageCrop; snapped: number } {
	"worklet";
	const startX = start.x * W;
	const startY = start.y * H;
	const cropWidth = start.width * W;
	const cropHeight = start.height * H;
	const maxX = Math.max(0, W - cropWidth);
	const maxY = Math.max(0, H - cropHeight);
	const clampedX = clamp(startX - dx, 0, maxX);
	const clampedY = clamp(startY - dy, 0, maxY);
	const snapX = snapAxis(
		clampedX,
		0,
		maxX,
		tolerance,
		SNAP.left,
		SNAP.right,
		SNAP.centerX,
	);
	const snapY = snapAxis(
		clampedY,
		0,
		maxY,
		tolerance,
		SNAP.top,
		SNAP.bottom,
		SNAP.centerY,
	);
	const snapped = snapX.snapped | snapY.snapped;
	if (dx === 0 && dy === 0 && snapped === 0) return { crop: start, snapped: 0 };
	const nextX = snapX.position === startX ? start.x : snapX.position / W;
	const nextY = snapY.position === startY ? start.y : snapY.position / H;
	if (nextX === start.x && nextY === start.y) {
		return { crop: start, snapped };
	}
	return {
		crop: {
			x: nextX,
			y: nextY,
			width: start.width,
			height: start.height,
		},
		snapped,
	};
}

function dragFree(
	start: ImageCrop,
	handle: CropHandle,
	dx: number,
	dy: number,
	W: number,
	H: number,
	minW: number,
	minH: number,
	tolerance: number,
): { crop: ImageCrop; snapped: number } {
	"worklet";
	const startX = start.x * W;
	const startY = start.y * H;
	const startW = start.width * W;
	const startH = start.height * H;
	let left = startX;
	let right = startX + startW;
	let top = startY;
	let bottom = startY + startH;
	let snapped = 0;
	const movesLeft = handle.includes("left");
	const movesRight = handle.includes("right");
	const movesTop = handle.includes("top");
	const movesBottom = handle.includes("bottom");

	if (movesLeft) {
		const low = 0;
		const high = Math.max(0, right - minW);
		let value = clamp(startX + dx, low, high);
		const snap = snapResizeEdge(value, low, high, 0, tolerance, SNAP.left);
		value = snap.value;
		snapped |= snap.snapped;
		left = value;
	} else if (movesRight) {
		const low = Math.min(W, left + minW);
		const high = W;
		let value = clamp(right + dx, low, high);
		const snap = snapResizeEdge(value, low, high, W, tolerance, SNAP.right);
		value = snap.value;
		snapped |= snap.snapped;
		right = value;
	}

	if (movesTop) {
		const low = 0;
		const high = Math.max(0, bottom - minH);
		let value = clamp(startY + dy, low, high);
		const snap = snapResizeEdge(value, low, high, 0, tolerance, SNAP.top);
		value = snap.value;
		snapped |= snap.snapped;
		top = value;
	} else if (movesBottom) {
		const low = Math.min(H, top + minH);
		const high = H;
		let value = clamp(bottom + dy, low, high);
		const snap = snapResizeEdge(value, low, high, H, tolerance, SNAP.bottom);
		value = snap.value;
		snapped |= snap.snapped;
		bottom = value;
	}

	if (dx === 0 && dy === 0 && snapped === 0) {
		return { crop: start, snapped: 0 };
	}

	const nextX = movesLeft ? (left === startX ? start.x : left / W) : start.x;
	const widthPixels = right - left;
	const nextWidth =
		movesLeft || movesRight
			? widthPixels === startW
				? start.width
				: widthPixels / W
			: start.width;
	const nextY = movesTop ? (top === startY ? start.y : top / H) : start.y;
	const heightPixels = bottom - top;
	const nextHeight =
		movesTop || movesBottom
			? heightPixels === startH
				? start.height
				: heightPixels / H
			: start.height;
	if (
		nextX === start.x &&
		nextY === start.y &&
		nextWidth === start.width &&
		nextHeight === start.height
	) {
		return { crop: start, snapped };
	}
	return {
		crop: { x: nextX, y: nextY, width: nextWidth, height: nextHeight },
		snapped,
	};
}

function dragLocked(
	start: ImageCrop,
	handle: CropHandle,
	dx: number,
	dy: number,
	W: number,
	H: number,
	ratio: number,
	minW: number,
	minH: number,
	tolerance: number,
): { crop: ImageCrop; snapped: number } {
	"worklet";
	const startX = start.x * W;
	const startY = start.y * H;
	const startW = start.width * W;
	const startH = start.height * H;
	const horizontal = handle.includes("left")
		? -1
		: handle.includes("right")
			? 1
			: 0;
	const vertical = handle.includes("top")
		? -1
		: handle.includes("bottom")
			? 1
			: 0;
	const isCorner = horizontal !== 0 && vertical !== 0;
	const centerX = startX + startW / 2;
	const centerY = startY + startH / 2;
	const imageMaxScale = Math.min(H, W / ratio);
	const minScale = Math.min(Math.max(minW / ratio, minH), imageMaxScale);
	let fixedX = startX;
	let fixedY = startY;
	let desiredScale: number;
	let maxScale: number;

	if (isCorner) {
		fixedX = horizontal > 0 ? startX : startX + startW;
		fixedY = vertical > 0 ? startY : startY + startH;
		const desiredW = startW + horizontal * dx;
		const desiredH = startH + vertical * dy;
		desiredScale = (desiredW * ratio + desiredH) / (ratio * ratio + 1);
		const maxW = horizontal > 0 ? W - fixedX : fixedX;
		const maxH = vertical > 0 ? H - fixedY : fixedY;
		maxScale = Math.min(maxW / ratio, maxH);
	} else if (horizontal !== 0) {
		fixedX = horizontal > 0 ? startX : startX + startW;
		const desiredW = startW + horizontal * dx;
		desiredScale = desiredW / ratio;
		const maxW = horizontal > 0 ? W - fixedX : fixedX;
		const maxH = 2 * Math.min(centerY, H - centerY);
		maxScale = Math.min(maxW / ratio, maxH);
	} else {
		fixedY = vertical > 0 ? startY : startY + startH;
		const desiredH = startH + vertical * dy;
		desiredScale = desiredH;
		const maxH = vertical > 0 ? H - fixedY : fixedY;
		const maxW = 2 * Math.min(centerX, W - centerX);
		maxScale = Math.min(maxH, maxW / ratio);
	}

	let scale = clamp(desiredScale, minScale, maxScale);
	const candidates: [number, number, number][] = [];
	if (horizontal !== 0) {
		const edge = horizontal > 0 ? "right" : "left";
		const targetEdge = horizontal > 0 ? W : 0;
		const targetScale =
			horizontal > 0
				? (targetEdge - fixedX) / ratio
				: (fixedX - targetEdge) / ratio;
		candidates.push([targetScale, ratio, SNAP[edge]]);
	}
	if (vertical !== 0) {
		const edge = vertical > 0 ? "bottom" : "top";
		const targetEdge = vertical > 0 ? H : 0;
		const targetScale =
			vertical > 0 ? targetEdge - fixedY : fixedY - targetEdge;
		candidates.push([targetScale, 1, SNAP[edge]]);
	}
	const snappedResult = snapLockedScale(
		scale,
		minScale,
		maxScale,
		tolerance,
		candidates,
	);
	scale = snappedResult.scale;
	const snapped = snappedResult.snapped;
	if (dx === 0 && dy === 0 && snapped === 0) return { crop: start, snapped: 0 };

	const width = scale * ratio;
	const height = scale;
	let x: number;
	let y: number;
	if (isCorner) {
		x = horizontal > 0 ? fixedX : fixedX - width;
		y = vertical > 0 ? fixedY : fixedY - height;
	} else if (horizontal !== 0) {
		x = horizontal > 0 ? fixedX : fixedX - width;
		y = centerY - height / 2;
	} else {
		x = centerX - width / 2;
		y = vertical > 0 ? fixedY : fixedY - height;
	}
	x = clamp(x, 0, Math.max(0, W - width));
	y = clamp(y, 0, Math.max(0, H - height));

	const nextX = x === startX ? start.x : x / W;
	const nextY = y === startY ? start.y : y / H;
	const nextWidth = width === startW ? start.width : width / W;
	const nextHeight = height === startH ? start.height : height / H;
	if (
		nextX === start.x &&
		nextY === start.y &&
		nextWidth === start.width &&
		nextHeight === start.height
	) {
		return { crop: start, snapped };
	}
	return {
		crop: { x: nextX, y: nextY, width: nextWidth, height: nextHeight },
		snapped,
	};
}

/** Same as `dragImageCrop`, also returning `SNAP` bits for edges/center lines hit when `limits.tolerance` > 0. */
export function dragImageCropWithSnap(
	start: ImageCrop,
	handle: CropHandle,
	dx: number,
	dy: number,
	limits: ImageCropLimits,
): { crop: ImageCrop; snapped: number } {
	"worklet";
	const { image } = limits;
	if (
		!isFinitePositive(image.width) ||
		!isFinitePositive(image.height) ||
		!Number.isFinite(dx) ||
		!Number.isFinite(dy)
	) {
		return { crop: clampImageCrop(start, image), snapped: 0 };
	}
	const W = image.width;
	const H = image.height;
	const minPixels =
		typeof limits.minPixels === "number" && Number.isFinite(limits.minPixels)
			? limits.minPixels
			: 0;
	const minPx = Math.max(MIN_IMAGE_CROP_PIXELS, minPixels);
	const minW = Math.min(W, minPx);
	const minH = Math.min(H, minPx);
	const tolerance = limits.tolerance ?? 0;
	if (handle === "move") {
		return dragMove(start, dx, dy, W, H, tolerance);
	}
	const ratio = limits.ratio;
	if (ratio !== null && Number.isFinite(ratio) && ratio > 0) {
		return dragLocked(
			start,
			handle,
			dx,
			dy,
			W,
			H,
			ratio,
			minW,
			minH,
			tolerance,
		);
	}
	return dragFree(start, handle, dx, dy, W, H, minW, minH, tolerance);
}

/** dx/dy in unflipped image pixels. "move" pans the content: the crop moves opposite to the finger. */
export function dragImageCrop(
	start: ImageCrop,
	handle: CropHandle,
	dx: number,
	dy: number,
	limits: ImageCropLimits,
): ImageCrop {
	"worklet";
	return dragImageCropWithSnap(start, handle, dx, dy, limits).crop;
}

/** factor > 1 zooms in; focus is 0–1 inside the current crop; keeps the frame's aspect; never smaller than MIN or larger than the cover fit. */
export function zoomImageCrop(
	start: ImageCrop,
	factor: number,
	focus: Point,
	limits: ImageCropLimits,
): ImageCrop {
	"worklet";
	if (!Number.isFinite(factor) || factor <= 0 || factor === 1) return start;
	const { image } = limits;
	if (!isFinitePositive(image.width) || !isFinitePositive(image.height)) {
		return clampImageCrop(start, image);
	}
	if (
		!isFinitePositive(start.width) ||
		!isFinitePositive(start.height) ||
		!Number.isFinite(start.x) ||
		!Number.isFinite(start.y)
	) {
		return clampImageCrop(start, image);
	}
	const W = image.width;
	const H = image.height;
	const aspect = (start.width * W) / (start.height * H);
	const maxWidth = Math.min(1, (H * aspect) / W);
	const maxHeight = Math.min(1, W / aspect / H);
	const minPixels =
		typeof limits.minPixels === "number" && Number.isFinite(limits.minPixels)
			? limits.minPixels
			: 0;
	const minPx = Math.max(MIN_IMAGE_CROP_PIXELS, minPixels);
	const minWidth = Math.min(1, minPx / W);
	const minHeight = Math.min(1, minPx / H);
	const maxScale = Math.min(maxWidth / start.width, maxHeight / start.height);
	const minScale = Math.min(
		Math.max(minWidth / start.width, minHeight / start.height),
		maxScale,
	);
	if (factor > 1 && minScale >= 1) return start;
	if (factor < 1 && maxScale <= 1) return start;
	const scale = clamp(1 / factor, minScale, maxScale);
	if (scale === 1) return start;
	const nextWidth = start.width * scale;
	const nextHeight = start.height * scale;
	const fx = Number.isFinite(focus.x) ? clamp(focus.x, 0, 1) : 0.5;
	const fy = Number.isFinite(focus.y) ? clamp(focus.y, 0, 1) : 0.5;
	const nextX = clamp(
		start.x + fx * (start.width - nextWidth),
		0,
		1 - nextWidth,
	);
	const nextY = clamp(
		start.y + fy * (start.height - nextHeight),
		0,
		1 - nextHeight,
	);
	if (
		nextX === start.x &&
		nextY === start.y &&
		nextWidth === start.width &&
		nextHeight === start.height
	) {
		return start;
	}
	return { x: nextX, y: nextY, width: nextWidth, height: nextHeight };
}

export function imageCropRatio(crop: ImageCrop, image: Size): number {
	"worklet";
	if (
		!isFinitePositive(crop.width) ||
		!isFinitePositive(crop.height) ||
		!isFinitePositive(image.width) ||
		!isFinitePositive(image.height)
	) {
		return 1;
	}
	return (crop.width * image.width) / (crop.height * image.height);
}

/** Re-cuts `crop` to `ratio` around its center, as large as fits in the image. */
export function withCropRatio(
	crop: ImageCrop,
	ratio: number,
	image: Size,
): ImageCrop {
	"worklet";
	if (
		!Number.isFinite(ratio) ||
		ratio <= 0 ||
		!isFinitePositive(image.width) ||
		!isFinitePositive(image.height)
	) {
		return clampImageCrop(crop, image);
	}
	const center = {
		x: crop.x + crop.width / 2,
		y: crop.y + crop.height / 2,
	};
	return clampImageCrop(
		coverCrop(image, { width: ratio, height: 1 }, center),
		image,
	);
}
