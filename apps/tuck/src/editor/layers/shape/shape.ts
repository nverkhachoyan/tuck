import { isFields, isPositive } from "../../document/values";
import {
	createLayerId,
	identityTransform,
	type LayerBase,
	nearestSize,
} from "../base";

// Outlines the draw tool drags out. Named for how they look; `ShapeLayerView`
// draws each.
export const shapeKinds = ["rectangle", "ellipse", "line", "arrow"] as const;
export type ShapeKind = (typeof shapeKinds)[number];
export type LineShapeKind = "line" | "arrow";
export type BoxShapeKind = Exclude<ShapeKind, LineShapeKind>;

export const shapeFillModes = ["outline", "filled", "tinted"] as const;
export type ShapeFillMode = (typeof shapeFillModes)[number];

export const TINT_FILL_OPACITY = 0.2;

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
export type BoxShape = ShapeBase & {
	shape: BoxShapeKind;
	width: number;
	height: number;
	// Explicit fill color; omitted or null matches `color` when filled/tinted.
	fill?: string | null;
	// Absent defaults to "outline".
	fillMode?: ShapeFillMode;
	// In layer units, clamped to min(width, height) / 2 when drawn; absent = 0.
	cornerRadius?: number;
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

export type ShapeStyle = Pick<ShapeLayer, "color" | "strokeWidth"> & {
	fill?: string | null;
	fillMode?: ShapeFillMode;
	cornerRadius?: number;
};

// Restyling only changes `shape` within the same geometry: rectangle/ellipse
// or line/arrow.
export type ShapeEdit = Partial<
	Pick<ShapeLayer, "shape" | "color" | "strokeWidth"> & {
		fill: string | null;
		fillMode: ShapeFillMode;
		cornerRadius: number;
	}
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

export function supportsCornerRadius(shape: ShapeKind): boolean {
	"worklet";
	return shape === "rectangle";
}

export function shapeFillMode(layer: ShapeLayer): ShapeFillMode {
	"worklet";
	return isLine(layer) ? "outline" : (layer.fillMode ?? "outline");
}

export function shapeFillColor(layer: ShapeLayer): string | null {
	"worklet";
	if (isLine(layer) || shapeFillMode(layer) === "outline") return null;
	return layer.fill ?? layer.color;
}

export function clampedCornerRadius(
	halfWidth: number,
	halfHeight: number,
	cornerRadius = 0,
): number {
	"worklet";
	if (cornerRadius <= 0 || !Number.isFinite(cornerRadius)) return 0;
	return Math.min(cornerRadius, halfWidth, halfHeight);
}

function normalizeBoxFields(
	fillMode: ShapeFillMode | undefined,
	fill: string | null | undefined,
	cornerRadius: number | undefined,
): Pick<BoxShape, "fillMode" | "fill" | "cornerRadius"> {
	const nextMode = fillMode && fillMode !== "outline" ? fillMode : undefined;
	const nextFill =
		nextMode !== undefined && typeof fill === "string" ? fill : undefined;
	const nextRadius =
		typeof cornerRadius === "number" &&
		Number.isFinite(cornerRadius) &&
		cornerRadius > 0
			? cornerRadius
			: undefined;
	return {
		...(nextMode !== undefined ? { fillMode: nextMode } : {}),
		...(nextFill !== undefined ? { fill: nextFill } : {}),
		...(nextRadius !== undefined ? { cornerRadius: nextRadius } : {}),
	};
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
		color: style.color,
		strokeWidth: style.strokeWidth,
		transform: { ...identityTransform, x, y, rotation },
		hidden: false,
		locked: false,
	} as const;
	if (isLineShape(shape)) {
		return { ...base, shape, length: width };
	}
	return {
		...base,
		shape,
		width,
		height,
		...normalizeBoxFields(style.fillMode, style.fill, style.cornerRadius),
	};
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
	if (isLine(layer)) {
		if (
			kind === layer.shape &&
			color === layer.color &&
			strokeWidth === layer.strokeWidth
		) {
			return layer;
		}
		return { ...layer, shape: kind as LineShapeKind, color, strokeWidth };
	}
	const boxFields = normalizeBoxFields(
		edit.fillMode !== undefined ? edit.fillMode : layer.fillMode,
		edit.fill !== undefined ? edit.fill : layer.fill,
		edit.cornerRadius !== undefined ? edit.cornerRadius : layer.cornerRadius,
	);
	if (
		kind === layer.shape &&
		color === layer.color &&
		strokeWidth === layer.strokeWidth &&
		boxFields.fillMode === layer.fillMode &&
		boxFields.fill === layer.fill &&
		boxFields.cornerRadius === layer.cornerRadius
	) {
		return layer;
	}
	const { fill: _f, fillMode: _m, cornerRadius: _r, ...rest } = layer;
	return {
		...rest,
		shape: kind as BoxShapeKind,
		color,
		strokeWidth,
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

	const base = {
		type: "shape" as const,
		id: layer.id,
		color,
		strokeWidth,
		transform: layer.transform,
		hidden: layer.hidden,
		locked: layer.locked,
		...(layer.opacity !== undefined ? { opacity: layer.opacity } : {}),
		...(layer.resizable !== undefined ? { resizable: layer.resizable } : {}),
	};

	if (isLine(layer)) {
		const width = layer.length;
		const height = Math.max(24, Math.round(layer.length * 0.65));
		return {
			...base,
			shape: nextShape as BoxShapeKind,
			width,
			height,
			...normalizeBoxFields(patch.fillMode, patch.fill, patch.cornerRadius),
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
	if (
		shape === undefined ||
		typeof value.color !== "string" ||
		!isPositive(value.strokeWidth)
	) {
		return false;
	}
	if (isLineShape(shape)) {
		return (
			isPositive(value.length) &&
			value.fill === undefined &&
			value.fillMode === undefined &&
			value.cornerRadius === undefined
		);
	}
	return (
		isPositive(value.width) &&
		isPositive(value.height) &&
		(value.fill === undefined ||
			value.fill === null ||
			typeof value.fill === "string") &&
		(value.fillMode === undefined ||
			shapeFillModes.some((mode) => mode === value.fillMode)) &&
		(value.cornerRadius === undefined ||
			(typeof value.cornerRadius === "number" &&
				Number.isFinite(value.cornerRadius) &&
				value.cornerRadius >= 0))
	);
}
