import { useCallback, useMemo } from "react";
import { usePreference } from "@/platform/usePreference";
import {
	CUSTOM_COLOR_KEY,
	parseCustomColor,
	parseRecentColors,
	RECENT_COLORS_KEY,
	recordRecentColor,
	resolveRecentColors,
} from "./controls/recentColors";
import type { EditorDocument } from "./document/document";
import {
	documentColors as extractDocumentColors,
	isBuiltInSwatchColor,
	normalizeHexColor,
} from "./document/documentColors";

/**
 * Persisted MRU custom/eyedropper swatches and live document palette for
 * `EditorWorkspace`, keeping legacy `customColor` intact so earlier saved
 * preferences carry over seamlessly.
 */
export function useWorkspaceColors(document: EditorDocument) {
	const [legacyCustomColor, setLegacyCustomColor] = usePreference(
		CUSTOM_COLOR_KEY,
		parseCustomColor,
	);
	const [savedRecentColors, setSavedRecentColors] = usePreference(
		RECENT_COLORS_KEY,
		parseRecentColors,
	);
	const recentColors = useMemo(
		() => resolveRecentColors(savedRecentColors, legacyCustomColor),
		[savedRecentColors, legacyCustomColor],
	);
	const customColor = recentColors[0] ?? legacyCustomColor;
	const projectColors = useMemo(
		() => extractDocumentColors(document),
		[document],
	);
	const colorPalette = useMemo(
		() => ({ documentColors: projectColors, recentColors }),
		[projectColors, recentColors],
	);
	const recordCustomColor = useCallback(
		(color: string) => {
			const normalized = normalizeHexColor(color);
			if (!normalized || isBuiltInSwatchColor(normalized)) return;
			setSavedRecentColors((prev) =>
				recordRecentColor(
					resolveRecentColors(prev, legacyCustomColor),
					normalized,
				),
			);
			setLegacyCustomColor(normalized);
		},
		[legacyCustomColor, setLegacyCustomColor, setSavedRecentColors],
	);

	return {
		customColor,
		recentColors,
		projectColors,
		colorPalette,
		recordCustomColor,
	};
}
