import type { EditorDocument } from "../../document/document";
import { boundingBox, toDocumentSpace } from "../../document/geometry";
import type { LayerShadow } from "../shadow";
import { normalizeLayerShadow } from "../shadow";
import { type BoxShape, isPhotoSlot, shapeShadowScale } from "../shape/shape";
import { shapeBox } from "../shape/shapeGeometry";
import { frameScale } from "./frameUnits";
import {
	type ImageFrameChrome,
	type ImageLayer,
	imageBorderWidth,
	imageChromeHeight,
	imageShadowScale,
	imageShapeMask,
	normalizeImageFrameChrome,
	withImageCrop,
	withImageStyle,
} from "./image";
import { coverCrop, imageVisibleSize } from "./imageCrop";

export type SlotImage = {
	uri: string;
	width: number;
	height: number;
	opaque: boolean;
};

function rescaleShadow(
	shadow: LayerShadow | null | undefined,
	fromDocScale: number,
	toDocScale: number,
): LayerShadow | undefined {
	if (!shadow) return undefined;
	if (!(fromDocScale > 0) || !(toDocScale > 0)) {
		return normalizeLayerShadow(shadow);
	}
	const ratio = fromDocScale / toDocScale;
	if (Math.abs(ratio - 1) <= 1e-6) return normalizeLayerShadow(shadow);
	return normalizeLayerShadow({
		...shadow,
		blur: shadow.blur * ratio,
		offsetX: shadow.offsetX * ratio,
		offsetY: shadow.offsetY * ratio,
	});
}

export function fillPhotoSlot(slot: BoxShape, image: SlotImage): ImageLayer {
	const slotScaleX = Math.abs(slot.transform.scaleX) || 1;
	const slotScaleY = Math.abs(slot.transform.scaleY) || 1;
	const docWidth = slot.width * slotScaleX;
	const docHeight = slot.height * slotScaleY;
	const base: ImageLayer = {
		type: "image",
		id: slot.id,
		...(slot.name !== undefined ? { name: slot.name } : {}),
		uri: image.uri,
		width: image.width,
		height: image.height,
		flipped: false,
		opaque: image.opaque,
		transform: {
			x: slot.transform.x,
			y: slot.transform.y,
			scaleX: 1,
			scaleY: 1,
			rotation: slot.transform.rotation,
		},
		hidden: false,
		locked: false,
		...(slot.opacity !== undefined ? { opacity: slot.opacity } : {}),
		...(slot.blend !== undefined ? { blend: slot.blend } : {}),
	};
	const crop = coverCrop(
		{ width: image.width, height: image.height },
		{ width: docWidth, height: docHeight },
		{ x: 0.5, y: 0.5 },
	);
	const cropped = withImageCrop(base, crop, "frame");
	const visible = imageVisibleSize(cropped);
	const scale = docWidth / visible.width;
	const placed: ImageLayer = {
		...cropped,
		transform: {
			x: slot.transform.x,
			y: slot.transform.y,
			scaleX: scale,
			scaleY: scale,
			rotation: slot.transform.rotation,
		},
	};
	const rawRadius = slot.cornerRadius ?? 0;
	const clampedRadius = Number.isFinite(rawRadius)
		? Math.max(0, Math.min(rawRadius, Math.min(slot.width, slot.height) / 2))
		: 0;
	const cornerRadius = (clampedRadius * frameScale(slot.transform)) / scale;
	const fromDocScale =
		shapeShadowScale(slot) * Math.sqrt(slotScaleX * slotScaleY);
	const toDocScale = imageShadowScale(cropped) * scale;
	const shadow = rescaleShadow(slot.shadow, fromDocScale, toDocScale);
	return withImageStyle(placed, {
		cornerRadius,
		...(shadow !== undefined ? { shadow } : {}),
	});
}

function rescaleChrome(
	chrome: ImageFrameChrome | null | undefined,
	fromScale: number,
	toScale: number,
): ImageFrameChrome | undefined {
	const normalized = normalizeImageFrameChrome(chrome);
	if (!normalized) return undefined;
	const { scale = 1, ...style } = normalized;
	const next = (scale * fromScale) / toScale;
	return Math.abs(next - 1) <= 1e-6 ? style : { ...style, scale: next };
}

