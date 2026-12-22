/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { createDocumentFromImage } from "../../../document/document";
import { toDocumentSpace } from "../../../document/geometry";
import type { ImageLayer } from "../image";
import { imagePixelToLocal, isImageLayer } from "../image";
import {
	addMaskStroke,
	canDrawCut,
	imagePointAt,
	imageRectAt,
	isCutOut,
	removalOf,
	selectsNothing,
	withInvertedCut,
	withMask,
} from "../mask";

const photo = () =>
	createDocumentFromImage("file:///photo.jpg", 4000, 3000, true)
		.layers[0] as ImageLayer;

describe("withMask", () => {
	test("sets a mask, and leaves the layer be when it's the same", () => {
		const cut = withMask(photo(), "file:///mask.png");
		assert.equal(cut.mask, "file:///mask.png");
		assert.equal(withMask(cut, "file:///mask.png"), cut);
	});

	test("takes the mask back off, leaving no trace of it", () => {
		const layer = photo();
		assert.equal(withMask(layer, null), layer);
		const restored = withMask(withMask(layer, "file:///mask.png"), null);
		assert.equal("mask" in restored, false);
		assert.deepEqual(restored, layer);
	});

	test("drops strokes that refined the cut before", () => {
		const refined = addMaskStroke(withMask(photo(), "file:///a.png"), {
			type: "eraser",
			width: 10,
			points: [2000, 1500],
		});
		const recut = withMask(refined, "file:///a.png");
		assert.equal(recut.mask, "file:///a.png");
		assert.equal("maskStrokes" in recut, false);
		assert.deepEqual(withMask(refined, null), photo());
	});

	test("keeps the strokes when asked, for a mask grown from the old one", () => {
		const refined = addMaskStroke(withMask(photo(), "file:///a.png"), {
			type: "eraser",
			width: 10,
			points: [2000, 1500],
		});
		const grown = withMask(refined, "file:///b.png", { keepStrokes: true });
		assert.equal(grown.mask, "file:///b.png");
		assert.deepEqual(grown.maskStrokes, refined.maskStrokes);
		assert.equal(
			withMask(refined, "file:///a.png", { keepStrokes: true }),
			refined,
		);
		assert.equal(
			"maskStrokes" in
				withMask(photo(), "file:///b.png", {
					keepStrokes: true,
				}),
			false,
		);
	});
});

describe("withInvertedCut", () => {
	test("takes the inverted mask, and paints every stroke the other way", () => {
		const erased = addMaskStroke(withMask(photo(), "file:///a.png"), {
			type: "eraser",
			width: 10,
			feather: 2,
			points: [2000, 1500],
		});
		const refined = addMaskStroke(erased, {
			type: "pen",
			width: 20,
			points: [2100, 1500],
		});
		const inverted = withInvertedCut(refined, "file:///b.png");
		assert.equal(inverted.mask, "file:///b.png");
		assert.deepEqual(
			inverted.maskStrokes,
			refined.maskStrokes?.map((stroke) => ({
				...stroke,
				type: stroke.type === "pen" ? "eraser" : "pen",
			})),
		);
		assert.equal(inverted.maskStrokes?.[0].feather, 2);
		assert.deepEqual(
			withInvertedCut(inverted, "file:///a.png").maskStrokes,
			refined.maskStrokes,
		);
	});

	test("gives a cut made only by hand its mask", () => {
		const erased = addMaskStroke(photo(), {
			type: "eraser",
			width: 10,
			points: [2000, 1500],
		});
		const inverted = withInvertedCut(erased, "file:///black.png");
		assert.equal(inverted.mask, "file:///black.png");
		assert.equal(inverted.maskStrokes?.[0].type, "pen");
	});

	test("adds no strokes to a cut without them", () => {
		const inverted = withInvertedCut(
			withMask(photo(), "file:///a.png"),
			"file:///b.png",
		);
		assert.equal(inverted.mask, "file:///b.png");
		assert.equal("maskStrokes" in inverted, false);
	});
});

