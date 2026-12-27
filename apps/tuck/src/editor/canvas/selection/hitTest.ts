import {
	type Box,
	boundingBox,
	hitTestBox,
	type Point,
	type Rect,
	type Transform,
	toDocumentSpace,
	toLayerSpace,
} from "../../document/geometry";
import {
	type BoxShapeKind,
	type CalloutTail,
	clampedCornerRadius,
	isPolygonShape,
} from "../../layers/shape/shape";
import {
	pointInBoxShape,
	pointInPolygon,
	shapeContourPoints,
} from "../../layers/shape/shapeHitTest";
import {
	erasedAt,
	hitTestDrawing,
	type MaskStroke,
	segmentDistanceSquared,
} from "../../layers/strokes";
import type { ControlMode, ResizeMode } from "./handleGeometry";
import type { LiveElbow } from "./liveElbow";
import type { LiveCover } from "./liveTransform";
import type { LiveEffectFloor } from "./transformGestureMath";

export const HIT_PADDING_PX = 14;

// Wraps immutable arrays in a Reanimated mutable (`shareOnce`) so the UI thread
// reads them by reference instead of copying every stroke on each document change.
export type Shared<T> = { readonly value: T };

export type ShapeFillHit = {
	shape: BoxShapeKind;
	halfWidth: number;
	halfHeight: number;
	cornerRadius: number;
	sides?: number;
	points?: number;
	innerRatio?: number;
	tail?: CalloutTail;
};

export type LayerTarget = {
	id: string;
	transform: Transform;
	box: Box;
	// Full visual bounds when content extends past `box` (e.g. callout tail).
	visualBox?: Box;
	// Null when the layer is locked and cannot be selected.
	hitBox: Box | null;
	hitPadding: number;
	// Non-null for stroke layers (drawing, brushed redaction, hollow shape) hit by ink.
	strokes: Shared<MaskStroke[]> | null;
	// Non-null for filled/tinted shapes hit anywhere inside their exact silhouette.
	fillShape?: ShapeFillHit | null;
	clipped: boolean;
	resizeMode: ResizeMode;
	controlMode?: ControlMode;
	control?: Point;
	endpointHalfLength?: number;
	elbow?: LiveElbow;
	// Redactions only move when dragged from on themselves, never from empty space.
	anchored: boolean;
	// What `LiveLayerState` has, for a drag of this layer alone.
	covers?: Shared<readonly LiveCover[]> | null;
	effectFloor?: LiveEffectFloor | null;
};

type HitShape = Pick<
	LayerTarget,
	"transform" | "hitBox" | "hitPadding" | "strokes" | "fillShape"
>;

// A layer of strokes is hit only near its ink, so a tap inside a drawn circle
// reaches what's under it. Filled shapes test their exact interior silhouette.
export function hitsShape(target: HitShape, point: Point): boolean {
	"worklet";
	if (!target.hitBox || !hitTestBox(target.transform, target.hitBox, point)) {
		return false;
	}
	if (target.fillShape) {
		return pointInBoxShape(
			target.fillShape.shape,
			target.fillShape.halfWidth,
			target.fillShape.halfHeight,
			target.fillShape.cornerRadius,
			toLayerSpace(target.transform, point),
			target.hitPadding,
			target.fillShape,
		);
	}
	return (
		!target.strokes ||
		hitTestDrawing(
			{ strokes: target.strokes.value },
			toLayerSpace(target.transform, point),
			target.hitPadding,
		)
	);
}

export function findLayerAt(
	targets: readonly LayerTarget[],
	point: Point,
): LayerTarget | null {
	"worklet";
	for (let i = targets.length - 1; i >= 0; i--) {
		if (hitsShape(targets[i], point)) return targets[i];
	}
	return null;
}

export function findLayerAbove(
	targets: readonly LayerTarget[],
	ids: readonly string[],
	point: Point,
): LayerTarget | null {
	"worklet";
	for (let i = targets.length - 1; i >= 0; i--) {
		if (ids.includes(targets[i].id)) {
			return findLayerAt(targets.slice(i + 1), point);
		}
	}
	return findLayerAt(targets, point);
}

export function insidePaddedBox(
	transform: Transform,
	box: Box,
	point: Point,
	scale: number,
): boolean {
	"worklet";
	if (scale === 0) return false;
	const pad = HIT_PADDING_PX / scale;
	return hitTestBox(
		transform,
		{
			halfWidth: box.halfWidth + pad / (Math.abs(transform.scaleX) || 1),
			halfHeight: box.halfHeight + pad / (Math.abs(transform.scaleY) || 1),
		},
		point,
	);
}

