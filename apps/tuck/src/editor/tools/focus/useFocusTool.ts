import { useCallback, useEffect, useMemo, useState } from "react";
import { usePreference } from "@/platform/usePreference";
import type { CanvasInput } from "../../canvas/input/canvasInput";
import type { ToolStroke } from "../../canvas/input/canvasTool";
import type { EditorDocument } from "../../document/document";
import {
	maxCornerRadiusFor,
	type Size,
	shortSide,
} from "../../document/geometry";
import {
	isLoupeSourceDetached,
	type LoupeEdit,
	type LoupeLayer,
	loupeSource,
} from "../../layers/loupe/loupe";
import { setLoupeStyle as restyledLoupeDocument } from "../../layers/loupe/loupeEdits";
import type {
	SpotlightEdit,
	SpotlightLayer,
} from "../../layers/spotlight/spotlight";
import { setSpotlightStyle as restyledSpotlightDocument } from "../../layers/spotlight/spotlightEdits";
import { useStore } from "../../store";
import {
	selectSelectedLoupe,
	selectSelectedSpotlight,
} from "../../store/selectors";
import { newestLayer } from "../newestLayer";
import type { ToolEnv } from "../toolEnv";
import {
	type FocusMode,
	type FocusSettings,
	type LoupeSettings,
	loupePatch,
	loupeStyleFor,
	parseFocusSettings,
	spotlightPatch,
	spotlightStyleFor,
	withSelectedLoupe,
	withSelectedSpotlight,
} from "./focusSettings";

export type FocusController = ReturnType<typeof useFocusTool>;

// Both take the newest settings, as those last rendered can be behind.
export type SpotlightSettingsEdit = (current: FocusSettings) => FocusSettings;
export type LoupeSettingsEdit = (current: LoupeSettings) => LoupeSettings;

export type SpotlightStyleControls = {
	settings: FocusSettings;
	change: (edit: SpotlightSettingsEdit) => void;
	preview: (edit: SpotlightSettingsEdit) => void;
	endPreview: () => void;
	maxCornerRadius: number;
};

export type LoupeStyleControls = {
	settings: LoupeSettings;
	change: (edit: LoupeSettingsEdit) => void;
	preview: (edit: LoupeSettingsEdit) => void;
	endPreview: () => void;
	maxCornerRadius: number;
	sourceDetached: boolean;
	resetSource: () => void;
};

export const useFocusSettings = () =>
	usePreference("focusSettings", parseFocusSettings);

// `edit` made to the settings as `layer` shows them, or to the saved ones when
// there's no layer, and what it changes on the layer.
function editedSpotlight(
	saved: FocusSettings,
	layer: SpotlightLayer | undefined,
	edit: SpotlightSettingsEdit,
) {
	const before = layer ? withSelectedSpotlight(saved, layer) : saved;
	const next = edit(before);
	return {
		next,
		patch: spotlightPatch(before, next, layer?.transform.scaleX ?? 1),
	};
}

function editedLoupe(
	saved: LoupeSettings,
	layer: LoupeLayer | undefined,
	edit: LoupeSettingsEdit,
) {
	const before = layer ? withSelectedLoupe(saved, layer) : saved;
	const next = edit(before);
	return {
		next,
		patch: loupePatch(before, next, layer?.transform.scaleX ?? 1),
	};
}

