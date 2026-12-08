type Disposable = { dispose: () => void };

// Two frames: after an update, the canvas replays its last recording for one.
export function afterSkiaDraws(free: () => void) {
	requestAnimationFrame(() => requestAnimationFrame(free));
}

// Only the latest release may free an object, and only if nothing holds it by
// then (docs/GOTCHAS.md, "A delayed free can belong to an earlier release").
const held = new Map<Disposable, { holders: number; release: number }>();
let releases = 0;

export function holdUntilDrawn(object: Disposable): () => void {
	const entry = held.get(object) ?? { holders: 0, release: 0 };
	entry.holders += 1;
	held.set(object, entry);
	return () => {
		entry.holders -= 1;
		const mine = ++releases;
		entry.release = mine;
		afterSkiaDraws(() => {
			if (entry.holders > 0 || entry.release !== mine) return;
			held.delete(object);
			object.dispose();
		});
	};
}
