import {
	addLayerOnTop,
	type EditorDocument,
	findLayer,
	replaceLayer,
} from "../../document/document";
import { normalizeAngle, type Point, shortSide } from "../../document/geometry";
import { isPositive } from "../../document/values";
import { normalizeLayerShadow, shadowsEqual } from "../shadow";
import type { FlipAxis } from "../strokes";
import { detachInvalidBindings, lineFromEndpoints } from "./connectorBindings";
import { lineSide } from "./elbowRoute";
import {
	type BoxShapeKind,
	type CalloutTail,
	type ConnectorBinding,
	calloutTail,
	createShapeLayer,
	defaultEndTip,
	isLine,
	isLineShape,
	type LineShapeKind,
	lineBend,
	lineEndTip,
	lineStartTip,
	newShapeStyle,
	normalizeBoxFields,
	normalizeLabelFields,
	normalizeLineFields,
	normalizeStrokeFields,
	SHAPE_SIZES,
	type ShapeEdit,
	type ShapeKind,
	type ShapeLabelStyle,
	type ShapeLayer,
	type ShapePlacement,
	type ShapeStyle,
	shapePoints,
	shapeSides,
	startingBend,
} from "./shape";

function labelStylesEqual(
	a: ShapeLabelStyle | undefined,
	b: ShapeLabelStyle | undefined,
): boolean {
	if (a === b) return true;
	if (!a || !b) return false;
	return (
		a.font === b.font &&
		a.color === b.color &&
		a.fontSize === b.fontSize &&
		a.align === b.align
	);
}

function tailsEqual(
	a: CalloutTail | undefined,
	b: CalloutTail | undefined,
): boolean {
	if (a === b) return true;
	if (!a || !b) return false;
	return a.x === b.x && a.y === b.y;
}

function bindingsEqual(
	a: ConnectorBinding | undefined,
	b: ConnectorBinding | undefined,
): boolean {
	if (a === b) return true;
	if (!a || !b) return false;
	return a.layerId === b.layerId && a.anchor === b.anchor;
}

