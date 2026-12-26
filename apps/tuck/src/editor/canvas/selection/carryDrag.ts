import {
	type Box,
	type GroupTransformChange,
	type Point,
	type Transform,
	toDocumentSpace,
	transformAbout,
	transformsEqual,
} from "../../document/geometry";
import { lineEndpoints } from "../../layers/shape/connectorBindings";
import { type GroupMember, groupMemberPose } from "./transformGestureMath";

/** Where a layer, or a selected group's frame, is as a drag begins or ends. */
export type DragPose = {
	transform: Transform;
	box: Box;
	endpointHalfLength: number;
	// In layer units. An elbow's is its bend, along the axis its run moves on.
	control: Point;
};

/**
 * What a drag changes: the `whole` pose, about its center; the `sides` a handle
 * moves, with the opposite ones held; one end of a line; or the control handle.
 */
export type DragKind = "whole" | "sides" | "start" | "end" | "control";

// A side's half length in document units, never below both what it was before
// the drag and what the drag made it.
function carrySide(
	start: { half: number; scale: number },
	from: { half: number; scale: number },
	to: { half: number; scale: number },
): { half: number; scale: number; share: number } {
	"worklet";
	const size = start.half * Math.abs(start.scale);
	const after = to.half * Math.abs(to.scale);
	const wanted = after - from.half * Math.abs(from.scale);
	if (wanted === 0 || size === 0) return { ...start, share: 1 };
	const grown = Math.max(wanted, Math.min(size, after) - size);
	const ratio = (size + grown) / size;
	return {
		// Stretching changes the scale, resizing a box its size.
		...(to.half === from.half
			? { half: start.half, scale: start.scale * ratio }
			: { half: start.half * ratio, scale: start.scale }),
		share: grown / wanted,
	};
}

/**
 * Where a drag that went `from` one pose `to` another ends when it begins at
 * `start` instead: as much is added, turned and scaled. `snapped` is where a
 * line's dragged end is attached, which stays.
 */
export function carryDrag(
	start: DragPose,
	from: DragPose,
	to: DragPose,
	kind: DragKind,
	snapped = false,
): DragPose {
	"worklet";
	const dx = to.transform.x - from.transform.x;
	const dy = to.transform.y - from.transform.y;
	const turn = start.transform.rotation - from.transform.rotation;
	if (kind === "whole") {
		return {
			...start,
			transform: {
				x: to.transform.x + (start.transform.x - from.transform.x),
				y: to.transform.y + (start.transform.y - from.transform.y),
				scaleX:
					to.transform.scaleX *
					(start.transform.scaleX / from.transform.scaleX),
				scaleY:
					to.transform.scaleY *
					(start.transform.scaleY / from.transform.scaleY),
				rotation: to.transform.rotation + turn,
			},
		};
	}
	if (kind === "control") {
		return {
			...start,
			control: {
				x: to.control.x + (start.control.x - from.control.x),
				y: to.control.y + (start.control.y - from.control.y),
			},
		};
	}
	if (kind === "sides") {
		if (
			transformsEqual(start.transform, from.transform) &&
			start.box.halfWidth === from.box.halfWidth &&
			start.box.halfHeight === from.box.halfHeight
		) {
			return to;
		}
		const x = carrySide(
			{ half: start.box.halfWidth, scale: start.transform.scaleX },
			{ half: from.box.halfWidth, scale: from.transform.scaleX },
			{ half: to.box.halfWidth, scale: to.transform.scaleX },
		);
		const y = carrySide(
			{ half: start.box.halfHeight, scale: start.transform.scaleY },
			{ half: from.box.halfHeight, scale: from.transform.scaleY },
			{ half: to.box.halfHeight, scale: to.transform.scaleY },
		);
		// The center moves along the layer's own axes, so the held sides stay put.
		const cos = Math.cos(from.transform.rotation);
		const sin = Math.sin(from.transform.rotation);
		const center = toDocumentSpace(
			{ ...start.transform, scaleX: 1, scaleY: 1 },
			{
				x: (dx * cos + dy * sin) * x.share,
				y: (dy * cos - dx * sin) * y.share,
			},
		);
		return {
			...start,
			transform: {
				...start.transform,
				x: center.x,
				y: center.y,
				scaleX: x.scale,
				scaleY: y.scale,
			},
			box: { halfWidth: x.half, halfHeight: y.half },
		};
	}
	if (
		transformsEqual(start.transform, from.transform) &&
		start.endpointHalfLength === from.endpointHalfLength
	) {
		return to;
	}
	const endsOf = (pose: DragPose) =>
		lineEndpoints({
			transform: pose.transform,
			length: pose.endpointHalfLength * 2,
		});
	const ends = endsOf(start);
	const before = endsOf(from)[kind];
	const after = endsOf(to)[kind];
	ends[kind] = snapped
		? after
		: {
				x: ends[kind].x + after.x - before.x,
				y: ends[kind].y + after.y - before.y,
			};
	const width = ends.end.x - ends.start.x;
	const height = ends.end.y - ends.start.y;
	const length = Math.hypot(width, height);
	const halfLength =
		length / (2 * Math.max(1e-4, Math.abs(start.transform.scaleX)));
	return {
		...start,
		transform: {
			...start.transform,
			x: (ends.start.x + ends.end.x) / 2,
			y: (ends.start.y + ends.end.y) / 2,
			rotation:
				length > 1e-6 ? Math.atan2(height, width) : start.transform.rotation,
		},
		box: {
			...start.box,
			halfWidth: start.box.halfWidth + halfLength - start.endpointHalfLength,
		},
		endpointHalfLength: halfLength,
	};
}

/** What a drag `from` one frame `to` another does to the group in it. */
export function changeBetween(
	from: Transform,
	to: Transform,
): GroupTransformChange {
	"worklet";
	return {
		pivot: { x: from.x, y: from.y },
		dx: to.x - from.x,
		dy: to.y - from.y,
		scale: to.scaleX / from.scaleX,
		rotation: to.rotation - from.rotation,
	};
}

/**
 * A group's `change` about the same spot of the group as `now` has it. The drag
 * began with `member` moved by `before`, and an undo may have moved it since.
 */
export function carryGroupChange(
	change: GroupTransformChange,
	member: GroupMember,
	before: GroupTransformChange,
	now: GroupMember,
): GroupTransformChange {
	const from = groupMemberPose(member, before);
	// An elbow's box doesn't grow in step with its length.
	const sizeBefore = member.elbow
		? member.elbow.halfLength * before.scale
		: from.box.halfWidth;
	const sizeNow = now.elbow?.halfLength ?? now.box.halfWidth;
	const pivot = transformAbout(
		{ ...from.transform, ...change.pivot },
		{
			pivot: from.transform,
			dx: now.transform.x - from.transform.x,
			dy: now.transform.y - from.transform.y,
			scale:
				(sizeNow * now.transform.scaleX) / (sizeBefore * from.transform.scaleX),
			rotation: now.transform.rotation - from.transform.rotation,
		},
	);
	return { ...change, pivot: { x: pivot.x, y: pivot.y } };
}
