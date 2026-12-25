import { useCallback, useMemo, useState } from "react";
import { Platform } from "react-native";
import {
	type SharedValue,
	useAnimatedReaction,
	useDerivedValue,
	useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { hapticTick } from "@/platform/haptics";
import type { EditorDocument } from "../../document/document";
import type { Point } from "../../document/geometry";
import { visibleReach } from "../../layers/drawing/drawing";
import { pointInBoxShape } from "../../layers/shape/shapeHitTest";
import {
	hitTestDrawing,
	segmentsNear,
	strokeBoxes,
	strokesHitBy,
} from "../../layers/strokes";
import { strokePath } from "../../render/strokePaths";
import type { CanvasTool } from "../input/canvasTool";
import { HIT_PADDING_PX, type LayerTarget } from "../selection/hitTest";
import { shareOnce } from "../selection/layerTargets";
import { noted, useBuilt, useFreeReplaced } from "../useFreeReplaced";
import {
	type DocumentViewport,
	viewPointToDocument,
} from "../viewport/viewport";
import {
	crossSegment,
	dropSwipe,
	hoverStroke,
	opacitiesFor,
	type StrokeOpacities,
	type StrokeTarget,
	showFades,
	useEraseFades,
} from "./eraseFades";
import { strokeReaches } from "./strokeBehaviors";
import type { HoveredStroke, LiveStroke } from "./strokeTypes";

// In view points.
export type CanvasHover = {
	x: SharedValue<number>;
	y: SharedValue<number>;
	shown: SharedValue<boolean>;
};

const tick = Platform.OS !== "web";

function strokeUnderPointer(
	pointer: {
		x: SharedValue<number> | null;
		y: SharedValue<number> | null;
		shown: SharedValue<boolean> | null;
		strokeId: SharedValue<number>;
		strokePoints: SharedValue<number[]>;
		viewport: DocumentViewport;
		reach: number;
	},
	shown: readonly StrokeTarget[],
	shownLandedId: number,
): HoveredStroke | null {
	"worklet";
	if (!pointer.x || !pointer.y || !pointer.shown?.value) return null;
	if (
		pointer.strokeId.value > shownLandedId &&
		pointer.strokePoints.value.length > 0
	) {
		return null;
	}
	const point = viewPointToDocument(pointer.viewport, {
		x: pointer.x.value,
		y: pointer.y.value,
	});
	for (let i = shown.length - 1; i >= 0; i--) {
		const target = shown[i];
		const hits = strokesHitBy(
			target.strokes.value,
			target.transform,
			[point.x, point.y],
			pointer.reach,
			target.boxes.value,
		);
		if (hits.length > 0) {
			return { id: target.id, index: hits[hits.length - 1] };
		}
	}
	return null;
}

export function useEraseTracking({
	tool,
	viewport,
	scale,
	document,
	targets,
	strokePoints,
	strokeId,
	landedStrokeId,
	hover,
}: {
	tool: CanvasTool | null;
	viewport: DocumentViewport;
	scale: number;
	document: EditorDocument;
	targets: readonly LayerTarget[];
	strokePoints: SharedValue<number[]>;
	strokeId: SharedValue<number>;
	landedStrokeId: number;
	hover: CanvasHover | null;
}) {
	const erasing = tool?.type === "erase" && tool.mode === "eraser";
	const fades = useEraseFades();
	const [keptOpacities] = useState(() => new Map<string, StrokeOpacities>());
	const nearDrawings = useSharedValue<Record<string, boolean>>({});
	const eraseTargets = useMemo(
		() =>
			tool?.type === "erase" && tool.mode === "eraser"
				? targets.flatMap((target) => {
						const layer = document.layers.find((each) => each.id === target.id);
						if (layer?.type !== "drawing" || !strokeReaches(tool, layer)) {
							return [];
						}
						let reach = 0;
						for (const stroke of layer.strokes) {
							if (stroke.type === "pen") {
								reach = Math.max(reach, visibleReach(stroke));
							}
						}
						return [
							{
								id: target.id,
								transform: target.transform,
								box: target.box,
								reach,
							},
						];
					})
				: [],
		[tool, targets, document],
	);
	// A locked layer's target has neither strokes nor fillShape, so the Eraser can't cross it.
	const crossable = useMemo(() => {
		if (tool?.type !== "erase" || tool.scope !== null) return [];
		const list: Array<{
			id: string;
			transform: LayerTarget["transform"];
			strokes: LayerTarget["strokes"];
			fillShape: NonNullable<LayerTarget["fillShape"]> | null;
		}> = [];
		for (const target of targets) {
			const layer = document.layers.find((each) => each.id === target.id);
			if (layer?.type !== "shape") continue;
			if (target.fillShape) {
				list.push({
					id: target.id,
					transform: target.transform,
					strokes: null,
					fillShape: target.fillShape,
				});
			} else if (target.strokes) {
				list.push({
					id: target.id,
					transform: target.transform,
					strokes: target.strokes,
					fillShape: null,
				});
			}
		}
		return list;
	}, [tool, targets, document]);
	const strokeTargets = useMemo<readonly StrokeTarget[]>(
		() =>
			tool?.type === "erase" && tool.mode === "stroke"
				? targets.flatMap((target) => {
						const layer = document.layers.find((each) => each.id === target.id);
						return layer?.type === "drawing" &&
							strokeReaches(tool, layer) &&
							target.strokes
							? [
									{
										id: target.id,
										transform: target.transform,
										strokes: target.strokes,
										boxes: shareOnce(strokeBoxes(layer.strokes)),
										opacities: opacitiesFor(
											keptOpacities,
											layer.id,
											layer.strokes.length,
										),
									},
								]
							: [];
					})
				: [],
		[tool, targets, document, keptOpacities],
	);
	// In document units.
	const touchReach = scale > 0 ? HIT_PADDING_PX / scale : 0;
	const eraserWidth =
		tool?.type === "erase"
			? tool.mode === "stroke"
				? touchReach * 2
				: tool.width
			: 0;
	// Runs the tests `erasesShape` and `eraseWholeStrokes` do, so what dims as it's
	// crossed is what the document erases.
	const onSegment = useMemo(() => {
		if (tool?.type !== "erase") return null;
		return (points: number[]) => {
			"worklet";
			if (points.length === 0) {
				nearDrawings.value = {};
				dropSwipe(fades, strokeId.value);
				return;
			}
			// A drawing joins the live eraser a width ahead of it, so it
			// clears from the first frame the line reaches ink.
			let near: Record<string, boolean> | null = null;
			for (const target of eraseTargets) {
				if (nearDrawings.value[target.id] || near?.[target.id]) continue;
				const ahead =
					(eraserWidth * 1.5) / target.transform.scaleX + target.reach;
				const { halfWidth, halfHeight } = target.box;
				const inside = (point: Point) => {
					"worklet";
					return (
						Math.abs(point.x) <= halfWidth + ahead &&
						Math.abs(point.y) <= halfHeight + ahead
					);
				};
				if (segmentsNear(points, target.transform, ahead, inside)) {
					near = { ...(near ?? {}), [target.id]: true };
				}
			}
			if (near) nearDrawings.value = { ...nearDrawings.value, ...near };
			const hitShapes = (crossed: readonly string[]) => {
				"worklet";
				const hits: string[] = [];
				for (const target of crossable) {
					if (crossed.includes(target.id)) continue;
					const reach = eraserWidth / 2 / target.transform.scaleX;
					const fill = target.fillShape;
					const outline = target.strokes
						? { strokes: target.strokes.value }
						: null;
					const near = fill
						? (point: Point) => {
								"worklet";
								return pointInBoxShape(
									fill.shape,
									fill.halfWidth,
									fill.halfHeight,
									fill.cornerRadius,
									point,
									reach,
									fill,
								);
							}
						: (point: Point) => {
								"worklet";
								return outline ? hitTestDrawing(outline, point, reach) : false;
							};
					if (segmentsNear(points, target.transform, reach, near)) {
						hits.push(target.id);
					}
				}
				return hits;
			};
			const fresh = crossSegment(
				fades,
				strokeId.value,
				points,
				strokePoints.value,
				touchReach,
				hitShapes,
			);
			if (tick && fresh) scheduleOnRN(hapticTick);
		};
	}, [
		tool?.type,
		crossable,
		eraserWidth,
		touchReach,
		eraseTargets,
		nearDrawings,
		fades,
		strokeId,
		strokePoints,
	]);
	const hoverX = hover?.x ?? null;
	const hoverY = hover?.y ?? null;
	const hoverShown = hover?.shown ?? null;
	// A plain object, since Reanimated finds a mapper's inputs in one and not in what
	// another worklet closes over.
	const pointer = useMemo(
		() => ({
			x: hoverX,
			y: hoverY,
			shown: hoverShown,
			strokeId,
			strokePoints,
			viewport,
			reach: touchReach,
		}),
		[hoverX, hoverY, hoverShown, strokeId, strokePoints, viewport, touchReach],
	);
	const { shownTargets, shownLandedId } = fades;
	useAnimatedReaction(
		() => strokeUnderPointer(pointer, shownTargets.value, shownLandedId.value),
		(now) => hoverStroke(fades, now),
		[pointer, fades, shownTargets, shownLandedId],
	);
	const showErase = useCallback(() => {
		"worklet";
		showFades(
			fades,
			strokeTargets,
			landedStrokeId,
			strokeUnderPointer(pointer, strokeTargets, landedStrokeId),
		);
	}, [fades, strokeTargets, landedStrokeId, pointer]);
	// Kept non-empty when the stroke lands so the canvas does not blink before
	// the committed document renders; `ErasedDrawing` detaches it on render.
	const built = useBuilt();
	const erasePath = useDerivedValue(
		() => noted(built, strokePath(erasing ? strokePoints.value : [])),
		[erasing],
	);
	useFreeReplaced(built, erasePath);

	const mode = tool?.type === "erase" ? tool.mode : null;
	const fields = useMemo<
		Pick<LiveStroke, "erasePath" | "nearDrawings" | "erase">
	>(
		() => ({
			erasePath: erasing ? erasePath : null,
			nearDrawings: erasing ? nearDrawings : null,
			erase: mode
				? {
						mode,
						fades,
						show: showErase,
						opacities: new Map(
							strokeTargets.map(({ id, opacities }) => [id, opacities]),
						),
					}
				: null,
		}),
		[erasing, mode, erasePath, nearDrawings, fades, showErase, strokeTargets],
	);

	return { onSegment, fields };
}
