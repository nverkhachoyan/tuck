package expo.modules.imageanalysis

// MobileSAM scores the pixels of a real gap, such as the one inside a handle,
// well below this, and the speckle it leaves inside an object above it.
private const val DOUBTFUL = -0.5f

// A pixel with this score is all but solid (98%) once its edge is steepened.
private const val SOLID = 0.5f
private const val FILLED = 10f

// A stretch of one row's pixels, and what's known of the patch it's in once
// the runs are grouped. Its parent always comes before it.
private class Run(
	val start: Int,
	val end: Int,
	var parent: Int,
	var unselected: Int,
	var doubtful: Int,
	var open: Boolean,
)

// Fills the holes the model was unsure of, in place, as `maskHoles.js` does on
// web: patches of unselected pixels with selected ones all around, half or more
// of them doubtful. The mask is the `width * height` logits from `offset`.
internal fun fillMaskHoles(logits: FloatArray, offset: Int, width: Int, height: Int) {
	fillPatches(logits, offset, width, height, 0f)
	// What's left between filled holes is selected, but see-through.
	fillPatches(logits, offset, width, height, SOLID)
}

// Groups each row's runs of pixels up to `limit` with those they touch in the
// row above.
private fun fillPatches(logits: FloatArray, offset: Int, width: Int, height: Int, limit: Float) {
	val runs = ArrayList<Run>()
	fun rootOf(run: Int): Int {
		var root = run
		while (runs[root].parent != root) root = runs[root].parent
		runs[run].parent = root
		return root
	}
	var above = 0
	for (row in 0 until height) {
		val rowStart = offset + row * width
		val rowEnd = rowStart + width
		val firstInRow = runs.size
		var i = rowStart
		while (i < rowEnd) {
			if (logits[i] > limit) {
				i++
				continue
			}
			val start = i
			var unselected = 0
			var doubtful = 0
			while (i < rowEnd && logits[i] <= limit) {
				if (logits[i] <= 0) {
					unselected++
					if (logits[i] > DOUBTFUL) doubtful++
				}
				i++
			}
			val index = runs.size
			val open = row == 0 || row == height - 1 || start == rowStart || i == rowEnd
			runs.add(Run(start, i, index, unselected, doubtful, open))
			while (above < firstInRow && runs[above].end + width <= start) above++
			var other = above
			while (other < firstInRow && runs[other].start + width < i) {
				val a = rootOf(index)
				val b = rootOf(other)
				runs[maxOf(a, b)].parent = minOf(a, b)
				other++
			}
		}
		above = firstInRow
	}
	for (index in runs.indices.reversed()) {
		val run = runs[index]
		if (run.parent == index) continue
		val parent = runs[run.parent]
		parent.unselected += run.unselected
		parent.doubtful += run.doubtful
		parent.open = parent.open || run.open
	}
	for (index in runs.indices) {
		val patch = runs[rootOf(index)]
		if (patch.open || patch.doubtful * 2 < patch.unselected) continue
		logits.fill(FILLED, runs[index].start, runs[index].end)
	}
}
