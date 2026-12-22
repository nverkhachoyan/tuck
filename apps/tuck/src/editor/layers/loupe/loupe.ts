import {
	type Box,
	type Point,
	type Rect,
	type Transform,
	toDocumentSpace,
} from "../../document/geometry";
import { isFields, isPositive, MIN_STORED_SIZE } from "../../document/values";
import { areaTransform, createLayerId, type LayerBase } from "../base";
import {
	isLayerShadow,
	type LayerShadow,
	normalizeLayerShadow,
	shadowsEqual,
	softShadow,
} from "../shadow";

export type LoupeShape = "circle" | "rect";

export const DEFAULT_LOUPE_ZOOM = 2.0;
export const MIN_LOUPE_ZOOM = 1.5;
export const MAX_LOUPE_ZOOM = 4.0;
export const DEFAULT_LOUPE_CORNER_RADIUS = 16;
export const DEFAULT_LOUPE_BORDER_COLOR = "#FFFFFF";
export const DEFAULT_LOUPE_BORDER_WIDTH = 4;
export const MAX_LOUPE_BORDER_WIDTH = 24;
// Layer-local distance below which a detached source snaps back to center.
export const LOUPE_SOURCE_DETACH_THRESHOLD = 4;
export const MIN_LOUPE_SHADOW_SCALE = 24;
export const MAX_LOUPE_SHADOW_SCALE = 160;

export type LoupeLayer = LayerBase & {
	type: "loupe";
	shape: LoupeShape;
	width: number;
	height: number;
	// For "rect", clamped to min(width, height) / 2.
	cornerRadius?: number;
	// 1.5–4.0, default 2.0.
	zoom: number;
	// Optional detached sample point in layer-local coordinates (absent = { x: 0, y: 0 }, lens center).
	source?: Point;
	// Draws subtle connector line + source reticle when source is detached (default true when detached).
	connector?: boolean;
	borderColor: string;
	borderWidth: number;
	shadow?: LayerShadow | null;
};

export type LoupeStyle = {
	shape: LoupeShape;
	cornerRadius?: number;
	zoom: number;
	source?: Point | null;
	connector?: boolean;
	borderColor: string;
	borderWidth: number;
	shadow?: LayerShadow | null;
};

export type LoupeEdit = Partial<LoupeStyle>;

export const defaultLoupeStyle: LoupeStyle = {
	shape: "circle",
	cornerRadius: DEFAULT_LOUPE_CORNER_RADIUS,
	zoom: DEFAULT_LOUPE_ZOOM,
	connector: true,
	borderColor: DEFAULT_LOUPE_BORDER_COLOR,
	borderWidth: DEFAULT_LOUPE_BORDER_WIDTH,
	shadow: softShadow(),
};

export type LoupeSubsceneTransform = [
	{ scaleX: number },
	{ scaleY: number },
	{ rotate: number },
	{ scale: number },
	{ translateX: number },
	{ translateY: number },
];

export function clampLoupeZoom(value: number): number {
	"worklet";
	if (!Number.isFinite(value)) return DEFAULT_LOUPE_ZOOM;
	const clamped = Math.min(MAX_LOUPE_ZOOM, Math.max(MIN_LOUPE_ZOOM, value));
	return Math.round(clamped * 100) / 100;
}

export function clampLoupeCornerRadius(
	halfWidth: number,
	halfHeight: number,
	cornerRadius: number,
): number {
	"worklet";
	if (!Number.isFinite(cornerRadius) || cornerRadius <= 0) return 0;
	return Math.min(cornerRadius, Math.min(halfWidth, halfHeight));
}

export function loupeCornerRadius(
	layer: Pick<LoupeLayer, "shape" | "width" | "height" | "cornerRadius">,
): number {
	"worklet";
	if (layer.shape !== "rect") return 0;
	return clampLoupeCornerRadius(
		layer.width / 2,
		layer.height / 2,
		layer.cornerRadius ?? 0,
	);
}