// It's `layer` itself when nothing would change. A kind with other geometry than
// the layer's is ignored.
export function restyleShape(layer: ShapeLayer, edit: ShapeEdit): ShapeLayer {
	const { shape = layer.shape, color = layer.color } = edit;
	const strokeWidth =
		edit.strokeWidth !== undefined && isPositive(edit.strokeWidth)
			? edit.strokeWidth
			: layer.strokeWidth;
	const kind = isLineShape(shape) === isLine(layer) ? shape : layer.shape;
	const strokeFields = normalizeStrokeFields(
		edit.strokeStyle !== undefined ? edit.strokeStyle : layer.strokeStyle,
		edit.roughSeed !== undefined ? edit.roughSeed : layer.roughSeed,
		layer.id,
	);
	const boxKind = kind as BoxShapeKind;
	const currentPhotoSlot = isLine(layer) ? undefined : layer.photoSlot;
	const boxFields = isLine(layer)
		? undefined
		: normalizeBoxFields(
				boxKind,
				edit.fillMode !== undefined ? edit.fillMode : layer.fillMode,
				edit.fill !== undefined ? edit.fill : layer.fill,
				edit.cornerRadius !== undefined
					? edit.cornerRadius
					: layer.cornerRadius,
				edit.sides !== undefined ? edit.sides : layer.sides,
				edit.points !== undefined ? edit.points : layer.points,
				edit.innerRatio !== undefined ? edit.innerRatio : layer.innerRatio,
				edit.tail !== undefined ? edit.tail : layer.tail,
				edit.badgeText !== undefined ? edit.badgeText : layer.badgeText,
				edit.badgeSequence !== undefined
					? edit.badgeSequence
					: layer.badgeSequence,
				edit.photoSlot !== undefined ? edit.photoSlot : currentPhotoSlot,
			);
	const labelFields =
		boxFields?.photoSlot === true
			? {}
			: normalizeLabelFields(
					kind,
					edit.label !== undefined ? edit.label : layer.label,
					layer.labelStyle,
					edit.labelStyle,
				);
	const nextShadow = normalizeLayerShadow(
		edit.shadow !== undefined ? edit.shadow : layer.shadow,
	);
	if (isLine(layer)) {
		const lineKind = kind as LineShapeKind;
		const lineFields = normalizeLineFields(
			lineKind,
			edit.startTip !== undefined ? edit.startTip : layer.startTip,
			edit.endTip !== undefined ? edit.endTip : layer.endTip,
			edit.routing !== undefined ? edit.routing : layer.routing,
			edit.bend !== undefined ? edit.bend : layer.bend,
		);
		const startBinding =
			edit.startBinding === undefined
				? layer.startBinding
				: edit.startBinding === null
					? undefined
					: edit.startBinding;
		const endBinding =
			edit.endBinding === undefined
				? layer.endBinding
				: edit.endBinding === null
					? undefined
					: edit.endBinding;
		if (
			lineKind === layer.shape &&
			color === layer.color &&
			strokeWidth === layer.strokeWidth &&
			strokeFields.strokeStyle === layer.strokeStyle &&
			strokeFields.roughSeed === layer.roughSeed &&
			labelFields.label === layer.label &&
			labelStylesEqual(labelFields.labelStyle, layer.labelStyle) &&
			shadowsEqual(nextShadow, layer.shadow) &&
			lineFields.startTip === layer.startTip &&
			lineFields.endTip === layer.endTip &&
			lineFields.routing === layer.routing &&
			lineFields.bend === layer.bend &&
			bindingsEqual(startBinding, layer.startBinding) &&
			bindingsEqual(endBinding, layer.endBinding)
		) {
			return layer;
		}
		const {
			strokeStyle: _s,
			roughSeed: _seed,
			label: _label,
			labelStyle: _labelStyle,
			shadow: _shadow,
			startTip: _st,
			endTip: _et,
			routing: _rt,
			bend: _bd,
			startBinding: _sb,
			endBinding: _eb,
			...rest
		} = layer;
		return {
			...rest,
			shape: lineKind,
			color,
			strokeWidth,
			...strokeFields,
			...labelFields,
			...(nextShadow !== undefined ? { shadow: nextShadow } : {}),
			...lineFields,
			...(startBinding !== undefined ? { startBinding } : {}),
			...(endBinding !== undefined ? { endBinding } : {}),
		};
	}
	if (
		!boxFields ||
		(boxKind === layer.shape &&
			color === layer.color &&
			strokeWidth === layer.strokeWidth &&
			strokeFields.strokeStyle === layer.strokeStyle &&
			strokeFields.roughSeed === layer.roughSeed &&
			labelFields.label === layer.label &&
			labelStylesEqual(labelFields.labelStyle, layer.labelStyle) &&
			shadowsEqual(nextShadow, layer.shadow) &&
			boxFields.fillMode === layer.fillMode &&
			boxFields.fill === layer.fill &&
			boxFields.cornerRadius === layer.cornerRadius &&
			boxFields.sides === layer.sides &&
			boxFields.points === layer.points &&
			boxFields.innerRatio === layer.innerRatio &&
			tailsEqual(boxFields.tail, layer.tail) &&
			boxFields.badgeText === layer.badgeText &&
			boxFields.badgeSequence === layer.badgeSequence &&
			boxFields.photoSlot === layer.photoSlot)
	) {
		return layer;
	}
	const {
		fill: _f,
		fillMode: _m,
		cornerRadius: _r,
		sides: _sides,
		points: _points,
		innerRatio: _ratio,
		tail: _tail,
		badgeText: _badgeText,
		badgeSequence: _badgeSequence,
		photoSlot: _photoSlot,
		strokeStyle: _s,
		roughSeed: _seed,
		label: _label,
		labelStyle: _labelStyle,
		shadow: _shadow,
		...rest
	} = layer;
	return {
		...rest,
		shape: boxKind,
		color,
		strokeWidth,
		...strokeFields,
		...labelFields,
		...(nextShadow !== undefined ? { shadow: nextShadow } : {}),
		...boxFields,
	};
}

