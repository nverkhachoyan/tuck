// How near the last pick a tap must be to grow it, as a share of the image's
// size: a finger rarely lands twice on the same pixel.
const SAME_SPOT = 0.02;

export type LastPick = {
	layerId: string;
	at: { x: number; y: number };
	// The mask it left the image with.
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

// Masks run from smallest to largest, then around again.
export function nextMask(index: number, count: number): number {
	return (index + 1) % count;
}

export type PickMaskSlot<T> =
	| { kind: "temp"; uri: string }
	| { kind: "kept"; uri: string }
	| { kind: "decoded"; image: T };

export function createPickSlots<T>(uris: readonly string[]): PickMaskSlot<T>[] {
	return uris.map((uri) => ({ kind: "temp", uri }));
}

export function disposePickSlots<T>(
	slots: readonly PickMaskSlot<T>[],
	deleteTemp: (uri: string) => void,
	disposeImage: (image: T) => void,
): void {
	for (const slot of slots) {
		if (slot.kind === "temp") deleteTemp(slot.uri);
		else if (slot.kind === "decoded") disposeImage(slot.image);
	}
}

export async function resolvePickSlot<T>(
	slots: PickMaskSlot<T>[],
	index: number,
	{
		replacesEmpty,
		keep,
		decode,
		combine,
		deleteTemp,
	}: {
		replacesEmpty: boolean;
		keep: (uri: string) => Promise<string>;
		decode: (uri: string) => Promise<T>;
		combine: (image: T) => Promise<string>;
		deleteTemp: (uri: string) => void;
	},
): Promise<string> {
	const slot = slots[index];
	if (replacesEmpty) {
		if (slot.kind === "kept") return slot.uri;
		if (slot.kind === "temp") {
			const kept = await keep(slot.uri);
			slots[index] = { kind: "kept", uri: kept };
			return kept;
		}
		return combine(slot.image);
	}
	if (slot.kind === "decoded") {
		return combine(slot.image);
	}
	let image: T;
	if (slot.kind === "temp") {
		try {
			image = await decode(slot.uri);
		} finally {
			deleteTemp(slot.uri);
		}
	} else {
		image = await decode(slot.uri);
	}
	slots[index] = { kind: "decoded", image };
	return combine(image);
}
