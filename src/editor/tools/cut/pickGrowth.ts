// Share of the image's size: a finger rarely lands twice on the same pixel.
const SAME_SPOT = 0.02;

export type LastPick = {
	layerId: string;
	at: { x: number; y: number };
	mask: string;
};

// `at` is in fractions of the image's size.
export function picksAgain(
	last: LastPick | null,
	layer: { id: string; mask?: string },
	at: { x: number; y: number },
): boolean {
	return (
		last !== null &&
		last.layerId === layer.id &&
		last.mask === layer.mask &&
		Math.abs(last.at.x - at.x) <= SAME_SPOT &&
		Math.abs(last.at.y - at.y) <= SAME_SPOT
	);
}

export function nextMask(index: number, count: number): number {
	return (index + 1) % count;
}