export function clampLoupeBorderWidth(value: number): number {
	"worklet";
	if (!Number.isFinite(value) || value <= 0) return DEFAULT_LOUPE_BORDER_WIDTH;
	const clamped = Math.min(MAX_LOUPE_BORDER_WIDTH, value);
	return Math.max(MIN_STORED_SIZE, Math.round(clamped * 100) / 100);
}

export function loupeShadowScale(width: number, height: number): number {
	"worklet";
	const raw = Math.min(width, height) * 0.25;
	if (!Number.isFinite(raw)) return MIN_LOUPE_SHADOW_SCALE;
	return Math.max(
		MIN_LOUPE_SHADOW_SCALE,
		Math.min(raw, MAX_LOUPE_SHADOW_SCALE),
	);
}

export function loupeSource(layer: Pick<LoupeLayer, "source">): Point {
	"worklet";
	return layer.source ?? { x: 0, y: 0 };
}

export function isLoupeSourceDetached(
	source: Point,
	threshold?: number,
): boolean {
	"worklet";
	const limit = threshold ?? LOUPE_SOURCE_DETACH_THRESHOLD;
	return Math.hypot(source.x, source.y) > limit;
}

export function loupeShowsConnector(
	layer: Pick<LoupeLayer, "connector">,
	source: Point,
): boolean {
	"worklet";
	return layer.connector !== false && isLoupeSourceDetached(source);
}

export function loupeReticleRadius(
	halfWidth: number,
	halfHeight: number,
	borderWidth: number,
): number {
	"worklet";
	const base = Math.min(halfWidth, halfHeight) * 0.14;
	return Math.max(8, Math.min(base, 18) + borderWidth * 0.3);
}

export function loupeConnectorEndpoints(
	shape: LoupeShape,
	halfWidth: number,
	halfHeight: number,
	cornerRadius: number,
	borderWidth: number,
	source: Point,
	reticleRadius: number,
): { from: Point; to: Point } | null {
	"worklet";
	const dist = Math.hypot(source.x, source.y);
	if (!(dist > LOUPE_SOURCE_DETACH_THRESHOLD)) return null;
	const ux = source.x / dist;
	const uy = source.y / dist;
	const a = halfWidth + borderWidth / 2;
	const b = halfHeight + borderWidth / 2;
	if (!(a > 0) || !(b > 0)) return null;

	let tLens: number;
	if (shape === "circle") {
		const denom = Math.hypot(ux / a, uy / b);
		if (!(denom > 0)) return null;
		tLens = 1 / denom;
	} else {
		const ax = Math.abs(ux);
		const ay = Math.abs(uy);
		const tx = ax > 1e-6 ? a / ax : Number.POSITIVE_INFINITY;
		const ty = ay > 1e-6 ? b / ay : Number.POSITIVE_INFINITY;
		tLens = Math.min(tx, ty);
		const clampedR = clampLoupeCornerRadius(
			halfWidth,
			halfHeight,
			cornerRadius,
		);
		if (clampedR > 0) {
			const outerR = Math.min(clampedR + borderWidth / 2, Math.min(a, b));
			const px = ax * tLens;
			const py = ay * tLens;
			const cx = a - outerR;
			const cy = b - outerR;
			if (px > cx && py > cy) {
				const dot = ax * cx + ay * cy;
				const disc = dot * dot - (cx * cx + cy * cy - outerR * outerR);
				tLens = dot + Math.sqrt(Math.max(0, disc));
			}
		}
	}

	const tReticle = dist - reticleRadius;
	if (tReticle <= tLens + 1) return null;
	return {
		from: { x: ux * tLens, y: uy * tLens },
		to: { x: ux * tReticle, y: uy * tReticle },
	};
}

/**
 * Layer-local symmetric box covering the lens, its border stroke, and any
 * detached source reticle (never inflated by shadow reach).
 */
