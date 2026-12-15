/// Fills the holes MobileSAM leaves inside an object's mask, as `maskHoles.js`
/// does on web.
enum MaskHoles {
	/// MobileSAM scores the pixels of a real gap, such as the one inside a
	/// handle, well below this, and the speckle it leaves inside an object
	/// above it.
	private static let doubtful: Float = -0.5
	/// A pixel with this score is all but solid (98%) once its edge is steepened.
	private static let solid: Float = 0.5
	private static let filled: Float = 10

	/// A stretch of one row's pixels, and what's known of the patch it's in
	/// once the runs are grouped. Its parent always comes before it.
	private struct Run {
		let start: Int
		let end: Int
		var parent: Int
		var unselected: Int
		var doubtful: Int
		var open: Bool
	}

	/// Fills the holes the model was unsure of, in place: patches of unselected
	/// pixels with selected ones all around, half or more of them doubtful.
	static func fill(_ logits: UnsafeMutablePointer<Float>, width: Int, height: Int) {
		fillPatches(logits, width: width, height: height, limit: 0)
		// What's left between filled holes is selected, but see-through.
		fillPatches(logits, width: width, height: height, limit: solid)
	}

	/// Groups each row's runs of pixels up to `limit` with those they touch in
	/// the row above.
	private static func fillPatches(_ logits: UnsafeMutablePointer<Float>, width: Int, height: Int, limit: Float) {
		var runs: [Run] = []
		func root(of run: Int) -> Int {
			var root = run
			while runs[root].parent != root { root = runs[root].parent }
			runs[run].parent = root
			return root
		}
		var above = 0
		for row in 0..<height {
			let rowStart = row * width
			let rowEnd = rowStart + width
			let firstInRow = runs.count
			var i = rowStart
			while i < rowEnd {
				if logits[i] > limit {
					i += 1
					continue
				}
				let start = i
				var unselected = 0
				var doubtful = 0
				while i < rowEnd, logits[i] <= limit {
					if logits[i] <= 0 {
						unselected += 1
						if logits[i] > Self.doubtful { doubtful += 1 }
					}
					i += 1
				}
				let index = runs.count
				runs.append(Run(
					start: start,
					end: i,
					parent: index,
					unselected: unselected,
					doubtful: doubtful,
					open: row == 0 || row == height - 1 || start == rowStart || i == rowEnd
				))
				while above < firstInRow, runs[above].end + width <= start { above += 1 }
				var other = above
				while other < firstInRow, runs[other].start + width < i {
					let (a, b) = (root(of: index), root(of: other))
					runs[max(a, b)].parent = min(a, b)
					other += 1
				}
			}
			above = firstInRow
		}
		for index in runs.indices.reversed() where runs[index].parent != index {
			let run = runs[index]
			runs[run.parent].unselected += run.unselected
			runs[run.parent].doubtful += run.doubtful
			runs[run.parent].open = runs[run.parent].open || run.open
		}
		for index in runs.indices {
			let patch = runs[root(of: index)]
			if patch.open || patch.doubtful * 2 < patch.unselected { continue }
			let run = runs[index]
			(logits + run.start).update(repeating: filled, count: run.end - run.start)
		}
	}
}