export function replaceImage(layer: ImageLayer, image: SlotImage): ImageLayer {
	const oldVisible = imageVisibleSize(layer);
	const oldScaleX = Math.abs(layer.transform.scaleX) || 1;
	const oldScaleY = Math.abs(layer.transform.scaleY) || 1;
	const frameWidth = oldVisible.width * oldScaleX;
	const frameHeight = oldVisible.height * oldScaleY;
	const base: ImageLayer = {
		type: "image",
		id: layer.id,
		...(layer.name !== undefined ? { name: layer.name } : {}),
		uri: image.uri,
		width: image.width,
		height: image.height,
		flipped: layer.flipped,
		...(layer.flippedY !== undefined ? { flippedY: layer.flippedY } : {}),
		opaque: image.opaque,
		transform: {
			x: layer.transform.x,
			y: layer.transform.y,
			scaleX: 1,
			scaleY: 1,
			rotation: layer.transform.rotation,
		},
		hidden: layer.hidden,
		locked: layer.locked,
		...(layer.resizable !== undefined ? { resizable: layer.resizable } : {}),
		...(layer.opacity !== undefined ? { opacity: layer.opacity } : {}),
		...(layer.blend !== undefined ? { blend: layer.blend } : {}),
		...(layer.adjustments !== undefined
			? { adjustments: layer.adjustments }
			: {}),
	};
	const crop = coverCrop(
		{ width: image.width, height: image.height },
		{ width: frameWidth, height: frameHeight },
		{ x: 0.5, y: 0.5 },
	);
	const cropped = withImageCrop(base, crop, "frame");
	const visible = imageVisibleSize(cropped);
	const scale = frameWidth / visible.width;
	const chrome = rescaleChrome(layer.chrome, oldScaleY, scale);
	const placed: ImageLayer = {
		...cropped,
		// Before styling, so the radius is limited by the card with its bar.
		...(chrome !== undefined ? { chrome } : {}),
		transform: {
			x: layer.transform.x,
			y: layer.transform.y,
			scaleX: scale,
			scaleY: scale,
			rotation: layer.transform.rotation,
		},
	};
	const oldFrameScale = frameScale(layer.transform);
	const nextCornerRadius = ((layer.cornerRadius ?? 0) * oldFrameScale) / scale;
	const oldBorderWidth = imageBorderWidth(layer);
	const nextBorderWidth =
		layer.borderColor && oldBorderWidth > 0
			? (oldBorderWidth * oldFrameScale) / scale
			: 0;
	const shapeMask = imageShapeMask(layer);
	const fromDocScale =
		imageShadowScale(layer) * Math.sqrt(oldScaleX * oldScaleY);
	const toDocScale = imageShadowScale(cropped) * scale;
	const shadow = rescaleShadow(layer.shadow, fromDocScale, toDocScale);
	const styled = withImageStyle(placed, {
		// 0 included, or the window would get its default radius.
		cornerRadius: nextCornerRadius,
		...(layer.borderColor && nextBorderWidth > 0
			? { borderColor: layer.borderColor, borderWidth: nextBorderWidth }
			: {}),
		...(shapeMask !== null ? { shapeMask } : {}),
		...(shadow !== undefined ? { shadow } : {}),
	});
	// The transform places the card's middle, and it's the photo's that stays.
	const rise =
		(imageChromeHeight(layer) * oldScaleY - imageChromeHeight(styled) * scale) /
		2;
	if (Math.abs(rise) < 1e-6) return styled;
	const { x, y } = toDocumentSpace(
		{ ...layer.transform, scaleX: 1, scaleY: 1 },
		{ x: 0, y: rise },
	);
	return { ...styled, transform: { ...styled.transform, x, y } };
}

function median(values: readonly number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	const n = sorted.length;
	return n % 2 === 1
		? sorted[(n - 1) / 2]
		: (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
}

type SlotMeasure = {
	slot: BoxShape;
	index: number;
	cx: number;
	cy: number;
	height: number;
};

export function emptySlotsInReadingOrder(document: EditorDocument): BoxShape[] {
	const items: SlotMeasure[] = [];
	document.layers.forEach((layer, index) => {
		if (!isPhotoSlot(layer) || layer.hidden || layer.locked) return;
		const cy = layer.transform.y;
		const cx = layer.transform.x;
		const height = boundingBox(layer.transform, shapeBox(layer)).halfHeight * 2;
		items.push({ slot: layer, index, cx, cy, height });
	});
	if (items.length === 0) return [];
	const band = median(items.map((item) => item.height)) / 2;
	const byY = [...items].sort(
		(a, b) => a.cy - b.cy || a.cx - b.cx || a.index - b.index,
	);
	const rows: SlotMeasure[][] = [];
	let rowY = byY[0].cy;
	let row: SlotMeasure[] = [byY[0]];
	for (const item of byY.slice(1)) {
		if (Math.abs(item.cy - rowY) <= band) {
			row.push(item);
		} else {
			rows.push(row);
			row = [item];
			rowY = item.cy;
		}
	}
	rows.push(row);
	return rows.flatMap((each) =>
		[...each]
			.sort((a, b) => a.cx - b.cx || a.index - b.index)
			.map((item) => item.slot),
	);
}
