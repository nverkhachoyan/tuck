import type { Bbox, Worker } from "tesseract.js";
import type { Rect, TextRegion } from "../ImageAnalysis.types";

// Served from `public/tesseract/` via `scripts/copy-web-assets.mjs`.
const ASSETS = "/tesseract";

// Filter out icon glyphs because Tesseract's confidence cannot distinguish them.
const TEXT = /[\p{L}\p{N}]/u;

// Split wide gaps so label-and-value rows separate like Vision and ML Kit do.
const MAX_WORD_GAP = 1.5;

let worker: Promise<Worker> | undefined;

function textWorker(): Promise<Worker> {
	if (!worker) {
		const starting = import("tesseract.js").then(
			async ({ createWorker, OEM, PSM }) => {
				const created = await createWorker("eng", OEM.LSTM_ONLY, {
					workerPath: `${ASSETS}/worker.min.js`,
					corePath: ASSETS,
					langPath: ASSETS,
					workerBlobURL: false,
				});
				// Layout analysis finds light text on dark bubbles and separates icons.
				await created.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
				return created;
			},
		);
		starting.catch(() => {
			if (worker === starting) worker = undefined;
		});
		worker = starting;
	}
	return worker;
}

// Tesseract applies EXIF orientation before recognizing text.
export async function tesseractText(uri: string): Promise<TextRegion[]> {
	const { data } = await (await textWorker()).recognize(
		uri,
		{},
		{ text: false, blocks: true },
	);
	const regions: TextRegion[] = [];
	for (const block of data.blocks ?? []) {
		for (const paragraph of block.paragraphs) {
			for (const line of paragraph.lines) {
				const words = line.words
					.filter((word) => TEXT.test(word.text))
					.map((word) => rect(word.bbox));
				// Recompute line bounds from kept words so filtered icons are excluded.
				for (const run of splitAtGaps(words)) {
					regions.push({ line: union(run), words: run });
				}
			}
		}
	}
	return regions;
}

function splitAtGaps(words: Rect[]): Rect[][] {
	const runs: Rect[][] = [];
	let run: Rect[] = [];
	for (const word of words) {
		const previous = run.at(-1);
		if (previous) {
			const gap = word.x - (previous.x + previous.width);
			const height = Math.min(word.height, previous.height);
			if (gap > height * MAX_WORD_GAP) {
				runs.push(run);
				run = [];
			}
		}
		run.push(word);
	}
	if (run.length > 0) runs.push(run);
	return runs;
}

function rect({ x0, y0, x1, y1 }: Bbox): Rect {
	return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

function union(rects: Rect[]): Rect {
	const left = Math.min(...rects.map((r) => r.x));
	const top = Math.min(...rects.map((r) => r.y));
	const right = Math.max(...rects.map((r) => r.x + r.width));
	const bottom = Math.max(...rects.map((r) => r.y + r.height));
	return { x: left, y: top, width: right - left, height: bottom - top };
}