// Like `restyleShape`, but converts between box and line geometries.
export function convertShape(layer: ShapeLayer, patch: ShapeEdit): ShapeLayer {
	const nextShape = patch.shape ?? layer.shape;
	const color = patch.color ?? layer.color;
	const strokeWidth =
		patch.strokeWidth !== undefined && isPositive(patch.strokeWidth)
			? patch.strokeWidth
			: layer.strokeWidth;

	const wasLine = isLine(layer);
	const willBeLine = isLineShape(nextShape);

	if (wasLine === willBeLine) {
		return restyleShape(layer, patch);
	}

	const strokeFields = normalizeStrokeFields(
		patch.strokeStyle !== undefined ? patch.strokeStyle : layer.strokeStyle,
		patch.roughSeed !== undefined ? patch.roughSeed : layer.roughSeed,
		layer.id,
	);
	const existingPhotoSlot = isLine(layer) ? undefined : layer.photoSlot;
	const willBePhotoSlot =
		!willBeLine &&
		nextShape === "rectangle" &&
		(patch.photoSlot !== undefined ? patch.photoSlot : existingPhotoSlot) ===
			true;
	const labelFields = willBePhotoSlot
		? {}
		: normalizeLabelFields(
				nextShape,
				patch.label !== undefined ? patch.label : layer.label,
				layer.labelStyle,
				patch.labelStyle,
			);
	const nextShadow = normalizeLayerShadow(
		patch.shadow !== undefined ? patch.shadow : layer.shadow,
	);

	const base = {
		type: "shape" as const,
		id: layer.id,
		color,
		strokeWidth,
		...strokeFields,
		...labelFields,
		...(nextShadow !== undefined ? { shadow: nextShadow } : {}),
		transform: layer.transform,
		hidden: layer.hidden,
		locked: layer.locked,
		...(layer.opacity !== undefined ? { opacity: layer.opacity } : {}),
		...(layer.name !== undefined ? { name: layer.name } : {}),
		...(layer.blend !== undefined ? { blend: layer.blend } : {}),
		...(layer.resizable !== undefined ? { resizable: layer.resizable } : {}),
	};

	if (isLine(layer)) {
		const boxKind = nextShape as BoxShapeKind;
		const width = layer.length;
		const height = Math.max(24, Math.round(layer.length * 0.65));
		return {
			...base,
			shape: boxKind,
			width,
			height,
			...normalizeBoxFields(
				boxKind,
				patch.fillMode,
				patch.fill,
				patch.cornerRadius,
				patch.sides,
				patch.points,
				patch.innerRatio,
				patch.tail,
				patch.badgeText,
				patch.badgeSequence,
				patch.photoSlot,
			),
		};
	}

	const length = Math.max(layer.width, layer.height);
	const lineKind = nextShape as LineShapeKind;
	const routing = patch.routing;
	const bend =
		patch.bend !== undefined
			? patch.bend
			: routing && routing !== "straight"
				? startingBend(routing, length, base.strokeWidth, {
						rotation: layer.transform.rotation,
						startSide: lineSide(patch.startBinding?.anchor),
						endSide: lineSide(patch.endBinding?.anchor),
					})
				: undefined;
	return {
		...base,
		shape: lineKind,
		length,
		...normalizeLineFields(
			lineKind,
			patch.startTip,
			patch.endTip,
			routing,
			bend,
		),
		...(patch.startBinding ? { startBinding: patch.startBinding } : {}),
		...(patch.endBinding ? { endBinding: patch.endBinding } : {}),
	};
}

export function setPhotoSlot(layer: ShapeLayer, on: boolean): ShapeLayer {
	if (isLine(layer) || layer.shape !== "rectangle") return layer;
	if (on) {
		if (
			layer.photoSlot === true &&
			layer.label === undefined &&
			layer.labelStyle === undefined
		) {
			return layer;
		}
		const { label: _label, labelStyle: _labelStyle, ...rest } = layer;
		return { ...rest, photoSlot: true };
	}
	if (layer.photoSlot !== true) return layer;
	const { photoSlot: _photoSlot, ...rest } = layer;
	return rest;
}

export function setShapePhotoSlot(
	document: EditorDocument,
	id: string,
	on: boolean,
): EditorDocument {
	const target = findLayer(document, id);
	if (target?.type !== "shape") return document;
	return replaceLayer(document, target, setPhotoSlot(target, on));
}

