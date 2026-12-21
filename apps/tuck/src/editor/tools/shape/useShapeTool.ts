import { useCallback, useEffect, useMemo, useState } from "react";
import { useMigratedPreference } from "@/platform/usePreference";
import type { CanvasInput } from "../../canvas/input/canvasInput";
import type { ToolStroke } from "../../canvas/input/canvasTool";
import type { EditorDocument } from "../../document/document";
import {
	maxCornerRadiusFor,
	type Size,
	shortSide,
} from "../../document/geometry";
import { countSequenceBadges } from "../../layers/shape/connectorBindings";
import {
	createRoughSeed,
	defaultBadgeText,
	incrementBadgeText,
	isLine,
	nextBadgeText,
	normalizeBadgeText,
	type ShapeEdit,
	type ShapeLayer,
	shapeBadgeSequence,
	shapeBadgeText,
} from "../../layers/shape/shape";
import { setShapeStyle as restyledShapeDocument } from "../../layers/shape/shapeEdits";
import { useStore } from "../../store";
import { selectSelectedShape } from "../../store/selectors";
import type { ToolEnv } from "../toolEnv";
import {
	parseShapeSettings,
	type ShapeSettings,
	shapePatch,
	shapeStyleFor,
	stepShapeSize,
	withSelectedShape,
} from "./shapeSettings";

export type ShapeController = ReturnType<typeof useShapeTool>;

export type BadgeControlsState = {
	value: string;
	editingSelected: boolean;
	nextValue: string;
	onChangeValue: (text: string) => void;
	onReset: () => void;
	onResequence?: () => void;
};

export type ShapeStyleControls = {
	settings: ShapeSettings;
	change: (next: ShapeSettings) => void;
	preview: (next: ShapeSettings) => void;
	endPreview: () => void;
	shortSide: number;
	maxCornerRadius: number;
	badge?: BadgeControlsState;
};

export const useShapeSettings = () =>
	useMigratedPreference("shapeSettings", "brushSettings", parseShapeSettings);

/** Restyles a selected shape layer directly (used in Properties and phone dock). */
export function useSelectedShapeStyle(
	layer: ShapeLayer,
	documentSize: Size,
	onRestylePreview?: (document: EditorDocument | null) => void,
): ShapeStyleControls {
	const { setShapeStyle, resequenceBadges } = useStore(
		(state) => state.actions,
	);
	const document = useStore((state) => state.document);
	const [shapeSettings, setShapeSettings] = useShapeSettings();
	const settings = useMemo(
		() => withSelectedShape(shapeSettings, layer, documentSize),
		[shapeSettings, layer, documentSize],
	);
	const change = (next: ShapeSettings) => {
		setShapeSettings(next);
		setShapeStyle(
			layer.id,
			shapePatch(settings, next, documentSize, layer.transform.scaleX, layer),
		);
	};
	const preview = (next: ShapeSettings) => {
		if (!onRestylePreview) return;
		const document = useStore.getState().document;
		if (!document) return;
		onRestylePreview(
			restyledShapeDocument(
				document,
				layer.id,
				shapePatch(settings, next, documentSize, layer.transform.scaleX, layer),
			),
		);
	};
	const endPreview = useCallback(
		() => onRestylePreview?.(null),
		[onRestylePreview],
	);
	useEffect(() => () => onRestylePreview?.(null), [onRestylePreview]);

	const canvasShortSide = shortSide(documentSize);
	const canResequence =
		document !== null && countSequenceBadges(document.layers) >= 2;
	const badge: BadgeControlsState | undefined =
		!isLine(layer) && layer.shape === "badge"
			? {
					value: shapeBadgeText(layer),
					editingSelected: true,
					nextValue: shapeBadgeText(layer),
					onChangeValue: (text) => {
						const trimmed = normalizeBadgeText(text);
						if (trimmed.length > 0) {
							setShapeStyle(layer.id, { badgeText: trimmed });
						}
					},
					onReset: () => {
						setShapeStyle(layer.id, {
							badgeText: defaultBadgeText(shapeBadgeSequence(layer)),
						});
					},
					onResequence: canResequence ? resequenceBadges : undefined,
				}
			: undefined;

	return {
		settings,
		change,
		preview,
		endPreview,
		shortSide: canvasShortSide,
		maxCornerRadius: maxCornerRadiusFor(
			!isLine(layer) ? layer : null,
			canvasShortSide,
		),
		badge,
	};
}

