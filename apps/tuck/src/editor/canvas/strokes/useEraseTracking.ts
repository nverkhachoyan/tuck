import { useMemo } from "react";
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
import { pointInBoxShape } from "../../layers/shape/shapeGeometry";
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
import { strokeReaches } from "./strokeBehaviors";
import type { HoveredStroke, LiveStroke } from "./strokeTypes";

// In view points.
export type CanvasHover = {
	x: SharedValue<number>;
	y: SharedValue<number>;
	shown: SharedValue<boolean>;
};

const tick = Platform.OS !== "web";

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
	const strokeErasing = tool?.type === "erase" && tool.mode === "stroke";
	const crossed = useSharedValue<string[]>([]);
	const crossedStrokes = useSharedValue<Record<string, number[]>>({});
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
	const strokeTargets = useMemo(
		() =>
			tool?.type === "erase" && tool.mode === "stroke"
				? targets.flatMap((target) => {
						const layer = document.layers.find((each) => each.id === target.id);
						return layer?.type === "drawing" &&
							strokeReaches(tool, layer) &&
							target.strokes
							? [
									{
										...target,
										strokes: target.strokes,
										boxes: shareOnce(strokeBoxes(layer.strokes)),
									},
								]
							: [];
					})
				: [],
		[tool, targets, document],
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
		if (
			crossable.length === 0 &&
			strokeTargets.length === 0 &&
			eraseTargets.length === 0
		) {
			return null;
		}
		return (points: number[]) => {
			"worklet";
			if (points.length === 0) {
				crossed.value = [];
				crossedStrokes.value = {};
				nearDrawings.value = {};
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
			let touched = false;
			const next = { ...crossedStrokes.value };
			for (const target of strokeTargets) {
				const before = next[target.id] ?? [];
				const fresh = strokesHitBy(
					target.strokes.value,
					target.transform,
					points,
					touchReach,
					target.boxes.value,
				).filter((index) => !before.includes(index));
				if (fresh.length > 0) {
					next[target.id] = [...before, ...fresh];
					touched = true;
				}
			}
			if (touched) {
				crossedStrokes.value = next;
				if (tick) scheduleOnRN(hapticTick);
			}
			const hits: string[] = [];
			for (const target of crossable) {
				if (crossed.value.includes(target.id)) continue;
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
			if (hits.length > 0) crossed.value = [...crossed.value, ...hits];
		};
	}, [
		crossable,
		crossed,
		eraserWidth,
		strokeTargets,
		crossedStrokes,
		touchReach,
		eraseTargets,
		nearDrawings,
	]);
	// Written only when the hovered stroke changes, since every stroke reads it.
	const hoverX = hover?.x ?? null;
	const hoverY = hover?.y ?? null;
	const hoverShown = hover?.shown ?? null;
	const hoveredStroke = useSharedValue<HoveredStroke | null>(null);
	useAnimatedReaction(
		(): HoveredStroke | null => {
			if (!strokeErasing || !hoverX || !hoverY || !hoverShown?.value) {
				return null;
			}
			if (strokeId.value > landedStrokeId && strokePoints.value.length > 0) {
				return null;
			}
			const point = viewPointToDocument(viewport, {
				x: hoverX.value,
				y: hoverY.value,
			});
			for (let i = strokeTargets.length - 1; i >= 0; i--) {
				const target = strokeTargets[i];
				const hits = strokesHitBy(
					target.strokes.value,
					target.transform,
					[point.x, point.y],
					touchReach,
					target.boxes.value,
				);
				if (hits.length > 0) {
					return { id: target.id, index: hits[hits.length - 1] };
				}
			}
			return null;
		},
		(now) => {
			const before = hoveredStroke.value;
			if (now?.id !== before?.id || now?.index !== before?.index) {
				hoveredStroke.value = now;
			}
		},
		[
			strokeErasing,
			hoverX,
			hoverY,
			hoverShown,
			landedStrokeId,
			viewport,
			strokeTargets,
			touchReach,
		],
	);
	// Kept non-empty when the stroke lands so the canvas does not blink before
	// the committed document renders; `ErasedDrawing` detaches it on render.
	const built = useBuilt();
	const erasePath = useDerivedValue(
		() => noted(built, strokePath(erasing ? strokePoints.value : [])),
		[erasing],
	);
	useFreeReplaced(built, erasePath);

	const fields = useMemo<
		Pick<
			LiveStroke,
			| "erasePath"
			| "nearDrawings"
			| "crossed"
			| "crossedStrokes"
			| "hoveredStroke"
		>
	>(
		() => ({
			erasePath: erasing ? erasePath : null,
			nearDrawings: erasing ? nearDrawings : null,
			crossed: tool?.type === "erase" ? crossed : null,
			crossedStrokes: strokeErasing ? crossedStrokes : null,
			hoveredStroke: strokeErasing ? hoveredStroke : null,
		}),
		[
			erasing,
			strokeErasing,
			tool?.type,
			erasePath,
			nearDrawings,
			crossed,
			crossedStrokes,
			hoveredStroke,
		],
	);

	return { onSegment, fields };
}
