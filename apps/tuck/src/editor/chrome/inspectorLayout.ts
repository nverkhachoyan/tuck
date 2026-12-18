// Plain TypeScript so inspector tab and split-pane layout rules are tested in Node.

export type InspectorTab = "split" | "props" | "layers";

export const INSPECTOR_TAB_KEY = "inspectorTab";
export const INSPECTOR_SPLIT_KEY = "inspectorSplitRatio";

export const DEFAULT_INSPECTOR_SPLIT_RATIO = 0.55;
export const INSPECTOR_SPLIT_MIN_RATIO = 0.25;
export const INSPECTOR_SPLIT_MAX_RATIO = 0.8;

// Minimum heights in Split mode so neither pane collapses. Layers yields space
// while the soft keyboard is up so Properties keeps room for the focused field.
export const PROPS_MIN_HEIGHT = 160;
export const LAYERS_MIN_HEIGHT = 160;
export const LAYERS_KEYBOARD_MIN_HEIGHT = 110;

export function parseInspectorTab(saved: unknown): InspectorTab {
	return saved === "split" || saved === "props" || saved === "layers"
		? saved
		: "split";
}

export function clampInspectorSplitRatio(ratio: number): number {
	if (!Number.isFinite(ratio)) return DEFAULT_INSPECTOR_SPLIT_RATIO;
	return Math.min(
		INSPECTOR_SPLIT_MAX_RATIO,
		Math.max(INSPECTOR_SPLIT_MIN_RATIO, ratio),
	);
}

export function parseInspectorSplitRatio(saved: unknown): number {
	return typeof saved === "number"
		? clampInspectorSplitRatio(saved)
		: DEFAULT_INSPECTOR_SPLIT_RATIO;
}

/**
 * Deterministic pixel heights for the wide inspector's Split panes.
 * Fixing the top pane's height from `bodyHeight` and `ratio` keeps `Layers`
 * completely stationary as Properties or right-panel tools change height.
 */
export function inspectorSplitHeights({
	bodyHeight,
	splitterHeight,
	ratio,
	keyboardOverlap,
}: {
	bodyHeight: number;
	splitterHeight: number;
	ratio: number;
	keyboardOverlap: number;
}): {
	usableHeight: number;
	minTop: number;
	maxTop: number;
	topHeight: number;
	bottomHeight: number;
} {
	const usableHeight = Math.max(0, bodyHeight - splitterHeight);
	if (usableHeight <= 0) {
		return {
			usableHeight: 0,
			minTop: 0,
			maxTop: 0,
			topHeight: 0,
			bottomHeight: 0,
		};
	}
	const minLayers =
		keyboardOverlap > 0 ? LAYERS_KEYBOARD_MIN_HEIGHT : LAYERS_MIN_HEIGHT;
	let minTop: number;
	let maxTop: number;
	if (usableHeight <= PROPS_MIN_HEIGHT + minLayers) {
		// Short viewport (e.g. iPad landscape with software keyboard): keep both
		// panes visible in proportion rather than overflowing.
		const share = PROPS_MIN_HEIGHT / (PROPS_MIN_HEIGHT + minLayers);
		minTop = Math.round(usableHeight * share);
		maxTop = minTop;
	} else {
		minTop = Math.min(PROPS_MIN_HEIGHT, usableHeight - minLayers);
		maxTop = Math.max(minTop, usableHeight - minLayers);
	}
	const topHeight = Math.min(
		maxTop,
		Math.max(
			minTop,
			Math.round(usableHeight * clampInspectorSplitRatio(ratio)),
		),
	);
	return {
		usableHeight,
		minTop,
		maxTop,
		topHeight,
		bottomHeight: usableHeight - topHeight,
	};
}

/**
 * Pressing `L` on wide opens the inspector (leaving Zen if active) and focuses
 * the `Layers` tab, or toggles back to `Split` if already viewing `Layers`.
 */
export function wideInspectorForLayersKey({
	zen,
	inspectorOpen,
	tab,
}: {
	zen: boolean;
	inspectorOpen: boolean;
	tab: InspectorTab;
}): { zen: boolean; inspectorOpen: boolean; tab: InspectorTab } {
	if (zen || !inspectorOpen) {
		return { zen: false, inspectorOpen: true, tab: "layers" };
	}
	return {
		zen: false,
		inspectorOpen: true,
		tab: tab === "layers" ? "split" : "layers",
	};
}

/** Ensures a `rightPanel` tool (or wide Adjust) is visible when `Layers`-only is active. */
export function inspectorTabForRightPanel(tab: InspectorTab): InspectorTab {
	return tab === "layers" ? "split" : tab;
}