export function loupeVisualBounds(
	layer: Pick<
		LoupeLayer,
		"shape" | "width" | "height" | "borderWidth" | "source" | "connector"
	>,
): Box {
	"worklet";
	const halfBorder = layer.borderWidth / 2;
	let halfWidth = layer.width / 2 + halfBorder;
	let halfHeight = layer.height / 2 + halfBorder;
	const source = loupeSource(layer);
	if (isLoupeSourceDetached(source)) {
		const reticlePad =
			loupeReticleRadius(layer.width / 2, layer.height / 2, layer.borderWidth) +
			Math.max(2, layer.borderWidth * 0.65);
		halfWidth = Math.max(halfWidth, Math.abs(source.x) + reticlePad);
		halfHeight = Math.max(halfHeight, Math.abs(source.y) + reticlePad);
	}
	return { halfWidth, halfHeight };
}

/**
 * Skia transform list mapping the document-space subscene into layer-local
 * space so `toDocumentSpace(transform, source)` lands at `(0, 0)` magnified
 * by `zoom` in upright document orientation.
 */
export function loupeSubsceneTransform(
	transform: Transform,
	source: Point,
	zoom: number,
): LoupeSubsceneTransform | null {
	"worklet";
	if (
		Math.abs(transform.scaleX) < 1e-6 ||
		Math.abs(transform.scaleY) < 1e-6 ||
		!(zoom > 0)
	) {
		return null;
	}
	const sourceDoc = toDocumentSpace(transform, source);
	return [
		{ scaleX: 1 / transform.scaleX },
		{ scaleY: 1 / transform.scaleY },
		{ rotate: -transform.rotation },
		{ scale: zoom },
		{ translateX: -sourceDoc.x },
		{ translateY: -sourceDoc.y },
	];
}

/**
 * Returns the visible layers strictly below `index` excluding any `loupe`
 * layers, guaranteeing zero recursion when rendering a loupe's subscene.
 */
export function belowLoupeLayers<T extends { type: string; hidden: boolean }>(
	layers: readonly T[],
	index: number,
): T[] {
	const end = Math.max(0, Math.min(index, layers.length));
	const result: T[] = [];
	for (let i = 0; i < end; i++) {
		const candidate = layers[i];
		if (!candidate.hidden && candidate.type !== "loupe") {
			result.push(candidate);
		}
	}
	return result;
}

function normalizeCornerRadius(value: number | undefined): number | undefined {
	if (value === undefined || !Number.isFinite(value) || value <= 0) {
		return undefined;
	}
	return Math.round(value * 100) / 100;
}

function normalizeSource(value: Point | null | undefined): Point | undefined {
	if (
		!value ||
		!Number.isFinite(value.x) ||
		!Number.isFinite(value.y) ||
		!isLoupeSourceDetached(value)
	) {
		return undefined;
	}
	return {
		x: Math.round(value.x * 100) / 100,
		y: Math.round(value.y * 100) / 100,
	};
}

function pointsEqual(a: Point | undefined, b: Point | undefined): boolean {
	if (!a && !b) return true;
	if (!a || !b) return false;
	return a.x === b.x && a.y === b.y;
}

export function createLoupeLayer(
	area: Rect,
	style: Partial<LoupeStyle> = {},
): LoupeLayer {
	const shape: LoupeShape = style.shape ?? defaultLoupeStyle.shape;
	const cornerRadius =
		shape === "rect"
			? normalizeCornerRadius(style.cornerRadius ?? DEFAULT_LOUPE_CORNER_RADIUS)
			: undefined;
	const zoom = clampLoupeZoom(style.zoom ?? DEFAULT_LOUPE_ZOOM);
	const source = normalizeSource(style.source);
	const connector = style.connector === false ? false : undefined;
	const borderColor =
		typeof style.borderColor === "string" && style.borderColor.length > 0
			? style.borderColor
			: DEFAULT_LOUPE_BORDER_COLOR;
	const borderWidth = clampLoupeBorderWidth(
		style.borderWidth ?? DEFAULT_LOUPE_BORDER_WIDTH,
	);
	const shadow =
		style.shadow === undefined
			? softShadow()
			: normalizeLayerShadow(style.shadow);

	return {
		type: "loupe",
		id: createLayerId("loupe"),
		shape,
		width: area.width,
		height: area.height,
		...(cornerRadius !== undefined ? { cornerRadius } : {}),
		zoom,
		...(source !== undefined ? { source } : {}),
		...(connector !== undefined ? { connector } : {}),
		borderColor,
		borderWidth,
		...(shadow !== undefined ? { shadow } : {}),
		transform: areaTransform(area),
		hidden: false,
		locked: false,
	};
}

