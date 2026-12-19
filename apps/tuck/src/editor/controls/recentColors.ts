import {
	isBuiltInSwatchColor,
	normalizeHexColor,
} from "../document/documentColors";

export const CUSTOM_COLOR_KEY = "customColor";
export const RECENT_COLORS_KEY = "recentColors";
export const MAX_RECENT_COLORS = 6;

export function parseCustomColor(saved: unknown): string | null {
	return normalizeHexColor(saved);
}

/**
 * Schema-safe parser for persisted `recentColors`: validates `#RRGGBB`,
 * normalizes to uppercase, excludes built-in swatches, deduplicates in MRU
 * order, and caps at `MAX_RECENT_COLORS`.
 */
export function parseRecentColors(saved: unknown): string[] {
	if (!Array.isArray(saved)) return [];
	const result: string[] = [];
	const seen = new Set<string>();
	for (const item of saved) {
		const hex = normalizeHexColor(item);
		if (!hex || isBuiltInSwatchColor(hex) || seen.has(hex)) continue;
		seen.add(hex);
		result.push(hex);
		if (result.length >= MAX_RECENT_COLORS) break;
	}
	return result;
}

/**
 * Resolves effective recent custom swatches, falling back to legacy
 * `customColor` when `recentColors` has not been populated yet.
 */
export function resolveRecentColors(
	recent: readonly string[],
	legacyCustomColor: string | null,
): readonly string[] {
	if (recent.length > 0) return recent;
	const fallback = normalizeHexColor(legacyCustomColor);
	if (!fallback || isBuiltInSwatchColor(fallback)) return recent;
	return [fallback];
}

/**
 * Records a custom/eyedropper color at the front of the MRU list, ignoring
 * invalid strings and built-in swatches, deduplicating case-insensitively,
 * and capping at `MAX_RECENT_COLORS`.
 */
export function recordRecentColor(
	recent: readonly string[],
	color: string,
): string[] {
	const hex = normalizeHexColor(color);
	if (!hex || isBuiltInSwatchColor(hex)) return [...recent];
	const next = [hex];
	for (const item of recent) {
		const normalized = normalizeHexColor(item);
		if (!normalized || normalized === hex || isBuiltInSwatchColor(normalized)) {
			continue;
		}
		next.push(normalized);
		if (next.length >= MAX_RECENT_COLORS) break;
	}
	return next;
}

/**
 * Filters `recent` for display in the `Recent` row so colors already shown in
 * `In this project` or the 6 built-in swatches are never duplicated.
 */
export function visibleRecentColors(
	recent: readonly string[],
	projectColors: readonly string[],
): string[] {
	const hidden = new Set<string>();
	for (const color of projectColors) {
		const hex = normalizeHexColor(color);
		if (hex) hidden.add(hex);
	}
	const result: string[] = [];
	const seen = new Set<string>();
	for (const color of recent) {
		const hex = normalizeHexColor(color);
		if (!hex || isBuiltInSwatchColor(hex) || hidden.has(hex) || seen.has(hex)) {
			continue;
		}
		seen.add(hex);
		result.push(hex);
	}
	return result;
}
