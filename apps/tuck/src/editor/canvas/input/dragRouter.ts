import type { Box, Point, Transform } from "../../document/geometry";
import {
	type ControlMode,
	type HandleHitMetrics,
	handleUnderMetrics,
	type ResizeMode,
} from "../selection/handleGeometry";
import {
	findLayerAt,
	insidePaddedBox,
	type LayerTarget,
} from "../selection/hitTest";
import {
	type DocumentViewport,
	viewPointToDocument,
} from "../viewport/viewport";
import type { CanvasInput, InputRules } from "./canvasInput";

export type DragOwner =
	| "pan"
	| "transform"
	| "marquee"
	| "stroke"
	| "brushSize"
	| "none";

export type DragPolicy =
	| { mode: "pan" }
	| { mode: "none" }
	// `altSizesBrush`: Alt+drag changes the brush's size instead of drawing.
	| { mode: "stroke"; dragsSelection: boolean; altSizesBrush: boolean }
	| {
			mode: "select";
			variant: "default" | "box" | "marquee";
			oneFingerPansOffSelection: boolean;
			// On web, Alt/Shift+drag on empty canvas draws a marquee; Alt+drag on a
			// layer duplicates it.
			modifierMarquee: boolean;
	  };

export type ActiveSelection = {
	id: string;
	groupIds: readonly string[];
	transform: Transform;
	box: Box;
	resizeMode: ResizeMode;
	controlMode?: ControlMode;
	control?: Point;
	endpointHalfLength?: number;
};

export type DragModifiers = {
	alt: boolean;
	shift: boolean;
};

type DragPolicyInput = {
	type: CanvasInput["type"];
	marquee?: true;
	box?: true;
};

export function dragPolicyFor(
	input: DragPolicyInput,
	rules: Pick<InputRules, "oneFinger" | "selection">,
	{ panning = false, isWeb = false, sizesBrush = false } = {},
): DragPolicy {
	if (panning || rules.oneFinger === "anywhere") return { mode: "pan" };
	switch (input.type) {
		case "select":
			return {
				mode: "select",
				variant: input.marquee ? "marquee" : input.box ? "box" : "default",
				oneFingerPansOffSelection: rules.oneFinger === "offSelection",
				modifierMarquee: isWeb,
			};
		case "tool":
			return {
				mode: "stroke",
				dragsSelection: rules.selection === "drags",
				altSizesBrush: isWeb && sizesBrush,
			};
		case "editText":
		case "dial":
		case "imageCrop":
			return { mode: "none" };
		case "regions":
		case "view":
			return { mode: "pan" };
	}
}

export function canOneFingerPan(policy: DragPolicy): boolean {
	return (
		policy.mode === "pan" ||
		(policy.mode === "select" && policy.oneFingerPansOffSelection)
	);
}

export function canDrawMarquee(policy: DragPolicy): boolean {
	return (
		policy.mode === "select" &&
		(policy.variant === "marquee" ||
			policy.variant === "box" ||
			policy.modifierMarquee)
	);
}

function isSelectedLayer(selection: ActiveSelection, layerId: string): boolean {
	"worklet";
	return selection.groupIds.length > 0
		? selection.groupIds.includes(layerId)
		: selection.id === layerId;
}

function onSelectionHandle(
	selection: ActiveSelection,
	point: Point,
	scale: number,
	metrics: HandleHitMetrics,
): boolean {
	"worklet";
	return (
		handleUnderMetrics(
			selection.transform,
			selection.box,
			selection.resizeMode,
			point,
			scale,
			metrics,
			{
				controlMode: selection.controlMode,
				control: selection.control,
				endpointHalfLength: selection.endpointHalfLength,
			},
		) !== null
	);
}

/**
 * Decides which single-finger drag gesture owns a touch-down at `screenPoint`.
 *
 * Returning a single owner guarantees mutual exclusivity across the canvas's
 * simultaneous drag gestures (pan, layer transform, marquee, tool stroke, and
 * brush size).
 */
export function dragOwnerAt(
	policy: DragPolicy,
	screenPoint: Point,
	viewport: DocumentViewport,
	selection: ActiveSelection | null,
	targets: readonly LayerTarget[],
	modifiers: DragModifiers,
	metrics: HandleHitMetrics,
): DragOwner {
	"worklet";
	if (policy.mode === "pan") return "pan";
	if (policy.mode === "none") return "none";

	const point = viewPointToDocument(viewport, screenPoint);

	if (policy.mode === "stroke") {
		if (policy.altSizesBrush && modifiers.alt) return "brushSize";
		if (!policy.dragsSelection || selection === null) return "stroke";
		if (onSelectionHandle(selection, point, viewport.scale, metrics)) {
			return "transform";
		}
		// With a shape/redaction tool, only the topmost hit on the selected layer
		// moves it, so a new shape can still start inside a hollow or covered one.
		const top = findLayerAt(targets, point);
		return top !== null && isSelectedLayer(selection, top.id)
			? "transform"
			: "stroke";
	}

	// Select modes ("marquee", "box", "default"), in priority order:
	if (
		selection !== null &&
		onSelectionHandle(selection, point, viewport.scale, metrics)
	) {
		return "transform";
	}

	const insideSelection =
		selection !== null &&
		insidePaddedBox(selection.transform, selection.box, point, viewport.scale);

	if (policy.variant === "marquee") {
		return insideSelection ? "transform" : "marquee";
	}

	if (insideSelection) return "transform";

	if (policy.variant === "box") {
		return findLayerAt(targets, point) === null ? "marquee" : "transform";
	}

	if (policy.modifierMarquee && modifiers.alt) {
		return findLayerAt(targets, point) === null ? "marquee" : "transform";
	}

	if (
		policy.modifierMarquee &&
		modifiers.shift &&
		findLayerAt(targets, point) === null
	) {
		return "marquee";
	}

	return policy.oneFingerPansOffSelection ? "pan" : "transform";
}