// While the tool is open, a new kind lets go of the shape just drawn and waits
// for the next drag. Color, fill, corner radius, and size still restyle it.
export function useShapeTool({
	document,
	documentSize,
}: Pick<ToolEnv, "document" | "documentSize">) {
	const selectedShape = useStore(selectSelectedShape);
	const { setShapeStyle, addShape, selectLayer, resequenceBadges } = useStore(
		(state) => state.actions,
	);
	const [shapeSettings, setShapeSettings] = useShapeSettings();

	const settings = useMemo(
		() =>
			selectedShape
				? withSelectedShape(shapeSettings, selectedShape, documentSize)
				: shapeSettings,
		[shapeSettings, selectedShape, documentSize],
	);

	// Drawn but not saved until a slider's drag ends, so a drag is one undo step.
	const [unsaved, setUnsaved] = useState<{
		shapeId: string;
		patch: ShapeEdit;
	} | null>(null);
	const restyling = useMemo(
		() =>
			unsaved &&
			restyledShapeDocument(document, unsaved.shapeId, unsaved.patch),
		[document, unsaved],
	);
	const preview = (next: ShapeSettings) => {
		if (!selectedShape) return;
		const patch = shapePatch(
			settings,
			next,
			documentSize,
			selectedShape.transform.scaleX,
			selectedShape,
		);
		setUnsaved({ shapeId: selectedShape.id, patch });
	};
	const endPreview = useCallback(() => setUnsaved(null), []);

	// Optional manual override for the next placed step badge (e.g. after Reset
	// or custom entry); null scans existing badges in the document (max + 1).
	const [nextBadgeOverride, setNextBadgeOverride] = useState<string | null>(
		null,
	);
	const autoNextBadge = useMemo(
		() => nextBadgeText(document.layers, settings.badgeSequence),
		[document.layers, settings.badgeSequence],
	);
	const nextBadgeValue = nextBadgeOverride ?? autoNextBadge;

	const change = (next: ShapeSettings) => {
		if (next.badgeSequence !== settings.badgeSequence) {
			setNextBadgeOverride(null);
		}
		if (selectedShape && next.shape !== settings.shape) {
			if (next.shape === "badge") setNextBadgeOverride(null);
			setShapeSettings(next);
			selectLayer(null);
			return;
		}
		if (next.shape !== settings.shape && next.shape === "badge") {
			setNextBadgeOverride(null);
		}
		setShapeSettings(next);
		if (!selectedShape) return;
		const edit = shapePatch(
			settings,
			next,
			documentSize,
			selectedShape.transform.scaleX,
			selectedShape,
		);
		setShapeStyle(selectedShape.id, edit);
	};

	const stepSize = (step: 1 | -1) => {
		const next = stepShapeSize(settings, step);
		if (next !== settings) change(next);
	};

	// Kept stable across one rough drag so live preview and committed layer match,
	// then rotated on finish so consecutive rough shapes vary organically.
	const [nextRoughSeed, setNextRoughSeed] = useState(createRoughSeed);

	const canvasInput = useMemo(
		(): CanvasInput => ({
			type: "tool",
			tool: {
				type: "drawShape",
				shape: settings.shape,
				style: shapeStyleFor(
					settings,
					documentSize,
					nextRoughSeed,
					settings.shape === "badge" ? nextBadgeValue : undefined,
				),
			},
		}),
		[settings, documentSize, nextRoughSeed, nextBadgeValue],
	);

	const finishStroke = (stroke: ToolStroke) => {
		if (stroke.type === "drawShape") {
			addShape(stroke.shape, stroke.placement, stroke.style);
			if (stroke.style.strokeStyle === "rough") {
				setNextRoughSeed(createRoughSeed());
			}
			if (stroke.shape === "badge" && nextBadgeOverride !== null) {
				setNextBadgeOverride(
					incrementBadgeText(nextBadgeOverride, settings.badgeSequence),
				);
			}
		}
	};

	const editingSelectedBadge =
		selectedShape !== undefined &&
		!isLine(selectedShape) &&
		selectedShape.shape === "badge";
	const canResequence = countSequenceBadges(document.layers) >= 2;

	const badge: BadgeControlsState | undefined =
		settings.shape === "badge"
			? {
					value: editingSelectedBadge
						? shapeBadgeText(selectedShape)
						: nextBadgeValue,
					editingSelected: editingSelectedBadge,
					nextValue: nextBadgeValue,
					onChangeValue: (text) => {
						const trimmed = normalizeBadgeText(text);
						if (trimmed.length === 0) return;
						if (editingSelectedBadge && selectedShape) {
							setShapeStyle(selectedShape.id, { badgeText: trimmed });
						} else {
							setNextBadgeOverride(trimmed);
						}
					},
					onReset: () => {
						const startVal = defaultBadgeText(settings.badgeSequence);
						setNextBadgeOverride(startVal);
						if (editingSelectedBadge && selectedShape) {
							selectLayer(null);
						}
					},
					onResequence: canResequence ? resequenceBadges : undefined,
				}
			: undefined;

	const canvasShortSide = shortSide(documentSize);

	return {
		settings,
		change,
		restyling,
		preview,
		endPreview,
		shortSide: canvasShortSide,
		maxCornerRadius: maxCornerRadiusFor(
			selectedShape && !isLine(selectedShape) ? selectedShape : null,
			canvasShortSide,
		),
		badge,
		stepSize,
		canvasInput,
		finishStroke,
	};
}
