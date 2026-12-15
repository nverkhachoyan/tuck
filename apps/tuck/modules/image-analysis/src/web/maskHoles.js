// `copy-web-assets.mjs` serves this as it is, as /mask-holes.js, for
// mobileSamWorker.js. MaskHoles.swift and MaskHoles.kt do the same.

// MobileSAM scores the pixels of a real gap, such as the one inside a handle,
// well below this, and the speckle it leaves inside an object above it.
const DOUBTFUL = -0.5;
// A pixel with this score is all but solid (98%) once its edge is steepened.
const SOLID = 0.5;
const FILLED = 10;

/**
 * Fills the holes the model was unsure of, in place: patches of unselected
 * pixels with selected ones all around, half or more of them doubtful.
 * @param {Float32Array} logits
 * @param {number} width
 * @param {number} height
 */
export function fillMaskHoles(logits, width, height) {
	fillPatches(logits, width, height, 0);
	// What's left between filled holes is selected, but see-through.
	fillPatches(logits, width, height, SOLID);
}

/**
 * Groups each row's runs of pixels up to `limit` with those they touch in the
 * row above. A run's parent always comes before it.
 * @param {Float32Array} logits
 * @param {number} width
 * @param {number} height
 * @param {number} limit
 */
function fillPatches(logits, width, height, limit) {
	const runs = [];
	const rootOf = (run) => {
		let root = run;
		while (runs[root].parent !== root) root = runs[root].parent;
		runs[run].parent = root;
		return root;
	};
	let above = 0;
	for (let row = 0; row < height; row++) {
		const rowStart = row * width;
		const rowEnd = rowStart + width;
		const firstInRow = runs.length;
		for (let i = rowStart; i < rowEnd; i++) {
			if (logits[i] > limit) continue;
			const start = i;
			let unselected = 0;
			let doubtful = 0;
			for (; i < rowEnd && logits[i] <= limit; i++) {
				if (logits[i] > 0) continue;
				unselected++;
				if (logits[i] > DOUBTFUL) doubtful++;
			}
			const index = runs.length;
			runs.push({
				start,
				end: i,
				parent: index,
				unselected,
				doubtful,
				open:
					row === 0 || row === height - 1 || start === rowStart || i === rowEnd,
			});
			while (above < firstInRow && runs[above].end + width <= start) above++;
			for (
				let other = above;
				other < firstInRow && runs[other].start + width < i;
				other++
			) {
				const a = rootOf(index);
				const b = rootOf(other);
				runs[Math.max(a, b)].parent = Math.min(a, b);
			}
		}
		above = firstInRow;
	}
	for (let i = runs.length - 1; i >= 0; i--) {
		const run = runs[i];
		if (run.parent === i) continue;
		const parent = runs[run.parent];
		parent.unselected += run.unselected;
		parent.doubtful += run.doubtful;
		parent.open ||= run.open;
	}
	for (let i = 0; i < runs.length; i++) {
		const patch = runs[rootOf(i)];
		if (patch.open || patch.doubtful * 2 < patch.unselected) continue;
		logits.fill(FILLED, runs[i].start, runs[i].end);
	}
}
