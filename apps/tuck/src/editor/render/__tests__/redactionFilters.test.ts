/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	AlphaType,
	ClipOp,
	ColorType,
	type SkCanvas,
	type SkImageFilter,
	Skia,
	TileMode,
} from "react-native-skia";
import type { Transform } from "../../document/geometry";
import { identityTransform } from "../../layers/base";
import type { Layer } from "../../layers/layer";
import { createLoupeLayer } from "../../layers/loupe/loupe";
import {
	createRedactionBox,
	type RedactionEffect,
} from "../../layers/redaction/redaction";
import {
	backdropReads,
	type FilterEffect,
	redactionFilter,
	redactionReach,
} from "../redactionFilters";
import {
	maskMarks,
	recordLayerStrokes,
	recordMaskedRedaction,
} from "../redactionPictures";

const SIZE = 160;
const STRIPE = 4;

async function render(
	drawContent: (canvas: SkCanvas) => void,
	filter: SkImageFilter | null,
): Promise<Uint8Array> {
	const surface = Skia.Surface.MakeRaster(SIZE, SIZE);
	assert.ok(surface);
	const canvas = surface.getCanvas();
	drawContent(canvas);
	if (filter) {
		canvas.saveLayer(undefined, null, filter);
		canvas.restore();
	}
	const pixels = await surface.makeImageSnapshot().readPixels(0, 0, {
		width: SIZE,
		height: SIZE,
		colorType: ColorType.RGBA_8888,
		alphaType: AlphaType.Unpremul,
	});
	assert.ok(pixels instanceof Uint8Array);
	return pixels;
}

function stripes(first: string, second: string | null, left = 0) {
	return (canvas: SkCanvas) => {
		const paint = Skia.Paint();
		for (let x = left; x < SIZE; x += STRIPE) {
			const color = (x / STRIPE) % 2 === 0 ? first : second;
			if (!color) continue;
			paint.setColor(Skia.Color(color));
			canvas.drawRect(Skia.XYWHRect(x, 0, STRIPE, SIZE), paint);
		}
	};
}

// The most a channel changes from one stripe to the next, which is what makes
// them readable.
function contrast(pixels: Uint8Array, from: number, to: number): number {
	const row = (SIZE / 2) * SIZE;
	let most = 0;
	for (let x = from; x + STRIPE < to; x++) {
		for (let channel = 0; channel < 4; channel++) {
			const here = pixels[(row + x) * 4 + channel];
			const next = pixels[(row + x + STRIPE) * 4 + channel];
			most = Math.max(most, Math.abs(here - next));
		}
	}
	return most;
}

const effects: FilterEffect[] = [
	{ type: "blur", radius: 12 },
	{ type: "pixelate", size: 32 },
];

describe.each(effects)("redactionFilter with $type", (effect) => {
	const filter = () => redactionFilter(effect, identityTransform);

	test("hides see-through content", async () => {
		const content = stripes("rgba(0,0,0,0.5)", "rgba(255,255,255,0.5)");
		assert.equal(contrast(await render(content, null), 0, SIZE), 255);
		// Away from the canvas's edges, where a stripe is cut from the average.
		const pixels = await render(content, filter());
		assert.ok(contrast(pixels, 40, 120) <= 16);
	});

	test("hides the shape of content on an empty canvas", async () => {
		const pixels = await render(stripes("red", null), filter());
		assert.ok(contrast(pixels, 0, SIZE) <= 2);
	});

	test("hides content beside an empty area", async () => {
		const left = SIZE / 2;
		const pixels = await render(stripes("black", "white", left), filter());
		// Two flat pixelated squares meet in here, a step of their own.
		assert.ok(contrast(pixels, left, 120) <= 24);
	});

	test("leaves an empty canvas empty", async () => {
		const pixels = await render(() => {}, filter());
		assert.ok(pixels.every((value) => value === 0));
	});
});

test("a blur over opaque content is a plain blur", async () => {
	const content = stripes("black", "white");
	const plain = Skia.ImageFilter.MakeBlur(3, 3, TileMode.Clamp, null);
	const blur = redactionFilter({ type: "blur", radius: 3 }, identityTransform);
	assert.deepEqual(await render(content, blur), await render(content, plain));
});

