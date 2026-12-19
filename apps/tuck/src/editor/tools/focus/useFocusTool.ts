import { useCallback, useEffect, useMemo, useState } from "react";
import { usePreference } from "@/platform/usePreference";
import type { CanvasInput } from "../../canvas/input/canvasInput";
import type { ToolStroke } from "../../canvas/input/canvasTool";
import type { EditorDocument } from "../../document/document";
import { type Size, shortSide } from "../../document/geometry";
import type {
	SpotlightEdit,
	SpotlightLayer,
} from "../../layers/spotlight/spotlight";
import { setSpotlightStyle as restyledSpotlightDocument } from "../../layers/spotlight/spotlightEdits";
import { useStore } from "../../store";
import { selectSelectedSpotlight } from "../../store/selectors";
import type { ToolEnv } from "../toolEnv";
import {
	type FocusSettings,
	parseFocusSettings,
	spotlightPatch,
	spotlightStyleFor,
	withSelectedSpotlight,
} from "./focusSettings";

export type FocusController = ReturnType<typeof useFocusTool>;

export type SpotlightStyleControls = {
	settings: FocusSettings;
	change: (next: FocusSettings) => void;
	preview: (next: FocusSettings) => void;
	endPreview: () => void;
	maxCornerRadius: number;
};

const useFocusSettings = () =>
	usePreference("focusSettings", parseFocusSettings);

function maxCornerRadiusFor(
	layer: SpotlightLayer | null | undefined,
	canvasShortSide: number,
): number {
	if (layer) {
		return Math.max(
			1,
			Math.round(
				(Math.min(layer.width, layer.height) / 2) *
					Math.abs(layer.transform.scaleX),
			),
		);
	}
	return Math.max(40, Math.round(canvasShortSide * 0.15));
}

/** Restyles a selected spotlight layer directly (used in Properties and phone dock). */
export function useSelectedSpotlightStyle(
	layer: SpotlightLayer,
	documentSize: Size,
	onRestylePreview?: (document: EditorDocument | null) => void,
): SpotlightStyleControls {
	const { setSpotlightStyle } = useStore((state) => state.actions);
	const [focusSettings, setFocusSettings] = useFocusSettings();
	const settings = useMemo(
		() => withSelectedSpotlight(focusSettings, layer),
		[focusSettings, layer],
	);

	const change = (next: FocusSettings) => {
		setFocusSettings(next);
		setSpotlightStyle(
			layer.id,
			spotlightPatch(settings, next, layer.transform.scaleX),
		);
	};

	const preview = (next: FocusSettings) => {
		if (!onRestylePreview) return;
		const document = useStore.getState().document;
		if (!document) return;
		onRestylePreview(
			restyledSpotlightDocument(
				document,
				layer.id,
				spotlightPatch(settings, next, layer.transform.scaleX),
			),
		);
	};

	const endPreview = useCallback(
		() => onRestylePreview?.(null),
		[onRestylePreview],
	);
	useEffect(() => () => onRestylePreview?.(null), [onRestylePreview]);

	return {
		settings,
		change,
		preview,
		endPreview,
		maxCornerRadius: maxCornerRadiusFor(layer, shortSide(documentSize)),
	};
}

export function useFocusTool({
	document,
	documentSize,
}: Pick<ToolEnv, "document" | "documentSize">) {
	const selectedSpotlight = useStore(selectSelectedSpotlight);
	const { addSpotlight, setSpotlightStyle } = useStore(
		(state) => state.actions,
	);
	const [focusSettings, setFocusSettings] = useFocusSettings();

	const settings = useMemo(
		() =>
			selectedSpotlight
				? withSelectedSpotlight(focusSettings, selectedSpotlight)
				: focusSettings,
		[focusSettings, selectedSpotlight],
	);

	// Drawn but not saved until a slider drag ends, so a drag is one undo step.
	const [unsaved, setUnsaved] = useState<{
		layerId: string;
		patch: SpotlightEdit;
	} | null>(null);

	const restyling = useMemo(
		() =>
			unsaved &&
			restyledSpotlightDocument(document, unsaved.layerId, unsaved.patch),
		[document, unsaved],
	);

	const preview = (next: FocusSettings) => {
		if (!selectedSpotlight) return;
		const patch = spotlightPatch(
			settings,
			next,
			selectedSpotlight.transform.scaleX,
		);
		setUnsaved({ layerId: selectedSpotlight.id, patch });
	};

	const endPreview = useCallback(() => setUnsaved(null), []);

	const change = (next: FocusSettings) => {
		setFocusSettings(next);
		if (selectedSpotlight) {
			setSpotlightStyle(
				selectedSpotlight.id,
				spotlightPatch(settings, next, selectedSpotlight.transform.scaleX),
			);
		}
	};

	const finishStroke = (stroke: ToolStroke) => {
		if (stroke.type !== "drawSpotlight") return;
		addSpotlight(stroke.rect, stroke.style);
	};

	const canvasInput = useMemo<CanvasInput>(
		() => ({
			type: "tool",
			tool: {
				type: "drawSpotlight",
				style: spotlightStyleFor(settings),
			},
		}),
		[settings],
	);

	return {
		settings,
		change,
		preview,
		endPreview,
		restyling,
		canvasInput,
		finishStroke,
		maxCornerRadius: maxCornerRadiusFor(
			selectedSpotlight,
			shortSide(documentSize),
		),
	};
}