describe("addMaskStroke", () => {
	test("keeps a brush too fine to store on a photo scaled far up", () => {
		const layer = photo();
		const scaledUp = {
			...layer,
			transform: { ...layer.transform, scaleX: 4000, scaleY: 4000 },
		};
		const painted = addMaskStroke(scaledUp, {
			type: "eraser",
			width: 10,
			feather: 2,
			points: [2000, 1500],
		});
		assert.equal(painted.maskStrokes?.[0].width, 0.01);
		assert.equal(painted.maskStrokes?.[0].feather, 0.01);
		assert.equal(isImageLayer(painted), true);
	});

	test("paints in the image's own pixels, centered on its middle", () => {
		const layer = addMaskStroke(photo(), {
			type: "pen",
			width: 40,
			points: [2000, 1500, 2100, 1400],
		});
		assert.deepEqual(layer.maskStrokes, [
			{ type: "pen", width: 40, points: [0, 0, 100, -100] },
		]);
		assert.equal(isCutOut(layer), true);
	});

	test("paints a cropped, flipped, turned and scaled layer in full-image pixels", () => {
		const layer: ImageLayer = {
			...photo(),
			crop: { x: 0.1, y: 0.2, width: 0.5, height: 0.25 },
			flipped: true,
			flippedY: true,
			transform: {
				x: 300,
				y: 400,
				rotation: 0.6,
				scaleX: 1.5,
				scaleY: 2,
			},
		};
		const pixel = { x: 1200, y: 900 };
		const local = imagePixelToLocal(layer, pixel);
		const document = toDocumentSpace(layer.transform, local);
		const painted = addMaskStroke(layer, {
			type: "pen",
			width: 40,
			points: [document.x, document.y],
		});
		assert.deepEqual(painted.maskStrokes?.[0].points, [
			pixel.x - layer.width / 2,
			pixel.y - layer.height / 2,
		]);
		const fraction = imagePointAt(layer, document);
		const close = (actual: number, expected: number) =>
			assert.ok(Math.abs(actual - expected) < 1e-9, `${actual}`);
		assert.ok(fraction);
		close(fraction.x, pixel.x / layer.width);
		close(fraction.y, pixel.y / layer.height);
	});

	test("scales a feather with the width, and leaves a hard edge without", () => {
		const layer: ImageLayer = {
			...photo(),
			transform: { ...photo().transform, scaleX: 2, scaleY: 2 },
		};
		const [soft] =
			addMaskStroke(layer, {
				type: "pen",
				width: 40,
				feather: 6,
				points: [0, 0],
			}).maskStrokes ?? [];
		assert.equal(soft.width, 20);
		assert.equal(soft.feather, 3);
		const [hard] =
			addMaskStroke(layer, { type: "pen", width: 40, points: [0, 0] })
				.maskStrokes ?? [];
		assert.equal("feather" in hard, false);
	});

	test("follows the layer however it's placed, and flipped", () => {
		const layer: ImageLayer = {
			...photo(),
			flipped: true,
			transform: {
				x: 100,
				y: 200,
				rotation: Math.PI / 2,
				scaleX: 2,
				scaleY: 2,
			},
		};
		// Turned a quarter, a step right on the canvas is a step up the image;
		// flipped, a step left in it.
		const painted = addMaskStroke(layer, {
			type: "eraser",
			width: 40,
			points: [100, 200, 120, 200],
		});
		assert.deepEqual(painted.maskStrokes, [
			{ type: "eraser", width: 20, points: [0, 0, 0, -10] },
		]);
		const more = addMaskStroke(painted, {
			type: "pen",
			width: 40,
			points: [100, 220],
		});
		assert.equal(more.maskStrokes?.length, 2);
		assert.deepEqual(more.maskStrokes?.[1].points, [-10, 0]);
	});
});

describe("imagePointAt", () => {
	test("is a fraction of the image, from its top left, or null off it", () => {
		const layer = photo();
		assert.deepEqual(imagePointAt(layer, { x: 1000, y: 2250 }), {
			x: 0.25,
			y: 0.75,
		});
		assert.equal(imagePointAt(layer, { x: -10, y: 100 }), null);
	});

	test("follows a turned, scaled, flipped layer", () => {
		const layer: ImageLayer = {
			...photo(),
			flipped: true,
			transform: { x: 0, y: 0, rotation: Math.PI, scaleX: 0.5, scaleY: 0.5 },
		};
		// Turned half around, its top left is at the bottom right, and flipped,
		// at the bottom left.
		const point = imagePointAt(layer, { x: -999, y: 749 });
		assert.ok(point && point.x < 0.001 && point.y < 0.001, String(point));
	});
});

