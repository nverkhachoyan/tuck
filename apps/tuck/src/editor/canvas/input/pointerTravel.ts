// Screen-pixel travel below which a press counts as a tap.
export const TAP_SLOP_PX = 6;

export type PointerSample = {
	x: number;
	y: number;
	numberOfPointers: number;
};

// Re-anchors without adding movement when the pointer count changes, because
// RNGH reports the midpoint of active pointers which jumps as fingers land/lift.
export type PointerTravel = {
	x: number;
	y: number;
	pointers: number;
	dx: number;
	dy: number;
};

export function startTravel(sample: PointerSample): PointerTravel {
	"worklet";
	return {
		x: sample.x,
		y: sample.y,
		pointers: sample.numberOfPointers,
		dx: 0,
		dy: 0,
	};
}

export function continueTravel(
	travel: PointerTravel,
	sample: PointerSample,
): PointerTravel {
	"worklet";
	const moved = sample.numberOfPointers === travel.pointers;
	return {
		x: sample.x,
		y: sample.y,
		pointers: sample.numberOfPointers,
		dx: moved ? travel.dx + sample.x - travel.x : travel.dx,
		dy: moved ? travel.dy + sample.y - travel.y : travel.dy,
	};
}

export type Finger = { id: number; x: number; y: number };

// Where each finger now down landed, as `landing` join those in `down`.
export function landFingers(
	landed: Finger[],
	landing: Finger[],
	down: Finger[],
): Finger[] {
	"worklet";
	const isIn = (fingers: Finger[], { id }: Finger) =>
		fingers.some((finger) => finger.id === id);
	return [
		...landed.filter((finger) => isIn(down, finger) && !isIn(landing, finger)),
		...landing,
	];
}

export function anyFingerMoved(
	landed: Finger[],
	fingers: Finger[],
	slop: number,
): boolean {
	"worklet";
	return fingers.some(({ id, x, y }) => {
		const from = landed.find((finger) => finger.id === id);
		return from !== undefined && Math.hypot(x - from.x, y - from.y) > slop;
	});
}