describe("a blur on a stretched layer", () => {
	const effect: FilterEffect = { type: "blur", radius: 3 };
	const half = 40;
	// Past the layer's box, so its edges are inside what's measured.
	const stroke = {
		type: "pen" as const,
		width: half * 2,
		points: [-half, 0, half, 0],
	};
	const marks = maskMarks([stroke]);
	const strokesBox = { halfWidth: half * 2, halfHeight: half };

	const transforms: [string, Transform][] = [
		["wide", { ...identityTransform, scaleX: 0.8, scaleY: 0.4 }],
		["tall", { ...identityTransform, scaleX: 0.4, scaleY: 0.8 }],
		[
			"wide and turned",
			{ ...identityTransform, rotation: 0.6, scaleX: 2, scaleY: 0.5 },
		],
	];

	// Lines that run across the canvas, or down it.
	const lines = (across: boolean) => (canvas: SkCanvas) => {
		if (across) {
			canvas.translate(SIZE, 0);
			canvas.rotate(90, 0, 0);
		}
		stripes("black", "white")(canvas);
	};

	function onLayer(
		transform: Transform,
		across: boolean,
		draw: (canvas: SkCanvas) => void,
	) {
		return (canvas: SkCanvas) => {
			canvas.save();
			lines(across)(canvas);
			canvas.restore();
			canvas.translate(SIZE / 2, SIZE / 2);
			canvas.rotate((transform.rotation * 180) / Math.PI, 0, 0);
			canvas.scale(transform.scaleX, transform.scaleY);
			draw(canvas);
		};
	}

	// The contrast left at the canvas's center, across the lines.
	async function left(
		transform: Transform,
		across: boolean,
		draw: (canvas: SkCanvas) => void,
	) {
		const pixels = await render(onLayer(transform, across, draw), null);
		let most = 0;
		for (let at = SIZE / 2 - STRIPE; at < SIZE / 2; at++) {
			const offset = (along: number) =>
				(across ? along * SIZE + SIZE / 2 : (SIZE / 2) * SIZE + along) * 4;
			most = Math.max(
				most,
				Math.abs(pixels[offset(at)] - pixels[offset(at + STRIPE)]),
			);
		}
		return most;
	}

	const shapes: [string, (transform: Transform) => (c: SkCanvas) => void][] = [
		[
			"box",
			(transform) => (canvas) => {
				canvas.clipRect(
					Skia.XYWHRect(-half, -half, half * 2, half * 2),
					ClipOp.Intersect,
					true,
				);
				canvas.saveLayer(undefined, null, redactionFilter(effect, transform));
				canvas.restore();
			},
		],
		[
			"strokes",
			(transform) => (canvas) =>
				canvas.drawPicture(
					recordLayerStrokes(effect, marks, strokesBox, transform),
				),
		],
		[
			"mask",
			(transform) => {
				const mask = Skia.Surface.MakeRaster(8, 8);
				assert.ok(mask);
				mask.getCanvas().drawColor(Skia.Color("white"));
				const picture = recordMaskedRedaction(
					effect,
					mask.makeImageSnapshot(),
					{ width: half * 2, height: half * 2 },
					transform,
				);
				return (canvas) => canvas.drawPicture(picture);
			},
		],
	];

	describe.each(shapes)("%s", (_, shape) => {
		test.each(transforms)("hides as much when %s", async (_, transform) => {
			const unstretched = await left(
				identityTransform,
				false,
				shape(identityTransform),
			);
			assert.ok(unstretched <= 40, `${unstretched} shows`);
			for (const across of [false, true]) {
				const stretched = await left(transform, across, shape(transform));
				assert.ok(stretched <= unstretched + 8, `${stretched} shows`);
			}
		});
	});
});

describe("redactionReach", () => {
	const area = { x: 0, y: 0, width: 100, height: 100 };
	const box = (effect: RedactionEffect, transform?: Partial<Transform>) => ({
		...createRedactionBox(area, effect),
		transform: { ...identityTransform, ...transform },
	});
	const blur = (transform?: Partial<Transform>) =>
		box({ type: "blur", radius: 10 }, transform);
	const pixelate = box({ type: "pixelate", size: 16 });
	const solid = box({ type: "solid", color: "#000000" });
	const loupe = createLoupeLayer(area, { zoom: 3 });
	const reaches = (layers: Layer[], expected: number) =>
		assert.ok(
			Math.abs(redactionReach(layers) - expected) < 1e-9,
			`${redactionReach(layers)} isn't ${expected}`,
		);

	test("is nothing where no redaction filters", () => {
		reaches([], 0);
		reaches([solid, loupe], 0);
		reaches([{ ...blur(), hidden: true }], 0);
	});

	test("is how far a blur or a pixelation reads", () => {
		reaches([blur()], 30);
		reaches([pixelate], 32);
	});

	test("stays in document pixels on a scaled layer", () => {
		reaches([blur({ scaleX: 4, scaleY: 4 })], 30);
		reaches([blur({ scaleX: 0.5, scaleY: 0.5 })], 30);
	});

	test("stretches with the longer axis of an unevenly scaled layer", () => {
		reaches([blur({ scaleX: 1, scaleY: 4 })], 120);
		reaches([blur({ scaleX: 4, scaleY: 1 })], 120);
	});

	test("covers a turned layer's corners", () => {
		reaches([blur({ rotation: Math.PI / 4 })], 30 * Math.SQRT2);
	});

	test("adds up stacked redactions", () => {
		reaches([blur(), pixelate, solid], 62);
	});

	test("is magnified by a lens", () => {
		reaches([blur(), loupe], 90);
		reaches([blur(), { ...loupe, hidden: true }], 30);
	});

	test("adds what a redaction over a lens reads of it", () => {
		reaches([loupe, blur()], 120);
	});
});

describe("backdropReads", () => {
	const area = { x: 0, y: 0, width: 100, height: 100 };
	const blur = createRedactionBox(area, { type: "blur", radius: 10 });
	const pixelate = createRedactionBox(area, { type: "pixelate", size: 16 });
	const solid = createRedactionBox(area, { type: "solid", color: "#000000" });
	const loupe = createLoupeLayer(area, { zoom: 3 });

	test("counts the redactions that filter and show", () => {
		assert.equal(backdropReads([blur, pixelate, solid]), 2);
		assert.equal(backdropReads([blur, { ...pixelate, hidden: true }]), 1);
	});

	test("counts those in a lens again, above it and below", () => {
		assert.equal(backdropReads([blur, loupe, pixelate]), 4);
		assert.equal(backdropReads([blur, loupe, loupe]), 3);
		assert.equal(backdropReads([blur, { ...loupe, hidden: true }]), 1);
	});
});
