/// <reference types="node" />
import assert from "node:assert/strict";
import { beforeAll, describe, test } from "@jest/globals";
import {
	AlphaType,
	ColorType,
	drawAsPicture,
	type SkImage,
	Skia,
} from "react-native-skia";
import {
	layerBounds,
	layerVisualBounds,
} from "../../canvas/selection/layerBounds";
import {
	createBlankDocument,
	type EditorDocument,
} from "../../document/document";
import { documentFromSelection } from "../../document/selectionDocument";
import { createImageLayer } from "../../layers/image/image";
import type { Layer } from "../../layers/layer";
import { transformLayer } from "../../layers/layerEdits";
import { createLoupeLayer } from "../../layers/loupe/loupe";
import {
	createMaskedRedaction,
	createRedactionBox,
	createRedactionStrokes,
	type RedactionEffect,
	type RedactionLayer,
} from "../../layers/redaction/redaction";
import { crispShadow } from "../../layers/shadow";
import { createShapeLayer } from "../../layers/shape/shape";
import { DocumentRenderScene } from "../DocumentRenderScene";

const WIDTH = 360;
const HEIGHT = 200;
const STRIPE = 4;
const SECRET = { x: 40, y: 40, width: 40, height: 40 };
const COVER = { x: 30, y: 30, width: 60, height: 60 };
const LENS = { x: 200, y: 50, width: 100, height: 100 };

function makeImage(
	size: number,
	colorAt: (x: number) => [number, number, number],
): SkImage {
	const pixels = new Uint8Array(size * size * 4);
	for (let i = 0; i < size * size; i++) {
		pixels.set([...colorAt(i % size), 255], i * 4);
	}
	const image = Skia.Image.MakeRaster(
		{
			width: size,
			height: size,
			colorType: ColorType.RGBA_8888,
			alphaType: AlphaType.Unpremul,
		},
		Skia.Data.fromBytes(pixels),
		size * 4,
	);
	assert.ok(image);
	return image;
}

const canvas = createBlankDocument(WIDTH, HEIGHT, "#FFFFFF");
const placed = createImageLayer(
	canvas,
	"secret",
	SECRET.width,
	SECRET.height,
	true,
);
const secret = {
	...placed,
	transform: { ...placed.transform, x: 60, y: 60, scaleX: 1, scaleY: 1 },
};

const effects: RedactionEffect[] = [
	{ type: "solid", color: "#000000" },
	{ type: "blur", radius: 12 },
	{ type: "pixelate", size: 24 },
];
const kinds: Record<
	RedactionLayer["shape"],
	(effect: RedactionEffect) => RedactionLayer
> = {
	box: (effect) => createRedactionBox(COVER, effect),
	strokes: (effect) =>
		createRedactionStrokes(
			{ type: "pen", points: [35, 60, 85, 60], width: COVER.height },
			effect,
		),
	mask: (effect) =>
		createMaskedRedaction(
			secret,
			"mask",
			{ x: -10, y: -10, width: COVER.width, height: COVER.height },
			effect,
		),
};
const cases = Object.entries(kinds).flatMap(([shape, create]) =>
	effects.map((effect) => ({ shape, type: effect.type, create, effect })),
);

// Reads the lens alone, from a render of the whole document.
async function drawLens(layers: Layer[]): Promise<Uint8Array> {
	const images = new Map([
		[
			"secret",
			makeImage(SECRET.width, (x) =>
				Math.floor(x / STRIPE) % 2 === 0 ? [255, 0, 0] : [255, 255, 255],
			),
		],
		["mask", makeImage(COVER.width, () => [255, 255, 255])],
	]);
	const document: EditorDocument = { ...canvas, layers };
	const picture = await drawAsPicture(
		<DocumentRenderScene document={document} images={images} />,
	);
	const surface = Skia.Surface.MakeOffscreen(WIDTH, HEIGHT);
	assert.ok(surface);
	surface.getCanvas().drawPicture(picture);
	surface.flush();
	const pixels = await surface.makeImageSnapshot().readPixels(LENS.x, LENS.y, {
		width: LENS.width,
		height: LENS.height,
		colorType: ColorType.RGBA_8888,
		alphaType: AlphaType.Unpremul,
	});
	assert.ok(pixels instanceof Uint8Array);
	return pixels;
}