export function hitsLayer(
	targets: readonly LayerTarget[],
	id: string,
	point: Point,
): boolean {
	"worklet";
	const target = targets.find((candidate) => candidate.id === id);
	return target !== undefined && findLayerAt([target], point) !== null;
}

export function hitsAnyLayer(
	targets: readonly LayerTarget[],
	ids: readonly string[],
	point: Point,
): boolean {
	"worklet";
	for (const id of ids) {
		if (hitsLayer(targets, id, point)) return true;
	}
	return false;
}

// Marquee hit-testing runs on the UI thread, so worklet helpers stay declared
// above their callers.
function cross(origin: Point, a: Point, b: Point): number {
	"worklet";
	return (
		(a.x - origin.x) * (b.y - origin.y) - (a.y - origin.y) * (b.x - origin.x)
	);
}

function segmentsCross(a0: Point, a1: Point, b0: Point, b1: Point): boolean {
	"worklet";
	const d1 = cross(b0, b1, a0);
	const d2 = cross(b0, b1, a1);
	if (!((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0))) return false;
	const d3 = cross(a0, a1, b0);
	const d4 = cross(a0, a1, b1);
	return (d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0);
}

function pointInRect(point: Point, rect: Rect): boolean {
	"worklet";
	return (
		point.x >= rect.x &&
		point.x <= rect.x + rect.width &&
		point.y >= rect.y &&
		point.y <= rect.y + rect.height
	);
}

// Whether a layer-space point lies inside or within sqrt(reachSquared) of the
// convex quad (c0, c1, c2, c3) formed by mapping `rect` through `transform`.
function pointNearQuad(
	point: Point,
	transform: Transform,
	rect: Rect,
	c0: Point,
	c1: Point,
	c2: Point,
	c3: Point,
	reachSquared: number,
): boolean {
	"worklet";
	if (pointInRect(toDocumentSpace(transform, point), rect)) return true;
	return (
		segmentDistanceSquared(c0, c1, point) <= reachSquared ||
		segmentDistanceSquared(c1, c2, point) <= reachSquared ||
		segmentDistanceSquared(c2, c3, point) <= reachSquared ||
		segmentDistanceSquared(c3, c0, point) <= reachSquared
	);
}

// Whether a layer-space segment comes within sqrt(reachSquared) of the quad. Exact:
// they meet, or the least distance is at a segment endpoint or a quad corner.
function segmentNearQuad(
	p0: Point,
	p1: Point,
	transform: Transform,
	rect: Rect,
	c0: Point,
	c1: Point,
	c2: Point,
	c3: Point,
	reachSquared: number,
): boolean {
	"worklet";
	if (
		pointNearQuad(p0, transform, rect, c0, c1, c2, c3, reachSquared) ||
		pointNearQuad(p1, transform, rect, c0, c1, c2, c3, reachSquared)
	) {
		return true;
	}
	if (
		segmentsCross(p0, p1, c0, c1) ||
		segmentsCross(p0, p1, c1, c2) ||
		segmentsCross(p0, p1, c2, c3) ||
		segmentsCross(p0, p1, c3, c0)
	) {
		return true;
	}
	return (
		segmentDistanceSquared(p0, p1, c0) <= reachSquared ||
		segmentDistanceSquared(p0, p1, c1) <= reachSquared ||
		segmentDistanceSquared(p0, p1, c2) <= reachSquared ||
		segmentDistanceSquared(p0, p1, c3) <= reachSquared
	);
}

