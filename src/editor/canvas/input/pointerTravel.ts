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