describe("imageRectAt", () => {
	// The photo is 4000 by 3000, filling the document.
	test("is a fraction of the image, from its top left", () => {
		assert.deepEqual(
			imageRectAt(photo(), { x: 1000, y: 750, width: 2000, height: 750 }),
			{ x: 0.25, y: 0.25, width: 0.5, height: 0.25 },
		);
	});

	test("follows a turned, flipped layer", () => {
		const turned: ImageLayer = {
			...photo(),
			transform: { x: 0, y: 0, rotation: Math.PI, scaleX: 1, scaleY: 1 },
		};
		const box = { x: -2000, y: -1500, width: 1000, height: 750 };
		const near = (rect: ReturnType<typeof imageRectAt>, x: number, y: number) =>
			rect !== null &&
			Math.abs(rect.x - x) < 1e-9 &&
			Math.abs(rect.y - y) < 1e-9 &&
			Math.abs(rect.width - 0.25) < 1e-9 &&
			Math.abs(rect.height - 0.25) < 1e-9;
		// Turned half around, the document's top left is the image's bottom
		// right, and flipped as well, its bottom left.
		const onTurned = imageRectAt(turned, box);
		assert.ok(near(onTurned, 0.75, 0.75), JSON.stringify(onTurned));
		const onFlipped = imageRectAt({ ...turned, flipped: true }, box);
		assert.ok(near(onFlipped, 0, 0.75), JSON.stringify(onFlipped));
	});

	test("takes the bounds of a box on a quarter-turned layer", () => {
		const turned: ImageLayer = {
			...photo(),
			transform: { x: 0, y: 0, rotation: Math.PI / 4, scaleX: 1, scaleY: 1 },
		};
		const rect = imageRectAt(turned, {
			x: -100,
			y: -100,
			width: 200,
			height: 200,
		});
		// A square's corners turned 45° reach its diagonal's half each way.
		const half = Math.SQRT2 * 100;
		assert.ok(rect, "on the image");
		assert.ok(Math.abs(rect.width * 4000 - 2 * half) < 1e-6);
		assert.ok(Math.abs(rect.height * 3000 - 2 * half) < 1e-6);
	});

	test("clips to the image, or is null off it", () => {
		assert.deepEqual(
			imageRectAt(photo(), { x: 3000, y: 1500, width: 5000, height: 5000 }),
			{ x: 0.75, y: 0.5, width: 0.25, height: 0.5 },
		);
		assert.equal(
			imageRectAt(photo(), { x: 4500, y: 0, width: 100, height: 100 }),
			null,
		);
	});
});

describe("canDrawCut", () => {
	test("an uncut image draws without a mask", () => {
		assert.equal(canDrawCut(photo(), false, false), true);
	});

	test("a cut-out draws only with its mask, or as a selection", () => {
		const cut = withMask(photo(), "file:///a.png");
		assert.equal(canDrawCut(cut, false, false), false);
		assert.equal(canDrawCut(cut, true, false), true);
		assert.equal(canDrawCut(cut, false, true), true);
	});
});

describe("isCutOut", () => {
	test("is cut by a mask, by strokes, or by both", () => {
		const layer = photo();
		assert.equal(isCutOut(layer), false);
		assert.equal(isCutOut(withMask(layer, "file:///a.png")), true);
	});
});

describe("selectsNothing", () => {
	const empty = "file:///empty.png";
	const stroke = { width: 10, points: [0, 0, 5, 5] };

	test("an uncut image, or the empty mask, selects nothing", () => {
		assert.equal(selectsNothing(photo(), empty), true);
		assert.equal(selectsNothing(withMask(photo(), empty), empty), true);
	});

	test("an eraser on the empty mask still selects nothing, and a pen selects", () => {
		const blank = withMask(photo(), empty);
		const erased = {
			...blank,
			maskStrokes: [{ ...stroke, type: "eraser" as const }],
		};
		assert.equal(selectsNothing(erased, empty), true);
		const painted = {
			...blank,
			maskStrokes: [{ ...stroke, type: "pen" as const }],
		};
		assert.equal(selectsNothing(painted, empty), false);
	});

	test("any other cut selects, even before the empty mask is made", () => {
		const cut = withMask(photo(), "file:///subject.png");
		assert.equal(selectsNothing(cut, empty), false);
		assert.equal(selectsNothing(cut, null), false);
	});
});

describe("removalOf", () => {
	const empty = "file:///empty.png";
	const selection = withMask(photo(), "file:///selection.png");

	test("takes the selection out of the whole of an uncut image", () => {
		assert.deepEqual(removalOf(photo(), selection, empty), {
			from: null,
			selection,
		});
	});

	test("takes the selection out of the cut the image had", () => {
		const before = withMask(photo(), "file:///cut.png");
		assert.deepEqual(removalOf(before, selection, empty), {
			from: before,
			selection,
		});
	});

	test("removes nothing when nothing is selected", () => {
		const before = withMask(photo(), "file:///cut.png");
		assert.equal(removalOf(before, withMask(photo(), empty), empty), null);
		assert.equal(removalOf(before, photo(), empty), null);
	});
});
