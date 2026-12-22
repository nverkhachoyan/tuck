import { useCallback, useEffect } from "react";
import { layerBounds } from "../../canvas/selection/layerBounds";
import type { DocumentBackground } from "../../document/background";
import type { EditorDocument } from "../../document/document";
import {
	CANVAS_PADDING_PRESETS,
	canvasPaddingForPreset,
	matchingCanvasPaddingPreset,
	setBackground as withBackground,
} from "../../document/documentEdits";
import { framingAnchor } from "../../document/framing";
import type { Size } from "../../document/geometry";
import { defaultTidyGap } from "../../layers/layerLayout";
import { useStore } from "../../store";

// In the order of `CANVAS_PADDING_PRESETS`.
export const PADDING_OPTIONS = [
	{ title: "None" },
	{ title: "S" },
	{ title: "M" },
	{ title: "L" },
] as const;

export type CanvasControls = ReturnType<typeof useCanvasControls>;

/**
 * The canvas's own settings, for the phone's Canvas tool and the wide editor's
 * Canvas section. Each change is written at once, as its own undo step.
 * `onRestylePreview` (which should be stable) draws a background still being
 * dragged, and is given null when the drag ends.
 */
export function useCanvasControls(
	document: EditorDocument,
	onRestylePreview: (document: EditorDocument | null) => void,
) {
	const {
		resizeCanvas,
		setBackground,
		padCanvas,
		applyCanvasFrame,
		fitCanvasToContent,
	} = useStore((state) => state.actions);
	const paddingPreset = matchingCanvasPaddingPreset(document);

	const previewBackground = useCallback(
		(next: DocumentBackground) => {
			const current = useStore.getState().document;
			if (current) onRestylePreview(withBackground(current, next));
		},
		[onRestylePreview],
	);
	const endPreview = useCallback(
		() => onRestylePreview(null),
		[onRestylePreview],
	);
	useEffect(() => endPreview, [endPreview]);
	const pickBackground = useCallback(
		(next: DocumentBackground) => {
			onRestylePreview(null);
			setBackground(next);
		},
		[onRestylePreview, setBackground],
	);

	return {
		width: document.width,
		height: document.height,
		resize: (size: Partial<Size>) => resizeCanvas(size),
		hasStartingPhoto: framingAnchor(document).layer !== null,
		// Where the padding is in `PADDING_OPTIONS`, or -1 when it matches none.
		paddingIndex:
			paddingPreset === null
				? -1
				: CANVAS_PADDING_PRESETS.indexOf(paddingPreset),
		pickPadding: (index: number) => {
			const preset = CANVAS_PADDING_PRESETS[index];
			if (preset) padCanvas(canvasPaddingForPreset(document, preset));
		},
		framePhoto: () => applyCanvasFrame(),
		canFitToContent: document.layers.some((layer) => !layer.hidden),
		fitToContent: () =>
			fitCanvasToContent(defaultTidyGap(document), layerBounds),
		background: document.background,
		pickBackground,
		previewBackground,
		endPreview,
	};
}
