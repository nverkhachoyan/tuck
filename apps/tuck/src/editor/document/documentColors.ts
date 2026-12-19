import { imageBorderWidth } from "../layers/image/image";
import type { Layer } from "../layers/layer";
import { hasLayerShadow } from "../layers/shadow";
import { isLine, shapeFillMode } from "../layers/shape/shape";
import { spotlightBorderWidth } from "../layers/spotlight/spotlight";
import { isLinearGradientBackground } from "./background";
import type { EditorDocument } from "./document";
import { assertNever } from "./values";

/** The 6 built-in quick swatches excluded by default from document and recent color rows. */
export const BUILT_IN_SWATCH_COLORS = [
	"#FFFFFF",
	"#000000",
	"#FF3B30",
	"#FFD60A",
	"#34C759",
	"#0A84FF",
] as const;

export const MAX_DOCUMENT_COLORS = 8;

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const BUILT_IN_SET = new Set<string>(BUILT_IN_SWATCH_COLORS);

/** Normalizes a `#RRGGBB` string to uppercase, or returns null for invalid values. */
export function normalizeHexColor(value: unknown): string | null {
	return typeof value === "string" && HEX_COLOR.test(value)
		? value.toUpperCase()
		: null;
}

export function isBuiltInSwatchColor(color: string): boolean {
	const normalized = normalizeHexColor(color);
	return normalized !== null && BUILT_IN_SET.has(normalized);
}

function extractBackgroundColors(
	background: EditorDocument["background"],
	push: (color: unknown) => void,
) {
	if (typeof background === "string") {
		push(background);
		return;
	}
	if (isLinearGradientBackground(background)) {
		for (const stop of background.colors) push(stop);
	}
}

// Structured per layer kind with `assertNever` so Phase 2 (`shape.shadow`) and
// Phase 3 (`image.borderColor` / `image.shadow`) extend cleanly in place.
function extractLayerColors(layer: Layer, push: (color: unknown) => void) {
	if (layer.hidden) return;
	switch (layer.type) {
		case "text":
			push(layer.color);
			push(layer.outlineColor);
			push(layer.backgroundColor);
			push(layer.shadow?.color);
			return;
		case "shape":
			push(layer.color);
			if (!isLine(layer) && shapeFillMode(layer) !== "outline") {
				push(layer.fill);
			}
			push(layer.labelStyle?.color);
			push(layer.shadow?.color);
			return;
		case "drawing":
			for (const stroke of layer.strokes) {
				if (stroke.type === "pen") push(stroke.color);
			}
			return;
		case "redaction":
			if (layer.effect.type === "solid") push(layer.effect.color);
			return;
		case "image":
			if (imageBorderWidth(layer) > 0) push(layer.borderColor);
			if (hasLayerShadow(layer.shadow)) push(layer.shadow.color);
			return;
		case "spotlight":
			push(layer.dimColor);
			if (spotlightBorderWidth(layer) > 0) push(layer.borderColor);
			return;
		case "loupe":
			push(layer.borderColor);
			if (hasLayerShadow(layer.shadow)) push(layer.shadow.color);
			return;
		default:
			assertNever(layer);
	}
}

type ColorStats = {
	count: number;
	lastOrder: number;
	firstSlot: number;
};

/**
 * Extracts unique normalized uppercase hex colors currently visible in `document`
 * (canvas background + non-hidden layers), excluding `exclude` (defaults to the
 * 6 built-in swatches). Sorted deterministically by frequency (visible sources
 * using the color), then most recent layer, then property order, capped at 8.
 */
export function documentColors(
	document: EditorDocument,
	exclude: readonly string[] = BUILT_IN_SWATCH_COLORS,
): string[] {
	const excluded = new Set<string>();
	for (const color of exclude) {
		const normalized = normalizeHexColor(color);
		if (normalized) excluded.add(normalized);
	}

	const stats = new Map<string, ColorStats>();

	const collectSource = (
		order: number,
		visit: (push: (color: unknown) => void) => void,
	) => {
		const seenInSource = new Set<string>();
		let slot = 0;
		visit((raw) => {
			const hex = normalizeHexColor(raw);
			const currentSlot = slot++;
			if (!hex || excluded.has(hex) || seenInSource.has(hex)) return;
			seenInSource.add(hex);
			const existing = stats.get(hex);
			if (existing) {
				existing.count += 1;
				existing.lastOrder = order;
			} else {
				stats.set(hex, { count: 1, lastOrder: order, firstSlot: currentSlot });
			}
		});
	};

	collectSource(0, (push) =>
		extractBackgroundColors(document.background, push),
	);
	for (let i = 0; i < document.layers.length; i++) {
		const layer = document.layers[i];
		collectSource(i + 1, (push) => extractLayerColors(layer, push));
	}

	return [...stats.entries()]
		.sort(([, a], [, b]) => {
			if (b.count !== a.count) return b.count - a.count;
			if (b.lastOrder !== a.lastOrder) return b.lastOrder - a.lastOrder;
			return a.firstSlot - b.firstSlot;
		})
		.slice(0, MAX_DOCUMENT_COLORS)
		.map(([hex]) => hex);
}