function strokesMeetRect(
	strokes: MaskStroke[],
	transform: Transform,
	rect: Rect,
	c0: Point,
	c1: Point,
	c2: Point,
	c3: Point,
	qMinX: number,
	qMaxX: number,
	qMinY: number,
	qMaxY: number,
): boolean {
	"worklet";
	for (let index = 0; index < strokes.length; index++) {
		const stroke = strokes[index];
		if (stroke.type !== "pen") continue;
		const { points, width } = stroke;
		if (points.length < 2) continue;
		const reach = width / 2;
		const reachSquared = reach * reach;
		const bxMin = qMinX - reach;
		const bxMax = qMaxX + reach;
		const byMin = qMinY - reach;
		const byMax = qMaxY + reach;
		let hasEraser = false;
		for (let i = index + 1; i < strokes.length && !hasEraser; i++) {
			hasEraser = strokes[i].type === "eraser";
		}
		const gap = width / 4;
		const last = Math.max(0, points.length - 4);
		for (let i = 0; i <= last; i += 2) {
			const end = Math.min(i + 2, points.length - 2);
			const x0 = points[i];
			const y0 = points[i + 1];
			const x1 = points[end];
			const y1 = points[end + 1];
			if (
				Math.max(x0, x1) < bxMin ||
				Math.min(x0, x1) > bxMax ||
				Math.max(y0, y1) < byMin ||
				Math.min(y0, y1) > byMax
			) {
				continue;
			}
			const p0 = { x: x0, y: y0 };
			const p1 = { x: x1, y: y1 };
			if (
				!segmentNearQuad(p0, p1, transform, rect, c0, c1, c2, c3, reachSquared)
			) {
				continue;
			}
			if (!hasEraser) return true;
			const dx = x1 - x0;
			const dy = y1 - y0;
			const length = Math.hypot(dx, dy);
			if (length === 0) {
				if (!erasedAt(strokes, index + 1, p0)) return true;
				continue;
			}
			// Clip the segment to the quad's padded extent before sampling, so a
			// long stroke only checks the part near the box.
			let t0 = 0;
			let t1 = 1;
			if (dx !== 0) {
				const a = (bxMin - x0) / dx;
				const b = (bxMax - x0) / dx;
				t0 = Math.max(t0, Math.min(a, b));
				t1 = Math.min(t1, Math.max(a, b));
			}
			if (dy !== 0) {
				const a = (byMin - y0) / dy;
				const b = (byMax - y0) / dy;
				t0 = Math.max(t0, Math.min(a, b));
				t1 = Math.min(t1, Math.max(a, b));
			}
			if (t0 > t1) continue;
			const steps = Math.max(1, Math.ceil(((t1 - t0) * length) / gap));
			for (let step = 0; step <= steps; step++) {
				const t = t0 + ((t1 - t0) * step) / steps;
				const sample = { x: x0 + dx * t, y: y0 + dy * t };
				if (
					pointNearQuad(
						sample,
						transform,
						rect,
						c0,
						c1,
						c2,
						c3,
						reachSquared,
					) &&
					!erasedAt(strokes, index + 1, sample)
				) {
					return true;
				}
			}
		}
	}
	return false;
}

// Exact intersection/enclosure test between a filled polygon (convex or concave)
// and a marquee quad `(c0, c1, c2, c3)` mapped from `rect`.
function polygonFillRelation(
	fill: ShapeFillHit,
	transform: Transform,
	rect: Rect,
	c0: Point,
	c1: Point,
	c2: Point,
	c3: Point,
): "enclosed" | "intersects" | "outside" {
	"worklet";
	const r = clampedCornerRadius(
		fill.halfWidth,
		fill.halfHeight,
		fill.cornerRadius,
	);
	const contour = shapeContourPoints(
		fill.shape,
		fill.halfWidth,
		fill.halfHeight,
		r,
		fill,
		4,
	);
	const count = Math.floor(contour.length / 2);
	if (count < 3) return "outside";
	const in0 = pointInPolygon(contour, c0);
	const in1 = pointInPolygon(contour, c1);
	const in2 = pointInPolygon(contour, c2);
	const in3 = pointInPolygon(contour, c3);
	let crossesOrInside = false;
	for (let i = 0; i < count; i++) {
		const next = (i + 1) % count;
		const p0 = { x: contour[i * 2], y: contour[i * 2 + 1] };
		if (pointInRect(toDocumentSpace(transform, p0), rect)) {
			crossesOrInside = true;
			break;
		}
		const p1 = { x: contour[next * 2], y: contour[next * 2 + 1] };
		if (
			segmentsCross(p0, p1, c0, c1) ||
			segmentsCross(p0, p1, c1, c2) ||
			segmentsCross(p0, p1, c2, c3) ||
			segmentsCross(p0, p1, c3, c0)
		) {
			crossesOrInside = true;
			break;
		}
	}
	if (in0 && in1 && in2 && in3 && !crossesOrInside) {
		return "enclosed";
	}
	if (in0 || in1 || in2 || in3 || crossesOrInside) {
		return "intersects";
	}
	return "outside";
}