function showsSecret(pixels: Uint8Array): boolean {
	for (let i = 0; i < pixels.length; i += 4) {
		if (pixels[i] - pixels[i + 1] > 200) return true;
	}
	return false;
}

describe.each([
	{ name: "with a shadow", shadow: crispShadow() },
	{ name: "without a shadow", shadow: null },
])("a loupe $name", ({ shadow }) => {
	// `drawAsPicture` renders through Skia's own reconciler, outside any `act`.
	beforeAll(() => {
		Object.assign(global, { IS_REACT_ACT_ENVIRONMENT: false });
	});

	const loupe = createLoupeLayer(LENS, {
		source: { x: 60 - 250, y: 60 - 100 },
		borderColor: "#00FF00",
		shadow,
	});

	test("magnifies what isn't redacted", async () => {
		assert.ok(showsSecret(await drawLens([secret, loupe])));
	});

	test.each(cases)(
		"hides what a $type $shape redaction above it hides",
		async ({ create, effect }) => {
			const redaction = create(effect);
			const above = await drawLens([secret, loupe, redaction]);
			assert.ok(!showsSecret(above));
			const below = await drawLens([secret, redaction, loupe]);
			assert.ok(Buffer.from(above).equals(Buffer.from(below)));
		},
	);

	test("still magnifies and stays hidden by redactions above it after rotation and pinch", async () => {
		const startDoc: EditorDocument = { ...canvas, layers: [secret, loupe] };
		const transformedDoc = transformLayer(
			startDoc,
			loupe.id,
			{
				...loupe.transform,
				scaleX: 1.35,
				scaleY: 1.35,
				rotation: Math.PI / 5,
			},
			layerBounds,
		);
		const turnedLoupe = transformedDoc.layers[1];
		assert.ok(showsSecret(await drawLens([secret, turnedLoupe])));
		for (const { create, effect } of cases) {
			const redaction = create(effect);
			assert.ok(!showsSecret(await drawLens([secret, turnedLoupe, redaction])));
		}
	});
});

// The crop cut the canvas at its right edge, and the image is just past it.
test.each([
	{ name: "the photo", locked: true, shown: false },
	{ name: "a placed image", locked: false, shown: true },
])(
	"a loupe at the canvas's edge matches the editor for $name",
	async ({ locked, shown }) => {
		Object.assign(global, { IS_REACT_ACT_ENVIRONMENT: false });
		const pastEdge = {
			...secret,
			locked,
			transform: { ...secret.transform, x: WIDTH + SECRET.width / 2, y: 100 },
		};
		const loupe = createLoupeLayer(LENS, { source: { x: WIDTH - 250, y: 0 } });
		assert.equal(showsSecret(await drawLens([pastEdge, loupe])), shown);
	},
);

