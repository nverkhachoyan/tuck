import { useLayoutEffect, useMemo } from "react";
import {
	makeMutable,
	type SharedValue,
	useSharedValue,
} from "react-native-reanimated";
import { scheduleOnUI } from "react-native-worklets";
import { type Transform, transformsEqual } from "../../document/geometry";
import {
	type Extent,
	type MaskStroke,
	strokesHitBy,
} from "../../layers/strokes";
import { showQueuedWrites } from "../live/useResting";
import type { Shared } from "../selection/hitTest";
import { DIMMED_OPACITY, type HoveredStroke } from "./strokeTypes";

// One opacity for each place in a drawing, whichever stroke is there. A value derived
// from the list of faded places would mount a frame behind a stroke that an undo
// brings back.
export type StrokeOpacities = readonly SharedValue<number>[];

export type StrokeTarget = {
	id: string;
	transform: Transform;
	strokes: Shared<MaskStroke[]>;
	boxes: Shared<(Extent | null)[]>;
	opacities: StrokeOpacities;
};

type Swipe = {
	id: number;
	points: number[];
	reach: number;
	// Places in the drawings on screen, by drawing id.
	strokes: Record<string, number[]>;
	shapes: string[];
	// The drawings the pixel eraser has come near.
	drawings: string[];
};

// What the erasers have faded in the version of the document that's on screen, which
// is some frames behind the app's. A swipe keeps what it crossed faded until the
// canvas draws the document it landed in.
export type EraseFades = {
	shownTargets: SharedValue<readonly StrokeTarget[]>;
	shownLandedId: SharedValue<number>;
	// Those the canvas doesn't show the result of yet, the running one last.
	swipes: SharedValue<readonly Swipe[]>;
	hoveredStroke: SharedValue<HoveredStroke | null>;
	fadedStrokes: SharedValue<StrokeOpacities>;
	crossedShapes: SharedValue<readonly string[]>;
};

const NO_TARGETS: readonly StrokeTarget[] = [];
const NO_SWIPES: readonly Swipe[] = [];
const NO_OPACITIES: StrokeOpacities = [];
const NO_IDS: readonly string[] = [];

export function useEraseFades(): EraseFades {
	const shownTargets = useSharedValue(NO_TARGETS);
	const shownLandedId = useSharedValue(0);
	const swipes = useSharedValue(NO_SWIPES);
	const hoveredStroke = useSharedValue<HoveredStroke | null>(null);
	const fadedStrokes = useSharedValue(NO_OPACITIES);
	const crossedShapes = useSharedValue(NO_IDS);
	return useMemo(
		() => ({
			shownTargets,
			shownLandedId,
			swipes,
			hoveredStroke,
			fadedStrokes,
			crossedShapes,
		}),
		[
			shownTargets,
			shownLandedId,
			swipes,
			hoveredStroke,
			fadedStrokes,
			crossedShapes,
		],
	);
}

export function opacitiesFor(
	kept: Map<string, StrokeOpacities>,
	id: string,
	count: number,
): StrokeOpacities {
	const held = kept.get(id) ?? NO_OPACITIES;
	if (held.length >= count) return held;
	const grown = [
		...held,
		...Array.from({ length: count - held.length }, () => makeMutable(1)),
	];
	kept.set(id, grown);
	return grown;
}

function refade(fades: EraseFades) {
	"worklet";
	const hovered = fades.hoveredStroke.value;
	const faded: SharedValue<number>[] = [];
	for (const { id, opacities } of fades.shownTargets.value) {
		for (const swipe of fades.swipes.value) {
			for (const index of swipe.strokes[id] ?? []) faded.push(opacities[index]);
		}
		if (hovered?.id === id) faded.push(opacities[hovered.index]);
	}
	for (const opacity of fades.fadedStrokes.value) opacity.value = 1;
	for (const opacity of faded) opacity.value = DIMMED_OPACITY;
	fades.fadedStrokes.value = faded;
	fades.crossedShapes.value = fades.swipes.value.flatMap(
		(swipe) => swipe.shapes,
	);
}