// Stroke layers match non-erased ink; non-stroke layers match rotated bounds
// unless those bounds enclose all of `rect` (skipping an unlocked full photo).
// No `hitPadding`: a drawn box shows what it touches, unlike a fingertip.
export function layersInRect(
	targets: readonly LayerTarget[],
	rect: Rect,
): string[] {
	"worklet";
	const caught: string[] = [];
	const right = rect.x + rect.width;
	const bottom = rect.y + rect.height;
	for (const target of targets) {
		if (!target.hitBox) continue;
		const { transform } = target;
		const checkBox = target.visualBox ?? target.box;
		const extent = boundingBox(transform, checkBox);
		if (
			transform.x + extent.halfWidth < rect.x ||
			transform.x - extent.halfWidth > right ||
			transform.y + extent.halfHeight < rect.y ||
			transform.y - extent.halfHeight > bottom
		) {
			continue;
		}
		const c0 = toLayerSpace(transform, { x: rect.x, y: rect.y });
		const c1 = toLayerSpace(transform, { x: right, y: rect.y });
		const c2 = toLayerSpace(transform, { x: right, y: bottom });
		const c3 = toLayerSpace(transform, { x: rect.x, y: bottom });
		const minX = Math.min(c0.x, c1.x, c2.x, c3.x);
		const maxX = Math.max(c0.x, c1.x, c2.x, c3.x);
		const minY = Math.min(c0.y, c1.y, c2.y, c3.y);
		const maxY = Math.max(c0.y, c1.y, c2.y, c3.y);
		if (
			maxX < -checkBox.halfWidth ||
			minX > checkBox.halfWidth ||
			maxY < -checkBox.halfHeight ||
			minY > checkBox.halfHeight
		) {
			continue;
		}
		if (!target.strokes) {
			const fill = target.fillShape;
			if (fill) {
				if (isPolygonShape(fill.shape) || fill.shape === "callout") {
					if (
						polygonFillRelation(fill, transform, rect, c0, c1, c2, c3) ===
						"intersects"
					) {
						caught.push(target.id);
					}
					continue;
				}
				const inFill = (point: Point) => {
					"worklet";
					return pointInBoxShape(
						fill.shape,
						fill.halfWidth,
						fill.halfHeight,
						fill.cornerRadius,
						point,
						0,
						fill,
					);
				};
				// Skip if the marquee is strictly enclosed inside the filled shape.
				if (inFill(c0) && inFill(c1) && inFill(c2) && inFill(c3)) {
					continue;
				}
				// Closest point of the layer-space marquee extent to the shape's origin
				// rejects marquees sitting solely in the empty corner outside an ellipse or rounded corner.
				const closest = {
					x: Math.min(Math.max(0, minX), maxX),
					y: Math.min(Math.max(0, minY), maxY),
				};
				if (
					inFill(closest) ||
					inFill(c0) ||
					inFill(c1) ||
					inFill(c2) ||
					inFill(c3)
				) {
					caught.push(target.id);
				}
				continue;
			}
			if (
				minX >= -checkBox.halfWidth &&
				maxX <= checkBox.halfWidth &&
				minY >= -checkBox.halfHeight &&
				maxY <= checkBox.halfHeight
			) {
				continue;
			}
			caught.push(target.id);
			continue;
		}
		if (
			strokesMeetRect(
				target.strokes.value,
				transform,
				rect,
				c0,
				c1,
				c2,
				c3,
				minX,
				maxX,
				minY,
				maxY,
			)
		) {
			caught.push(target.id);
		}
	}
	return caught;
}

// Prefers the smallest region containing `point`, then the nearest within `padding`.
export function regionAt<
	Region extends { transform: Transform; width: number; height: number },
>(regions: readonly Region[], point: Point, padding: number): Region | null {
	let inside: Region | null = null;
	let near: Region | null = null;
	let nearest = Infinity;
	for (const region of regions) {
		const local = toLayerSpace(region.transform, point);
		const dx = Math.max(0, Math.abs(local.x) - region.width / 2);
		const dy = Math.max(0, Math.abs(local.y) - region.height / 2);
		if (dx === 0 && dy === 0) {
			if (
				!inside ||
				region.width * region.height < inside.width * inside.height
			)
				inside = region;
		} else if (dx <= padding && dy <= padding) {
			const distance = Math.hypot(dx, dy);
			if (distance < nearest) {
				nearest = distance;
				near = region;
			}
		}
	}
	return inside ?? near;
}
