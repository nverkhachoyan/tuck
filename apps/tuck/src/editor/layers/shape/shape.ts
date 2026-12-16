import { isFields, isPositive } from "../../document/values.ts";
import {
	createLayerId,
	identityTransform,
	type LayerBase,
	nearestSize,
} from "../base.ts";

// Outlines the draw tool drags out. Named for how they look; `ShapeLayerView`
// draws each.
export const shapeKinds = ["rectangle", "ellipse", "line", "arrow"] as const;
export type ShapeKind = (typeof shapeKinds)[number];
export type LineShapeKind = "line" | "arrow";

export const SHAPE_NAMES: Record<ShapeKind, string> = {
	rectangle: "Rectangle",
	ellipse: "Ellipse",
	line: "Line",
	arrow: "Arrow",
};

// The Shape tool's quick-pick widths, as shares of the canvas's shorter side.
export const SHAPE_SIZES = [0.004, 0.008, 0.013, 0.02, 0.03];

type ShapeBase = LayerBase & {
	type: "shape";
	color: string;
	// The outline's or the line's thickness, in the layer's own units.
	strokeWidth: number;
};

// Outlined inside a `width` by `height` box centered on its origin so its
// outer edge lands where it was dragged.
type BoxShape = ShapeBase & {
	shape: Exclude<ShapeKind, LineShapeKind>;
	width: number;
	height: number;
};

// Centered on its origin along its x axis (turned by `transform`). An arrow
// points toward +x.
export type LineShape = ShapeBase & { shape: LineShapeKind; length: number };

export type ShapeLayer = BoxShape | LineShape;

export function shapeSizeIndex(layer: ShapeLayer, shortSide: number): number {
	return nearestSize(
		SHAPE_SIZES,
		(layer.strokeWidth * layer.transform.scaleX) / shortSide,
	);
}

export type ShapeStyle = Pick<ShapeLayer, "color" | "strokeWidth">;

// Restyling only changes `shape` within the same geometry: rectangle/ellipse
// or line/arrow.
export type ShapeEdit = Partial<
	Pick<ShapeLayer, "shape" | "color" | "strokeWidth">
>;

// Document-space center, angle, and box size. For lines, `width` is length
// and `height` is ignored.
export type ShapePlacement = {
	x: number;
	y: number;
	rotation: number;
	width: number;
	height: number;
};

export function isLineShape(shape: ShapeKind): shape is LineShapeKind {
	"worklet";
	return shape === "line" || shape === "arrow";
}

export function isLine(layer: ShapeLayer): layer is LineShape {
	"worklet";
	return isLineShape(layer.shape);
}

export function createShapeLayer(
	shape: ShapeKind,
	placement: ShapePlacement,
	style: ShapeStyle,
): ShapeLayer {
	const { x, y, rotation, width, height } = placement;
	const base = {
		type: "shape",
		id: createLayerId("shape"),
		...style,
		transform: { ...identityTransform, x, y, rotation },
		hidden: false,
		locked: false,
	} as const;
	return isLineShape(shape)
		? { ...base, shape, length: width }
		: { ...base, shape, width, height };
}

// It's `layer` itself when nothing would change. A kind with other geometry than
// the layer's is ignored.
export function restyleShape(layer: ShapeLayer, edit: ShapeEdit): ShapeLayer {
	const { shape = layer.shape, color = layer.color } = edit;
	const strokeWidth = edit.strokeWidth ?? layer.strokeWidth;
	const kind = isLineShape(shape) === isLine(layer) ? shape : layer.shape;
	if (
		kind === layer.shape &&
		color === layer.color &&
		strokeWidth === layer.strokeWidth
	) {
		return layer;
	}
	return { ...layer, shape: kind, color, strokeWidth } as ShapeLayer;
}

// Like `restyleShape`, but converts between box and line geometries.
export function convertShape(layer: ShapeLayer, patch: ShapeEdit): ShapeLayer {
	const nextShape = patch.shape ?? layer.shape;
	const color = patch.color ?? layer.color;
	const strokeWidth = patch.strokeWidth ?? layer.strokeWidth;

	const wasLine = isLine(layer);
	const willBeLine = isLineShape(nextShape);

	if (wasLine === willBeLine) {
		return restyleShape(layer, patch);
	}

	const base = {
		type: "shape" as const,
		id: layer.id,
		color,
		strokeWidth,
		transform: layer.transform,
		hidden: layer.hidden,
		locked: layer.locked,
	};

	if (isLine(layer)) {
		const width = layer.length;
		const height = Math.max(24, Math.round(layer.length * 0.65));
		return {
			...base,
			shape: nextShape as Exclude<ShapeKind, LineShapeKind>,
			width,
			height,
		};
	}

	const length = Math.max(layer.width, layer.height);
	return {
		...base,
		shape: nextShape as LineShapeKind,
		length,
	};
}

export function isShapeLayer(value: unknown): boolean {
	if (!isFields(value) || value.type !== "shape") return false;
	const shape = shapeKinds.find((kind) => kind === value.shape);
	return (
		shape !== undefined &&
		typeof value.color === "string" &&
		isPositive(value.strokeWidth) &&
		(isLineShape(shape)
			? isPositive(value.length)
			: isPositive(value.width) && isPositive(value.height))
	);
}