/** Call it as a new version of the document reaches the screen. */
export function showFades(
	fades: EraseFades,
	targets: readonly StrokeTarget[],
	landedId: number,
	hovered: HoveredStroke | null,
) {
	"worklet";
	const before = fades.shownTargets.value;
	fades.swipes.value = fades.swipes.value
		.filter((swipe) => swipe.id > landedId)
		.map((swipe) => {
			const strokes: Swipe["strokes"] = {};
			for (const target of targets) {
				const old = before.find((each) => each.id === target.id);
				strokes[target.id] =
					old &&
					old.strokes.value === target.strokes.value &&
					transformsEqual(old.transform, target.transform)
						? (swipe.strokes[target.id] ?? [])
						: strokesHitBy(
								target.strokes.value,
								target.transform,
								swipe.points,
								swipe.reach,
								target.boxes.value,
							);
			}
			return { ...swipe, strokes };
		});
	fades.shownTargets.value = targets;
	fades.shownLandedId.value = landedId;
	fades.hoveredStroke.value = hovered;
	refade(fades);
}

export function hoverStroke(fades: EraseFades, hovered: HoveredStroke | null) {
	"worklet";
	const before = fades.hoveredStroke.value;
	if (hovered?.id === before?.id && hovered?.index === before?.index) return;
	fades.hoveredStroke.value = hovered;
	refade(fades);
}

export function dropSwipe(fades: EraseFades, id: number) {
	"worklet";
	const kept = fades.swipes.value.filter((swipe) => swipe.id !== id);
	if (kept.length === fades.swipes.value.length) return;
	fades.swipes.value = kept;
	refade(fades);
}

/**
 * Fades what `segment` crosses in the drawings on screen. `points` is the whole
 * swipe so far. `hitShapes` and `nearDrawings` give the shapes the segment crosses and
 * the drawings it comes near, besides those they're given. Returns whether a stroke
 * started to fade.
 */
export function crossSegment(
	fades: EraseFades,
	id: number,
	segment: number[],
	points: number[],
	reach: number,
	hitShapes: (crossed: readonly string[]) => string[],
	nearDrawings: (near: readonly string[]) => string[],
): boolean {
	"worklet";
	const others = fades.swipes.value.filter((swipe) => swipe.id !== id);
	const running = fades.swipes.value.find((swipe) => swipe.id === id);
	const strokes = { ...running?.strokes };
	const fresh: SharedValue<number>[] = [];
	for (const target of fades.shownTargets.value) {
		const before = strokes[target.id] ?? [];
		const hit = strokesHitBy(
			target.strokes.value,
			target.transform,
			running ? segment : points,
			reach,
			target.boxes.value,
		).filter((index) => !before.includes(index));
		if (hit.length === 0) continue;
		strokes[target.id] = [...before, ...hit];
		for (const index of hit) {
			if (!others.some((swipe) => swipe.strokes[target.id]?.includes(index))) {
				fresh.push(target.opacities[index]);
			}
		}
	}
	const crossed = running?.shapes ?? NO_IDS;
	const shapes = hitShapes(crossed);
	const near = running?.drawings ?? NO_IDS;
	fades.swipes.value = [
		...others,
		{
			id,
			points,
			reach,
			strokes,
			shapes: [...crossed, ...shapes],
			drawings: [...near, ...nearDrawings(near)],
		},
	];
	if (fresh.length > 0) {
		for (const opacity of fresh) opacity.value = DIMMED_OPACITY;
		fades.fadedStrokes.value = [...fades.fadedStrokes.value, ...fresh];
	}
	if (shapes.length > 0) {
		fades.crossedShapes.value = [...fades.crossedShapes.value, ...shapes];
	}
	return fresh.length > 0;
}

function clearFades(fades: EraseFades) {
	"worklet";
	fades.swipes.value = NO_SWIPES;
	showFades(fades, NO_TARGETS, fades.shownLandedId.value, null);
}

// Goes inside `<Canvas>` for the reason `SyncSelection` does: `show` is queued behind
// Skia's drawing of the tree it's for. Key it by the eraser's mode.
export function SyncErase({
	fades,
	show,
}: {
	fades: EraseFades;
	show: () => void;
}) {
	useLayoutEffect(() => {
		scheduleOnUI(show);
		showQueuedWrites();
	}, [show]);
	useLayoutEffect(
		() => () => {
			scheduleOnUI(clearFades, fades);
			showQueuedWrites();
		},
		[fades],
	);
	return null;
}