export function restyleLoupe(layer: LoupeLayer, patch: LoupeEdit): LoupeLayer {
	const nextShape = patch.shape ?? layer.shape;
	const rawCornerRadius =
		patch.cornerRadius !== undefined
			? patch.cornerRadius
			: nextShape === "rect"
				? (layer.cornerRadius ?? DEFAULT_LOUPE_CORNER_RADIUS)
				: undefined;
	const nextCornerRadius =
		nextShape === "rect" ? normalizeCornerRadius(rawCornerRadius) : undefined;
	const nextZoom =
		patch.zoom !== undefined ? clampLoupeZoom(patch.zoom) : layer.zoom;
	const nextSource =
		patch.source !== undefined ? normalizeSource(patch.source) : layer.source;
	const nextConnector =
		patch.connector !== undefined
			? patch.connector === false
				? false
				: undefined
			: layer.connector;
	const nextBorderColor =
		patch.borderColor !== undefined && patch.borderColor.length > 0
			? patch.borderColor
			: layer.borderColor;
	const nextBorderWidth =
		patch.borderWidth !== undefined
			? clampLoupeBorderWidth(patch.borderWidth)
			: layer.borderWidth;
	const nextShadow =
		patch.shadow !== undefined
			? normalizeLayerShadow(patch.shadow)
			: layer.shadow;

	if (
		nextShape === layer.shape &&
		nextCornerRadius === layer.cornerRadius &&
		nextZoom === layer.zoom &&
		pointsEqual(nextSource, layer.source) &&
		nextConnector === layer.connector &&
		nextBorderColor === layer.borderColor &&
		nextBorderWidth === layer.borderWidth &&
		shadowsEqual(nextShadow, layer.shadow)
	) {
		return layer;
	}

	const {
		cornerRadius: _cornerRadius,
		source: _source,
		connector: _connector,
		shadow: _shadow,
		...base
	} = layer;

	return {
		...base,
		shape: nextShape,
		zoom: nextZoom,
		borderColor: nextBorderColor,
		borderWidth: nextBorderWidth,
		...(nextCornerRadius !== undefined
			? { cornerRadius: nextCornerRadius }
			: {}),
		...(nextSource !== undefined ? { source: nextSource } : {}),
		...(nextConnector !== undefined ? { connector: nextConnector } : {}),
		...(nextShadow !== undefined && nextShadow !== null
			? { shadow: nextShadow }
			: {}),
	};
}

function isLoupeShape(value: unknown): value is LoupeShape {
	return value === "circle" || value === "rect";
}

function isPoint(value: unknown): value is Point {
	return (
		isFields(value) &&
		typeof value.x === "number" &&
		Number.isFinite(value.x) &&
		typeof value.y === "number" &&
		Number.isFinite(value.y)
	);
}

export function isLoupeLayer(
	value: Record<string, unknown>,
): value is LoupeLayer {
	return (
		value.type === "loupe" &&
		isLoupeShape(value.shape) &&
		isPositive(value.width) &&
		isPositive(value.height) &&
		(value.cornerRadius === undefined ||
			(typeof value.cornerRadius === "number" &&
				Number.isFinite(value.cornerRadius) &&
				value.cornerRadius >= 0)) &&
		typeof value.zoom === "number" &&
		Number.isFinite(value.zoom) &&
		value.zoom >= MIN_LOUPE_ZOOM &&
		value.zoom <= MAX_LOUPE_ZOOM &&
		(value.source === undefined || isPoint(value.source)) &&
		(value.connector === undefined || typeof value.connector === "boolean") &&
		typeof value.borderColor === "string" &&
		value.borderColor.length > 0 &&
		isPositive(value.borderWidth) &&
		(value.shadow === undefined ||
			value.shadow === null ||
			isLayerShadow(value.shadow))
	);
}
