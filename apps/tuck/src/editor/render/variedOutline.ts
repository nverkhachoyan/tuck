// The edge of a line whose width varies, as one closed polygon of flat x, y
// pairs to fill nonzero, or the circle it is when it has no length.
export type VariedOutline =
	| { polygon: number[] }
	| { circle: { x: number; y: number; radius: number } };

// How far a straight piece of a curve may lie from it, in document pixels, and the
// most it may turn from the last: past that the corners show when zoomed in.
const FLATNESS = 0.025;
const MAX_TURN = 0.08;
const MAX_STEPS = 32;

type Centerline = { x: number[]; y: number[]; radius: number[] };

// The turn between points on a round edge that keeps it within 0.04 px of round.
function roundStep(radius: number): number {
	"worklet";
	const step = 2 * Math.sqrt(0.08 / Math.max(radius, 0.05));
	return Math.min(0.8, Math.max(0.07, step));
}

function addPoint(line: Centerline, x: number, y: number, radius: number) {
	"worklet";
	const last = line.x.length - 1;
	if (
		last >= 0 &&
		Math.abs(x - line.x[last]) < 1e-3 &&
		Math.abs(y - line.y[last]) < 1e-3
	) {
		line.radius[last] = Math.max(line.radius[last], radius);
		return;
	}
	line.x.push(x);
	line.y.push(y);
	line.radius.push(radius);
}

// Follows the curve `strokePath` draws, so a tapered line and an even one
// through the same points have the same middle.
function centerline(
	points: readonly number[],
	widths: readonly number[],
	width: number,
	first: number,
	last: number,
): Centerline {
	"worklet";
	const count = points.length / 2;
	const half = width / 200;
	const line: Centerline = { x: [], y: [], radius: [] };
	if (first === 0) {
		addPoint(line, points[0], points[1], widths[0] * half);
		if (count > 2) {
			addPoint(
				line,
				(points[0] + points[2]) / 2,
				(points[1] + points[3]) / 2,
				((widths[0] + widths[1]) / 2) * half,
			);
		}
	} else {
		addPoint(
			line,
			(points[first * 2 - 2] + points[first * 2]) / 2,
			(points[first * 2 - 1] + points[first * 2 + 1]) / 2,
			((widths[first - 1] + widths[first]) / 2) * half,
		);
	}
	for (let i = Math.max(1, first); i <= Math.min(last, count - 2); i++) {
		const from = line.x.length - 1;
		const x0 = line.x[from];
		const y0 = line.y[from];
		const r0 = line.radius[from];
		const x = points[i * 2];
		const y = points[i * 2 + 1];
		const r = widths[i] * half;
		const x1 = (x + points[i * 2 + 2]) / 2;
		const y1 = (y + points[i * 2 + 3]) / 2;
		const r1 = ((widths[i] + widths[i + 1]) / 2) * half;
		const inX = x - x0;
		const inY = y - y0;
		const outX = x1 - x;
		const outY = y1 - y;
		const turn = Math.abs(
			Math.atan2(inX * outY - inY * outX, inX * outX + inY * outY),
		);
		// Along the outer edge, which is the longer one.
		const length = Math.hypot(inX, inY) + Math.hypot(outX, outY) + r * turn;
		const steps = Math.min(
			MAX_STEPS,
			Math.max(
				1,
				Math.ceil(turn / MAX_TURN),
				Math.ceil(Math.sqrt((length * turn) / (8 * FLATNESS))),
			),
		);
		for (let step = 1; step <= steps; step++) {
			const t = step / steps;
			const a = (1 - t) * (1 - t);
			const b = 2 * t * (1 - t);
			const c = t * t;
			addPoint(
				line,
				a * x0 + b * x + c * x1,
				a * y0 + b * y + c * y1,
				a * r0 + b * r + c * r1,
			);
		}
	}
	if (last === count - 1 && count > 1) {
		addPoint(line, points[last * 2], points[last * 2 + 1], widths[last] * half);
	}
	return line;
}

function addArc(
	edge: number[],
	x: number,
	y: number,
	radius: number,
	from: number,
	sweep: number,
) {
	"worklet";
	const steps = Math.max(1, Math.ceil(Math.abs(sweep) / roundStep(radius)));
	for (let step = 0; step <= steps; step++) {
		const angle = from + (sweep * step) / steps;
		edge.push(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
	}
}

const QUARTER = Math.PI / 2;

// `widths` are percents of `width`, one for each point. `first` and `last` take a
// stretch of the line: it starts and ends halfway to the points beyond them, so
// two stretches that follow each other meet.
export function variedOutline(
	points: readonly number[],
	widths: readonly number[],
	width: number,
	first = 0,
	last = points.length / 2 - 1,
): VariedOutline {
	"worklet";
	const { x, y, radius } = centerline(points, widths, width, first, last);
	const end = x.length - 1;
	if (end === 0) return { circle: { x: x[0], y: y[0], radius: radius[0] } };
	const left: number[] = [];
	const right: number[] = [];
	let length = Math.hypot(x[1] - x[0], y[1] - y[0]);
	let angle = Math.atan2(y[1] - y[0], x[1] - x[0]);
	addArc(left, x[0], y[0], radius[0], angle - Math.PI, QUARTER);
	addArc(right, x[0], y[0], radius[0], angle + Math.PI, -QUARTER);
	for (let i = 1; i < end; i++) {
		const dx = x[i + 1] - x[i];
		const dy = y[i + 1] - y[i];
		const nextLength = Math.hypot(dx, dy);
		const nextAngle = Math.atan2(dy, dx);
		const r = radius[i];
		let turn = nextAngle - angle;
		if (turn > Math.PI) turn -= 2 * Math.PI;
		else if (turn < -Math.PI) turn += 2 * Math.PI;
		const size = Math.abs(turn);
		if (
			size < 1.5 * roundStep(r) &&
			r * Math.sin(size) < 0.5 * Math.min(length, nextLength)
		) {
			const across = angle + turn / 2 - QUARTER;
			const reach = r / Math.cos(turn / 2);
			const offsetX = Math.cos(across) * reach;
			const offsetY = Math.sin(across) * reach;
			left.push(x[i] + offsetX, y[i] + offsetY);
			right.push(x[i] - offsetX, y[i] - offsetY);
		} else {
			const outward = turn > 0 ? -QUARTER : QUARTER;
			const outer = turn > 0 ? left : right;
			const inner = turn > 0 ? right : left;
			addArc(outer, x[i], y[i], r, angle + outward, turn);
			// Through the line's middle, as Skia's own stroker does: every piece then
			// winds the same way, so none cancels another into a hole.
			inner.push(
				x[i] + Math.cos(angle - outward) * r,
				y[i] + Math.sin(angle - outward) * r,
				x[i],
				y[i],
				x[i] + Math.cos(nextAngle - outward) * r,
				y[i] + Math.sin(nextAngle - outward) * r,
			);
		}
		length = nextLength;
		angle = nextAngle;
	}
	addArc(left, x[end], y[end], radius[end], angle - QUARTER, QUARTER);
	addArc(right, x[end], y[end], radius[end], angle + QUARTER, -QUARTER);
	for (let i = right.length - 2; i >= 0; i -= 2) {
		left.push(right[i], right[i + 1]);
	}
	return { polygon: left };
}