/** Mirrors a shape across its center in document space (vertically asymmetric polygons rotate by π − θ on vertical flip). */
export function flipShape(layer: ShapeLayer, axis: FlipAxis): ShapeLayer {
	if (isLine(layer)) {
		const rotation = normalizeAngle(0 - layer.transform.rotation);
		const hasBindings =
			layer.startBinding !== undefined || layer.endBinding !== undefined;
		if (axis === "horizontal") {
			const nextStart = lineEndTip(layer.shape, layer);
			const nextEnd = lineStartTip(layer);
			const startTip = nextStart === "none" ? undefined : nextStart;
			const endTip =
				nextEnd === defaultEndTip(layer.shape) ? undefined : nextEnd;
			if (
				rotation === layer.transform.rotation &&
				startTip === layer.startTip &&
				endTip === layer.endTip &&
				!hasBindings
			) {
				return layer;
			}
			const {
				startTip: _startTip,
				endTip: _endTip,
				startBinding: _startBinding,
				endBinding: _endBinding,
				...rest
			} = layer;
			return {
				...rest,
				transform: { ...layer.transform, rotation },
				...(startTip !== undefined ? { startTip } : {}),
				...(endTip !== undefined ? { endTip } : {}),
			};
		}
		const prevBend = lineBend(layer);
		const nextBend = prevBend === 0 ? 0 : 0 - prevBend;
		const bend = nextBend === 0 ? undefined : nextBend;
		if (
			rotation === layer.transform.rotation &&
			bend === layer.bend &&
			!hasBindings
		) {
			return layer;
		}
		const {
			bend: _bend,
			startBinding: _startBinding,
			endBinding: _endBinding,
			...rest
		} = layer;
		return {
			...rest,
			transform: { ...layer.transform, rotation },
			...(bend !== undefined ? { bend } : {}),
		};
	}

	if (layer.shape === "callout") {
		const current = calloutTail(layer.width / 2, layer.height / 2, layer);
		const nextTail: CalloutTail =
			axis === "horizontal"
				? { x: 0 - current.x, y: current.y }
				: { x: current.x, y: 0 - current.y };
		const rotation = normalizeAngle(0 - layer.transform.rotation);
		return {
			...layer,
			transform: { ...layer.transform, rotation },
			tail: nextTail,
		};
	}

	const verticallyAsymmetric =
		layer.shape === "triangle" ||
		(layer.shape === "polygon" && shapeSides(layer) % 2 === 1) ||
		(layer.shape === "star" && shapePoints(layer) % 2 === 1);
	const rotation =
		axis === "vertical" && verticallyAsymmetric
			? normalizeAngle(Math.PI - layer.transform.rotation)
			: normalizeAngle(0 - layer.transform.rotation);
	if (rotation === layer.transform.rotation) return layer;
	return {
		...layer,
		transform: { ...layer.transform, rotation },
	};
}

/** On top. A box needs both sides. */
export function addShape(
	document: EditorDocument,
	shape: ShapeKind,
	placement: ShapePlacement,
	style: ShapeStyle,
): EditorDocument {
	const { width, height } = placement;
	if (width <= 0 || (height <= 0 && !isLineShape(shape))) return document;
	const made = newShapeStyle(shape, placement, style, shortSide(document));
	return addLayerOnTop(document, createShapeLayer(shape, placement, made));
}

export function setShapeStyle(
	document: EditorDocument,
	id: string,
	edit: ShapeEdit,
): EditorDocument {
	const target = findLayer(document, id);
	if (target?.type !== "shape") return document;
	const converted = convertShape(target, edit);
	const next = replaceLayer(document, target, converted);
	return isLine(converted) && !isLine(target)
		? detachInvalidBindings(next)
		: next;
}

// `size` is a quick pick (`SHAPE_SIZES`).
export function setShapeSize(
	document: EditorDocument,
	id: string,
	size: number,
): EditorDocument {
	const target = findLayer(document, id);
	if (target?.type !== "shape") return document;
	const strokeWidth =
		(SHAPE_SIZES[size] * shortSide(document)) / target.transform.scaleX;
	return replaceLayer(document, target, restyleShape(target, { strokeWidth }));
}

export function setLineEndpoints(
	document: EditorDocument,
	id: string,
	start: Point,
	end: Point,
	bindings?: {
		startBinding?: ConnectorBinding | null;
		endBinding?: ConnectorBinding | null;
	},
): EditorDocument {
	const target = findLayer(document, id);
	if (target?.type !== "shape" || !isLine(target)) return document;
	const moved = lineFromEndpoints(target, start, end);
	const next = bindings
		? restyleShape(moved, {
				...(bindings.startBinding !== undefined
					? { startBinding: bindings.startBinding }
					: {}),
				...(bindings.endBinding !== undefined
					? { endBinding: bindings.endBinding }
					: {}),
			})
		: moved;
	return replaceLayer(document, target, next);
}
