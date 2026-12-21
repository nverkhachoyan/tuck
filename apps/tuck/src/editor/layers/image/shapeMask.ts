import type { PathOp } from "../shape/shapeGeometry";

export const imageShapeMasks = [
	"circle",
	"pill",
	"squircle",
	"diamond",
	"hexagon",
	"star",
] as const;
export type ImageShapeMask = (typeof imageShapeMasks)[number];

export const IMAGE_SHAPE_MASK_LABELS: Record<ImageShapeMask, string> = {
	circle: "Circle",
	pill: "Pill",
	squircle: "Squircle",
	diamond: "Diamond",
	hexagon: "Hexagon",
	star: "Star",
};

export function isImageShapeMask(value: unknown): value is ImageShapeMask {
	"worklet";
	return (
		typeof value === "string" &&
		(imageShapeMasks as readonly string[]).indexOf(value) !== -1
	);
}

const CIRCLE_KAPPA = 0.55228475;
const SQUIRCLE_HANDLE = 0.88;
const STAR_INNER_RATIO = 0.42;

function polygonOps(points: readonly { x: number; y: number }[]): PathOp[] {
	"worklet";
	const ops: PathOp[] = [];
	for (let i = 0; i < points.length; i++) {
		const point = points[i];
		ops.push(
			i === 0
				? { op: "move", x: point.x, y: point.y }
				: { op: "line", x: point.x, y: point.y },
		);
	}
	ops.push({ op: "close" });
	return ops;
}

export function imageShapeMaskOps(
	mask: ImageShapeMask,
	width: number,
	height: number,
): PathOp[] {
	"worklet";
	if (
		!(width > 0) ||
		!(height > 0) ||
		!Number.isFinite(width) ||
		!Number.isFinite(height)
	) {
		return [];
	}
	const hw = width / 2;
	const hh = height / 2;
	const r = Math.min(hw, hh);

	if (mask === "circle") {
		const k = r * CIRCLE_KAPPA;
		return [
			{ op: "move", x: 0, y: -r },
			{ op: "cubic", cp1x: k, cp1y: -r, cp2x: r, cp2y: -k, x: r, y: 0 },
			{ op: "cubic", cp1x: r, cp1y: k, cp2x: k, cp2y: r, x: 0, y: r },
			{ op: "cubic", cp1x: -k, cp1y: r, cp2x: -r, cp2y: k, x: -r, y: 0 },
			{ op: "cubic", cp1x: -r, cp1y: -k, cp2x: -k, cp2y: -r, x: 0, y: -r },
			{ op: "close" },
		];
	}

	if (mask === "pill") {
		const k = r * CIRCLE_KAPPA;
		return [
			{ op: "move", x: -hw + r, y: -hh },
			{ op: "line", x: hw - r, y: -hh },
			{
				op: "cubic",
				cp1x: hw - r + k,
				cp1y: -hh,
				cp2x: hw,
				cp2y: -hh + r - k,
				x: hw,
				y: -hh + r,
			},
			{ op: "line", x: hw, y: hh - r },
			{
				op: "cubic",
				cp1x: hw,
				cp1y: hh - r + k,
				cp2x: hw - r + k,
				cp2y: hh,
				x: hw - r,
				y: hh,
			},
			{ op: "line", x: -hw + r, y: hh },
			{
				op: "cubic",
				cp1x: -hw + r - k,
				cp1y: hh,
				cp2x: -hw,
				cp2y: hh - r + k,
				x: -hw,
				y: hh - r,
			},
			{ op: "line", x: -hw, y: -hh + r },
			{
				op: "cubic",
				cp1x: -hw,
				cp1y: -hh + r - k,
				cp2x: -hw + r - k,
				cp2y: -hh,
				x: -hw + r,
				y: -hh,
			},
			{ op: "close" },
		];
	}

	if (mask === "squircle") {
		return [
			{ op: "move", x: 0, y: -hh },
			{
				op: "cubic",
				cp1x: hw * SQUIRCLE_HANDLE,
				cp1y: -hh,
				cp2x: hw,
				cp2y: -hh * SQUIRCLE_HANDLE,
				x: hw,
				y: 0,
			},
			{
				op: "cubic",
				cp1x: hw,
				cp1y: hh * SQUIRCLE_HANDLE,
				cp2x: hw * SQUIRCLE_HANDLE,
				cp2y: hh,
				x: 0,
				y: hh,
			},
			{
				op: "cubic",
				cp1x: -hw * SQUIRCLE_HANDLE,
				cp1y: hh,
				cp2x: -hw,
				cp2y: hh * SQUIRCLE_HANDLE,
				x: -hw,
				y: 0,
			},
			{
				op: "cubic",
				cp1x: -hw,
				cp1y: -hh * SQUIRCLE_HANDLE,
				cp2x: -hw * SQUIRCLE_HANDLE,
				cp2y: -hh,
				x: 0,
				y: -hh,
			},
			{ op: "close" },
		];
	}

	if (mask === "diamond") {
		return polygonOps([
			{ x: 0, y: -r },
			{ x: r, y: 0 },
			{ x: 0, y: r },
			{ x: -r, y: 0 },
		]);
	}

	if (mask === "hexagon") {
		const points: { x: number; y: number }[] = [];
		for (let i = 0; i < 6; i++) {
			const angle = -Math.PI / 2 + i * (Math.PI / 3);
			points.push({ x: r * Math.cos(angle), y: r * Math.sin(angle) });
		}
		return polygonOps(points);
	}

	const points: { x: number; y: number }[] = [];
	for (let i = 0; i < 10; i++) {
		const angle = -Math.PI / 2 + i * (Math.PI / 5);
		const reach = i % 2 === 0 ? r : r * STAR_INNER_RATIO;
		points.push({ x: reach * Math.cos(angle), y: reach * Math.sin(angle) });
	}
	return polygonOps(points);
}