describe("documentFromSelection rendered with overlapping redactions", () => {
	beforeAll(() => {
		Object.assign(global, { IS_REACT_ACT_ENVIRONMENT: false });
	});

	async function drawSelection(
		document: EditorDocument,
		selectedIds: readonly string[],
	) {
		const selection = documentFromSelection(
			document,
			selectedIds,
			layerVisualBounds,
		);
		assert.ok(selection);
		const images = new Map([
			[
				"secret",
				makeImage(SECRET.width, (x) =>
					Math.floor(x / STRIPE) % 2 === 0 ? [255, 0, 0] : [255, 255, 255],
				),
			],
			["mask", makeImage(COVER.width, () => [255, 255, 255])],
		]);
		const picture = await drawAsPicture(
			<DocumentRenderScene document={selection} images={images} />,
		);
		const surface = Skia.Surface.MakeOffscreen(
			selection.width,
			selection.height,
		);
		assert.ok(surface);
		surface.getCanvas().drawPicture(picture);
		surface.flush();
		const pixels = await surface.makeImageSnapshot().readPixels(0, 0, {
			width: selection.width,
			height: selection.height,
			colorType: ColorType.RGBA_8888,
			alphaType: AlphaType.Unpremul,
		});
		assert.ok(pixels instanceof Uint8Array);
		return { selection, pixels };
	}

	function showsBlue(pixels: Uint8Array): boolean {
		for (let i = 0; i < pixels.length; i += 4) {
			if (pixels[i + 2] - pixels[i] > 180) return true;
		}
		return false;
	}

	test.each(cases)(
		"hides secret under $type $shape redaction without leaking intermediate layer or growing size",
		async ({ create, effect }) => {
			const intermediate = createShapeLayer(
				"rectangle",
				{ x: 60, y: 60, width: 30, height: 30, rotation: 0 },
				{ color: "#0000FF", strokeWidth: 4, fillMode: "filled" },
			);
			const redaction = create(effect);
			const document: EditorDocument = {
				...canvas,
				layers: [secret, intermediate, redaction],
			};
			const { selection, pixels } = await drawSelection(document, [secret.id]);
			assert.equal(selection.width, SECRET.width);
			assert.equal(selection.height, SECRET.height);
			assert.ok(!showsSecret(pixels), "redacted secret leaked");
			assert.ok(!showsBlue(pixels), "unselected intermediate layer leaked");
		},
	);

	test("hides secret inside a selected loupe when covered by a redaction above it", async () => {
		const loupe = createLoupeLayer(LENS, {
			source: { x: 60 - 250, y: 60 - 100 },
			borderColor: "#00FF00",
			shadow: null,
		});
		const redaction = createRedactionBox(COVER, { type: "blur", radius: 12 });
		const document: EditorDocument = {
			...canvas,
			layers: [secret, loupe, redaction],
		};
		const { pixels } = await drawSelection(document, [secret.id, loupe.id]);
		assert.ok(!showsSecret(pixels));
	});
});

describe("a loupe magnifying a redacted canvas edge", () => {
	beforeAll(() => {
		Object.assign(global, { IS_REACT_ACT_ENVIRONMENT: false });
	});

	const filterCases = cases.filter(({ effect }) => effect.type !== "solid");

	test.each(filterCases)(
		"clamps at the canvas edge instead of sampling behind the lens or outside the canvas: $type $shape",
		async ({ create, effect }) => {
			// Blue rectangle behind the loupe lens, and bright green unlocked shape
			// just past the right canvas edge. Neither may tint the magnified canvas
			// edge inside the lens.
			const behindLens = createShapeLayer(
				"rectangle",
				{ x: 250, y: 100, width: 140, height: 140, rotation: 0 },
				{ color: "#0000FF", strokeWidth: 2, fillMode: "filled" },
			);
			const outsideGreen = createShapeLayer(
				"rectangle",
				{ x: WIDTH + 16, y: 60, width: 32, height: 120, rotation: 0 },
				{ color: "#00FF00", strokeWidth: 2, fillMode: "filled" },
			);
			const edgeRed = createShapeLayer(
				"rectangle",
				{ x: WIDTH - 20, y: 60, width: 32, height: 120, rotation: 0 },
				{ color: "#FF0000", strokeWidth: 2, fillMode: "filled" },
			);
			const base = create(effect);
			const redaction: RedactionLayer = {
				...base,
				transform: { ...base.transform, x: WIDTH - 10, y: 60 },
			};
			// Source sits right at the right edge (x = WIDTH - 12, y = 48).
			const loupe = createLoupeLayer(LENS, {
				source: { x: WIDTH - 12 - 250, y: 48 - 100 },
				zoom: 2,
				connector: false,
				borderColor: "#FFFFFF",
				shadow: null,
			});
			const clean = await drawLens([edgeRed, redaction, loupe]);
			const polluted = await drawLens([
				edgeRed,
				behindLens,
				outsideGreen,
				redaction,
				loupe,
			]);
			// Compare the left half of the lens (which shows the inside of the canvas
			// right up to x = WIDTH - 1).
			let maxDiff = 0;
			for (let y = 20; y < 80; y++) {
				for (let x = 10; x < 68; x++) {
					const i = (y * LENS.width + x) * 4;
					const diff = Math.max(
						Math.abs(clean[i] - polluted[i]),
						Math.abs(clean[i + 1] - polluted[i + 1]),
						Math.abs(clean[i + 2] - polluted[i + 2]),
					);
					if (diff > maxDiff) maxDiff = diff;
				}
			}
			assert.ok(
				maxDiff <= 2,
				`loupe edge differed by ${maxDiff} with outside/behind-lens colors`,
			);
		},
	);
});