/** Restyles a selected spotlight layer directly (used in Properties and phone dock). */
export function useSelectedSpotlightStyle(
	layer: SpotlightLayer,
	documentSize: Size,
	onRestylePreview?: (document: EditorDocument | null) => void,
): SpotlightStyleControls {
	const { setSpotlightStyle } = useStore((state) => state.actions);
	const [focusSettings, setFocusSettings, readFocusSettings] =
		useFocusSettings();
	const settings = useMemo(
		() => withSelectedSpotlight(focusSettings, layer),
		[focusSettings, layer],
	);

	const applyEdit = (edit: SpotlightSettingsEdit) =>
		editedSpotlight(
			readFocusSettings(),
			newestLayer(layer.id, "spotlight"),
			edit,
		);

	const change = (edit: SpotlightSettingsEdit) => {
		const { next, patch } = applyEdit(edit);
		setFocusSettings(next);
		setSpotlightStyle(layer.id, patch);
	};

	const preview = (edit: SpotlightSettingsEdit) => {
		if (!onRestylePreview) return;
		const document = useStore.getState().document;
		if (!document) return;
		onRestylePreview(
			restyledSpotlightDocument(document, layer.id, applyEdit(edit).patch),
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

/** Restyles a selected loupe layer directly (used in Properties and phone dock). */
export function useSelectedLoupeStyle(
	layer: LoupeLayer,
	documentSize: Size,
	onRestylePreview?: (document: EditorDocument | null) => void,
): LoupeStyleControls {
	const { setLoupeStyle } = useStore((state) => state.actions);
	const [focusSettings, setFocusSettings, readFocusSettings] =
		useFocusSettings();
	const settings = useMemo(
		() => withSelectedLoupe(focusSettings.loupe, layer),
		[focusSettings.loupe, layer],
	);

	const applyEdit = (edit: LoupeSettingsEdit) =>
		editedLoupe(
			readFocusSettings().loupe,
			newestLayer(layer.id, "loupe"),
			edit,
		);

	const change = (edit: LoupeSettingsEdit) => {
		const { next, patch } = applyEdit(edit);
		setFocusSettings((current) => ({ ...current, loupe: next }));
		setLoupeStyle(layer.id, patch);
	};

	const preview = (edit: LoupeSettingsEdit) => {
		if (!onRestylePreview) return;
		const document = useStore.getState().document;
		if (!document) return;
		onRestylePreview(
			restyledLoupeDocument(document, layer.id, applyEdit(edit).patch),
		);
	};

	const endPreview = useCallback(
		() => onRestylePreview?.(null),
		[onRestylePreview],
	);
	useEffect(() => () => onRestylePreview?.(null), [onRestylePreview]);

	const resetSource = () => {
		setLoupeStyle(layer.id, { source: null });
	};

	return {
		settings,
		change,
		preview,
		endPreview,
		maxCornerRadius: maxCornerRadiusFor(layer, shortSide(documentSize)),
		sourceDetached: isLoupeSourceDetached(loupeSource(layer)),
		resetSource,
	};
}

type UnsavedFocusEdit =
	| { kind: "spotlight"; layerId: string; patch: SpotlightEdit }
	| { kind: "loupe"; layerId: string; patch: LoupeEdit };

export function useFocusTool({
	document,
	documentSize,
}: Pick<ToolEnv, "document" | "documentSize">) {
	const selectedSpotlight = useStore(selectSelectedSpotlight);
	const selectedLoupe = useStore(selectSelectedLoupe);
	const {
		addSpotlight,
		setSpotlightStyle,
		addLoupe,
		setLoupeStyle,
		selectLayer,
	} = useStore((state) => state.actions);
	const [focusSettings, setFocusSettings, readFocusSettings] =
		useFocusSettings();

	const mode: FocusMode = selectedSpotlight
		? "spotlight"
		: selectedLoupe
			? "loupe"
			: focusSettings.mode;

	const spotlightSettings = useMemo(
		() =>
			selectedSpotlight
				? withSelectedSpotlight(focusSettings, selectedSpotlight)
				: focusSettings,
		[focusSettings, selectedSpotlight],
	);

	const loupeSettings = useMemo(
		() =>
			selectedLoupe
				? withSelectedLoupe(focusSettings.loupe, selectedLoupe)
				: focusSettings.loupe,
		[focusSettings.loupe, selectedLoupe],
	);

	// Drawn but not saved until a slider drag ends, so a drag is one undo step.
	const [unsaved, setUnsaved] = useState<UnsavedFocusEdit | null>(null);

	const restyling = useMemo(() => {
		if (!unsaved) return null;
		if (unsaved.kind === "spotlight") {
			return restyledSpotlightDocument(
				document,
				unsaved.layerId,
				unsaved.patch,
			);
		}
		return restyledLoupeDocument(document, unsaved.layerId, unsaved.patch);
	}, [document, unsaved]);

	const endPreview = useCallback(() => setUnsaved(null), []);

	const applySpotlightEdit = (edit: SpotlightSettingsEdit) =>
		editedSpotlight(
			readFocusSettings(),
			newestLayer(selectedSpotlight?.id, "spotlight"),
			edit,
		);

	const previewSpotlight = (edit: SpotlightSettingsEdit) => {
		if (!selectedSpotlight) return;
		const { patch } = applySpotlightEdit(edit);
		setUnsaved({ kind: "spotlight", layerId: selectedSpotlight.id, patch });
	};

	const changeSpotlight = (edit: SpotlightSettingsEdit) => {
		const { next, patch } = applySpotlightEdit(edit);
		setFocusSettings({ ...next, mode: "spotlight" });
		if (selectedSpotlight) setSpotlightStyle(selectedSpotlight.id, patch);
	};

	const applyLoupeEdit = (edit: LoupeSettingsEdit) =>
		editedLoupe(
			readFocusSettings().loupe,
			newestLayer(selectedLoupe?.id, "loupe"),
			edit,
		);

	const previewLoupe = (edit: LoupeSettingsEdit) => {
		if (!selectedLoupe) return;
		const { patch } = applyLoupeEdit(edit);
		setUnsaved({ kind: "loupe", layerId: selectedLoupe.id, patch });
	};

	const changeLoupe = (edit: LoupeSettingsEdit) => {
		const { next, patch } = applyLoupeEdit(edit);
		setFocusSettings((current) => ({
			...current,
			mode: "loupe",
			loupe: next,
		}));
		if (selectedLoupe) setLoupeStyle(selectedLoupe.id, patch);
	};

	const resetLoupeSource = () => {
		if (selectedLoupe) {
			setLoupeStyle(selectedLoupe.id, { source: null });
		}
	};

	const setMode = (nextMode: FocusMode) => {
		setUnsaved(null);
		setFocusSettings({ ...focusSettings, mode: nextMode });
		if (
			(nextMode === "loupe" && selectedSpotlight) ||
			(nextMode === "spotlight" && selectedLoupe)
		) {
			selectLayer(null);
		}
	};

	const finishStroke = (stroke: ToolStroke) => {
		if (stroke.type === "drawSpotlight") {
			addSpotlight(stroke.rect, stroke.style);
		} else if (stroke.type === "drawLoupe") {
			addLoupe(stroke.rect, stroke.style);
		}
	};

	const canvasInput = useMemo<CanvasInput>(() => {
		if (mode === "loupe") {
			return {
				type: "tool",
				tool: {
					type: "drawLoupe",
					style: loupeStyleFor(loupeSettings),
				},
			};
		}
		return {
			type: "tool",
			tool: {
				type: "drawSpotlight",
				style: spotlightStyleFor(spotlightSettings),
			},
		};
	}, [mode, loupeSettings, spotlightSettings]);

	const canvasShortSide = shortSide(documentSize);

	const spotlight: SpotlightStyleControls = {
		settings: spotlightSettings,
		change: changeSpotlight,
		preview: previewSpotlight,
		endPreview,
		maxCornerRadius: maxCornerRadiusFor(selectedSpotlight, canvasShortSide),
	};

	const loupe: LoupeStyleControls = {
		settings: loupeSettings,
		change: changeLoupe,
		preview: previewLoupe,
		endPreview,
		maxCornerRadius: maxCornerRadiusFor(selectedLoupe, canvasShortSide),
		sourceDetached: selectedLoupe
			? isLoupeSourceDetached(loupeSource(selectedLoupe))
			: false,
		resetSource: resetLoupeSource,
	};

	return {
		mode,
		setMode,
		spotlight,
		loupe,
		restyling,
		canvasInput,
		finishStroke,
	};
}
