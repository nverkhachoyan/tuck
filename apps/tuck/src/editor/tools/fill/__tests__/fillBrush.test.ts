/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { createImageLayer } from "../../../layers/image/image";
import {
	brushedBox,
	brushedSelection,
	brushesObject,
	defaultFillSettings,
	FILL_SIZES,
	type FillMark,
	fillMark,
	nextMarks,
	parseFillSettings,
	stepFillSize,
	stillFits,
} from "../fillBrush";

const canvas = { width: 1000, height: 800 };
const photo = {
	...createImageLayer(canvas, "photo.jpg", 400, 200, true),
	transform: { x: 500, y: 400, scaleX: 2, scaleY: 2, rotation: 0 },
};
const brush = (points: number[], width = 40) =>
	({ type: "pen", width, points }) as const;

function markAt(points: number[], image = photo): FillMark {
	const mark = fillMark(image, brush(points));
	assert.ok(mark);
	return mark;
}

describe("fill settings", () => {
	test("keeps a saved size, and drops one that isn't there", () => {
		assert.deepEqual(parseFillSettings({ sizeIndex: 4 }), { sizeIndex: 4 });
		for (const saved of [null, {}, { sizeIndex: 5 }, { sizeIndex: 1.5 }]) {
			assert.deepEqual(parseFillSettings(saved), defaultFillSettings);
		}
	});

	test("steps stop at the smallest and largest", () => {
		const last = { sizeIndex: FILL_SIZES.length - 1 };
		assert.equal(stepFillSize(last, 1), last);
		assert.deepEqual(stepFillSize(last, -1), { sizeIndex: last.sizeIndex - 1 });
		const first = { sizeIndex: 0 };
		assert.equal(stepFillSize(first, -1), first);
	});
});

describe("fillMark", () => {
	test("takes a stroke into the image's own pixels", () => {
		const { painted, stroke } = markAt([500, 400, 600, 400]);
		assert.deepEqual(painted.points, [500, 400, 600, 400]);
		assert.deepEqual(stroke, { type: "pen", width: 20, points: [0, 0, 50, 0] });
		const { stroke: mirrored } = markAt([600, 400], {
			...photo,
			flipped: true,
		});
		assert.deepEqual(mirrored.points, [-50, 0]);
	});

	test("takes a stroke inside a cropped visible frame", () => {
		const cropped = {
			...photo,
			crop: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
		};
		const { stroke } = markAt([400, 400, 450, 380], cropped);
		assert.deepEqual(stroke, {
			type: "pen",
			width: 20,
			points: [-50, 0, -25, -10],
		});
	});

	test("is nothing when the stroke is in the image but outside the crop", () => {
		const cropped = {
			...photo,
			crop: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
		};
		assert.equal(fillMark(cropped, brush([150, 400])), null);
	});

	test("is nothing when the stroke misses the image", () => {
		// The photo spans 100 to 900 across, and the brush reaches 20 past it.
		assert.ok(fillMark(photo, brush([85, 400])));
		assert.equal(fillMark(photo, brush([75, 400])), null);
		assert.ok(fillMark(photo, brush([75, 400, 200, 400])));
		assert.equal(fillMark(photo, brush([84, 184])), null);
	});
});

describe("nextMarks", () => {
	test("fills strokes that touch as one, and others in turn", () => {
		const a = markAt([300, 400, 400, 400]);
		const far = markAt([800, 300]);
		const c = markAt([500, 400, 600, 400]);
		const bridge = markAt([400, 400, 500, 400]);
		assert.deepEqual(nextMarks([a, far, c]), [a]);
		assert.deepEqual(nextMarks([a, far, c, bridge]), [a, bridge, c]);
		assert.deepEqual(nextMarks([far, a]), [far]);
		assert.deepEqual(nextMarks([]), []);
	});

	test("keeps images apart", () => {
		const a = markAt([500, 400]);
		const other = markAt([500, 400], { ...photo, id: "other" });
		assert.deepEqual(nextMarks([a, other]), [a]);
	});
});

describe("brushedBox", () => {
	test("holds every stroke with room around them, inside the image", () => {
		const marks = [markAt([500, 400]), markAt([600, 400])];
		// 70 by 20 of the photo's own 400 by 200, with 7 around it.
		const box = brushedBox(photo, marks, 0.1);
		const near = (a: number, b: number) =>
			assert.ok(Math.abs(a - b) < 1e-9, `${a} isn't ${b}`);
		near(box.x, (200 - 10 - 7) / 400);
		near(box.y, (100 - 10 - 7) / 200);
		near(box.width, 84 / 400);
		near(box.height, 34 / 200);
		const edge = brushedBox(photo, [markAt([100, 400])], 1);
		assert.equal(edge.x, 0);
	});
});

describe("brushesObject", () => {
	// A row of pixels, white from `from` up to `to`.
	const row = (from: number, to: number) =>
		Uint8Array.from({ length: 400 }, (_, i) => {
			const x = Math.floor(i / 4);
			return i % 4 === 3 || (x >= from && x < to) ? 255 : 0;
		});

	test("takes an object most of which is brushed, however loosely", () => {
		assert.equal(brushesObject(row(0, 60), row(40, 70)), true);
	});

	test("takes one partly brushed only when the brush keeps to it", () => {
		assert.equal(brushesObject(row(10, 24), row(0, 50)), true);
		assert.equal(brushesObject(row(0, 60), row(45, 100)), false);
	});

	test("leaves something much larger than the brush, or beside it", () => {
		assert.equal(brushesObject(row(10, 20), row(0, 100)), false);
		assert.equal(brushesObject(row(0, 20), row(50, 60)), false);
		assert.equal(brushesObject(row(0, 20), row(0, 0)), false);
	});
});

describe("brushedSelection", () => {
	test("clears the whole image before painting the strokes", () => {
		const cut = { ...photo, mask: "cut.png" };
		const mark = markAt([500, 400]);
		const selection = brushedSelection(cut, [mark]);
		assert.equal(selection.mask, undefined);
		const [cover, ...strokes] = selection.maskStrokes ?? [];
		assert.equal(cover.type, "eraser");
		assert.ok(cover.width / 2 >= Math.hypot(photo.width / 2, photo.height / 2));
		assert.deepEqual(strokes, [mark.stroke]);
	});
});

describe("stillFits", () => {
	test("a moved or adjusted image still takes its fill, but not a changed one", () => {
		const moved = { ...photo, transform: { ...photo.transform, x: 10 } };
		assert.equal(stillFits(photo, moved), true);
		const fill = { uri: "fill.png", x: 0, y: 0, width: 10, height: 10 };
		assert.equal(stillFits(photo, { ...photo, fills: [fill] }), false);
		assert.equal(stillFits(photo, { ...photo, mask: "cut.png" }), false);
	});
});

describe("fillMark on a photo with a window", () => {
	// A 28px bar puts the photo from 228 to 628 on the canvas.
	const framed = {
		...photo,
		chrome: { style: "macos", theme: "light" } as const,
	};

	test("takes a stroke into the pixels under it", () => {
		const { stroke } = markAt([500, 428, 600, 428], framed);
		assert.deepEqual(stroke.points, [0, 0, 50, 0]);
	});

	test("knows where the photo ends below the bar", () => {
		assert.equal(fillMark(framed, brush([500, 200])), null);
		assert.ok(fillMark(framed, brush([500, 640])));
	});
});
