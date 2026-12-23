/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { neutralAdjustments } from "../../layers/image/adjustments";
import {
	createImageLayer,
	type ImageLayer,
	imagePixelToLocal,
	withAdjustments,
	withImageCrop,
	withImageStyle,
} from "../../layers/image/image";
import { withMask } from "../../layers/image/mask";
import { replaceImage } from "../../layers/image/photoSlots";
import { softShadow } from "../../layers/shadow";
import { createTextLayer } from "../../layers/text/text";
import { GRADIENT_PRESETS } from "../background";
import {
	addLayerOnTop,
	createBlankDocument,
	createDocumentFromImage,
	createLayerGroup,
	type EditorDocument,
	hasEdits,
	hasTransparency,
	hidesSolidly,
	originalCompareDocument,
	replaceLayer,
	withLayers,
} from "../document";
import { applyCanvasFrame } from "../documentEdits";
import { toDocumentSpace } from "../geometry";

const landscape = () =>
	createDocumentFromImage("file:///photo.jpg", 4000, 3000, true);

const addedPhoto = () =>
	createImageLayer(
		{ width: 1080, height: 1080 },
		"file:///added.jpg",
		400,
		300,
		true,
	);

describe("createDocumentFromImage", () => {
	test("is sized to the photo, with the photo as its only layer", () => {
		const document = landscape();
		assert.equal(document.width, 4000);
		assert.equal(document.height, 3000);
		assert.equal(document.layers.length, 1);
		assert.equal(document.layers[0].type, "image");
		assert.equal(document.layers[0].hidden, false);
		assert.equal(document.background, null);
	});

	test("locks the photo, and leaves new text unlocked", () => {
		const document = landscape();
		assert.equal(document.layers[0].locked, true);
		assert.equal(createTextLayer(document, "x").locked, false);
	});

	test("centers the photo's transform, so it covers the document", () => {
		const { transform } = landscape().layers[0];
		assert.deepEqual(transform, {
			x: 2000,
			y: 1500,
			scaleX: 1,
			scaleY: 1,
			rotation: 0,
		});
	});
});

describe("createBlankDocument", () => {
	test("is an empty canvas of the given size and fill", () => {
		assert.deepEqual(createBlankDocument(1080, 1920, "#FFFFFF"), {
			width: 1080,
			height: 1920,
			background: "#FFFFFF",
			layers: [],
			groups: [],
		});
	});
});

describe("hasEdits", () => {
	test("is false for the photo alone and true once a layer is added", () => {
		const document = landscape();
		assert.equal(hasEdits(document), false);
		document.layers.push(createTextLayer(document, "TOP TEXT"));
		assert.equal(hasEdits(document), true);
	});

	test("counts each edit to the photo or its canvas", () => {
		const photo = (document: EditorDocument) =>
			document.layers[0] as ImageLayer;
		const edits: ((document: EditorDocument) => void)[] = [
			(document) => {
				document.width = 3000;
			},
			(document) => {
				photo(document).transform.rotation = 0.1;
			},
			(document) => {
				photo(document).flipped = true;
			},
			(document) => {
				document.background = "#FFFFFF";
			},
			(document) => {
				document.background = GRADIENT_PRESETS[3].background;
			},
			(document) => {
				document.layers[0] = withAdjustments(photo(document), {
					...neutralAdjustments,
					brightness: 0.2,
				});
			},
			(document) => {
				document.layers[0] = withMask(photo(document), "file:///mask.png");
			},
			(document) => {
				photo(document).fills = [
					{ uri: "file:///fill.png", x: 0, y: 0, width: 10, height: 10 },
				];
			},
			(document) => {
				document.layers[0] = withImageStyle(photo(document), {
					cornerRadius: 32,
				});
			},
			(document) => {
				document.layers[0] = withImageStyle(photo(document), {
					borderColor: "#FFFFFF",
					borderWidth: 12,
				});
			},
			(document) => {
				document.layers[0] = withImageStyle(photo(document), {
					shadow: softShadow(),
				});
			},
			(document) => {
				document.layers[0] = withImageStyle(photo(document), {
					chrome: { style: "macos", theme: "light" },
					cornerRadius: 0,
				});
			},
			(document) => {
				document.layers[0] = withImageStyle(photo(document), {
					shapeMask: "circle",
				});
			},
			(document) => {
				document.layers[0] = withImageCrop(
					photo(document),
					{ x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
					"pixels",
				);
			},
			(document) => {
				photo(document).blend = "screen";
			},
			(document) => {
				photo(document).opacity = 0.5;
			},
		];
		for (const edit of edits) {
			const document = landscape();
			edit(document);
			assert.equal(hasEdits(document), true);
		}
	});

	test("doesn't count unlocking the photo", () => {
		const document = landscape();
		document.layers[0].locked = false;
		assert.equal(hasEdits(document), false);
	});

	test("doesn't count an opacity put back to full", () => {
		const document = landscape();
		document.layers[0].opacity = 1;
		assert.equal(hasEdits(document), false);
		assert.equal(originalCompareDocument(document), null);
	});

	test("counts hiding the photo, but not deleting it", () => {
		const document = landscape();
		document.layers[0].hidden = true;
		assert.equal(hasEdits(document), true);
		document.layers = [];
		assert.equal(hasEdits(document), false);
	});

	test("is false for an empty canvas, whatever its fill", () => {
		const document = createBlankDocument(1080, 1080, "#000000");
		assert.equal(hasEdits(document), false);
		document.layers.push(createTextLayer(document, "HELLO"));
		assert.equal(hasEdits(document), true);
	});

	test("counts an added image, even on a transparent canvas its own size", () => {
		const document = createBlankDocument(1080, 1080, null);
		document.layers.push(createImageLayer(document, "a", 1080, 1080, true));
		assert.equal(hasEdits(document), true);
	});
});

describe("hasTransparency", () => {
	test("is false while the photo covers the canvas", () => {
		const document = landscape();
		assert.equal(hasTransparency(document), false);
		// A crop inside the photo, turned a quarter turn.
		document.width = 1000;
		document.height = 2000;
		document.layers[0].transform = {
			x: 500,
			y: 1000,
			scaleX: 1,
			scaleY: 1,
			rotation: Math.PI / 2,
		};
		assert.equal(hasTransparency(document), false);
	});

	test("is true where the canvas reaches past the photo, unless filled", () => {
		const document = landscape();
		document.height = 3600;
		assert.equal(hasTransparency(document), true);
		document.background = "#000000";
		assert.equal(hasTransparency(document), false);
	});

	test("is true with the photo hidden or gone, unless filled", () => {
		const document = landscape();
		document.layers[0].hidden = true;
		assert.equal(hasTransparency(document), true);
		assert.equal(hasTransparency(createBlankDocument(10, 10, null)), true);
		assert.equal(
			hasTransparency(createBlankDocument(10, 10, "#FFFFFF")),
			false,
		);
	});

	test("is true while only a see-through photo covers the canvas", () => {
		const document = landscape();
		document.layers[0].opacity = 0.5;
		assert.equal(hasTransparency(document), true);
		document.layers[0].opacity = 1;
		assert.equal(hasTransparency(document), false);
		document.layers[0].opacity = 0.5;
		document.background = "#FFFFFF";
		assert.equal(hasTransparency(document), false);
	});

	test("is true while only a cropped photo covers the canvas", () => {
		const document = landscape();
		document.layers[0] = withImageCrop(
			document.layers[0] as ImageLayer,
			{ x: 0.25, y: 0.25, width: 0.25, height: 0.25 },
			"pixels",
		);
		assert.equal(hasTransparency(document), true);
	});

	test("is true while only a cut-out photo covers the canvas", () => {
		const document = landscape();
		document.layers[0] = withMask(
			document.layers[0] as ImageLayer,
			"file:///mask.png",
		);
		assert.equal(hasTransparency(document), true);
	});

	test("is true while only a transparent image covers the canvas", () => {
		const document = landscape();
		const [photo] = document.layers;
		const cutout = { ...photo, id: "cutout", opaque: false };
		document.layers = [cutout];
		assert.equal(hasTransparency(document), true);
		document.layers = [photo, cutout];
		assert.equal(hasTransparency(document), false);
	});

	test("is false while any visible image covers the canvas", () => {
		const document = landscape();
		const [photo] = document.layers;
		const text = createTextLayer(document, "TOP");
		document.layers = [text, { ...photo, id: "copy" }, photo];
		document.layers[2].hidden = true;
		assert.equal(hasTransparency(document), false);
	});

	test("is true when a base image has rounded corners on a transparent canvas", () => {
		const document = landscape();
		document.layers[0] = withImageStyle(document.layers[0] as ImageLayer, {
			cornerRadius: 48,
		});
		assert.equal(hasTransparency(document), true);

		// A filled backdrop (solid or gradient) covers the rounded corners.
		document.background = "#FFFFFF";
		assert.equal(hasTransparency(document), false);
		document.background = GRADIENT_PRESETS[3].background;
		assert.equal(hasTransparency(document), false);
		assert.equal(
			hasTransparency(
				createBlankDocument(1080, 1080, GRADIENT_PRESETS[0].background),
			),
			false,
		);

		// Cropping well inside the rounded photo leaves all 4 canvas corners covered.
		document.background = null;
		document.width = 1000;
		document.height = 1000;
		document.layers[0].transform = {
			x: 500,
			y: 500,
			scaleX: 1,
			scaleY: 1,
			rotation: 0,
		};
		assert.equal(hasTransparency(document), false);
	});

	test("is true when only a blended base photo covers the canvas", () => {
		const document = landscape();
		document.layers[0] = {
			...(document.layers[0] as ImageLayer),
			blend: "screen",
		};
		assert.equal(hasTransparency(document), true);
		document.background = "#FFFFFF";
		assert.equal(hasTransparency(document), false);
	});

	test("is true when only an opaque base photo with a shape mask covers the canvas", () => {
		const masks = [
			"circle",
			"pill",
			"squircle",
			"diamond",
			"hexagon",
			"star",
		] as const;
		for (const shapeMask of masks) {
			const document = landscape();
			document.layers[0] = withImageStyle(document.layers[0] as ImageLayer, {
				shapeMask,
			});
			assert.equal(hasTransparency(document), true, shapeMask);
		}
	});

	test("accounts for chrome height when evaluating rounded corners", () => {
		const document = landscape();
		document.layers[0] = withImageStyle(document.layers[0] as ImageLayer, {
			cornerRadius: 32,
		});
		assert.equal(hasTransparency(document), true);
		document.layers[0] = withImageStyle(document.layers[0] as ImageLayer, {
			chrome: { style: "macos", theme: "light" },
		});
		// The 64px header grows the card to 3064px tall, so the canvas corners
		// at y = ±1500 land inside the card's 32px-rounded bounds.
		assert.equal(hasTransparency(document), false);
	});
});

describe("hidesSolidly", () => {
	const photo = () => landscape().layers[0] as ImageLayer;
	const corner = { x: 0, y: 0 };
	const middle = { x: 2000, y: 1500 };

	test("takes every point inside the card", () => {
		assert.equal(hidesSolidly(photo(), [corner, middle]), true);
		assert.equal(hidesSolidly(photo(), [middle, { x: 4001, y: 0 }]), false);
		const rounded = { ...photo(), cornerRadius: 48 };
		assert.equal(hidesSolidly(rounded, [middle]), true);
		assert.equal(hidesSolidly(rounded, [middle, corner]), false);
	});

	test("goes by a cropped photo's card, and leaves opacity to the caller", () => {
		const cropped = withImageCrop(
			photo(),
			{ x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
			"pixels",
		);
		assert.equal(hidesSolidly(cropped, [middle]), true);
		assert.equal(hidesSolidly(cropped, [corner]), false);
		assert.equal(hidesSolidly({ ...photo(), opacity: 0.5 }, [middle]), true);
	});
});

describe("originalCompareDocument", () => {
	test("is null on an empty canvas, whatever photos were added to it", () => {
		const blank = createBlankDocument(1080, 1080, "#FFFFFF");
		const one = addLayerOnTop(blank, addedPhoto());
		assert.equal(originalCompareDocument(one), null);
		assert.equal(
			originalCompareDocument(addLayerOnTop(one, addedPhoto())),
			null,
		);
	});

	test("is null once another photo is below the starting one", () => {
		const added = addLayerOnTop(landscape(), addedPhoto());
		assert.equal(originalCompareDocument(added)?.layers[0].id, "photo");
		const [start, extra] = added.layers;
		assert.equal(
			originalCompareDocument(withLayers(added, [extra, start])),
			null,
		);
	});

	test("is null once the starting photo is deleted", () => {
		const added = addLayerOnTop(
			addLayerOnTop(landscape(), addedPhoto()),
			addedPhoto(),
		);
		assert.equal(
			originalCompareDocument(withLayers(added, added.layers.slice(1))),
			null,
		);
	});

	test("knows the starting photo of a saved version 1 project", () => {
		const document = landscape();
		document.layers[0].id = "background";
		document.background = "#FFFFFF";
		assert.equal(originalCompareDocument(document)?.layers[0].id, "background");
	});

	test("still offers the starting photo after it's replaced", () => {
		const document = landscape();
		const replaced = replaceImage(document.layers[0] as ImageLayer, {
			uri: "file:///other.jpg",
			width: 800,
			height: 600,
			opaque: true,
		});
		const compare = originalCompareDocument(
			addLayerOnTop(
				replaceLayer(document, document.layers[0], replaced),
				createTextLayer(document, "Note"),
			),
		);
		assert.ok(compare);
		assert.equal((compare.layers[0] as ImageLayer).uri, "file:///other.jpg");
	});

	test("returns null when there is no base photo or no visible edits", () => {
		assert.equal(originalCompareDocument(landscape()), null);
		assert.equal(
			originalCompareDocument(createBlankDocument(1080, 1080, "#FFFFFF")),
			null,
		);

		const textOnly = createBlankDocument(1080, 1080, null);
		textOnly.layers.push(createTextLayer(textOnly, "Hello"));
		assert.equal(originalCompareDocument(textOnly), null);

		const stickerBase = landscape();
		(stickerBase.layers[0] as ImageLayer).sticker = true;
		stickerBase.layers.push(createTextLayer(stickerBase, "Over sticker"));
		assert.equal(originalCompareDocument(stickerBase), null);

		const hiddenExtra = landscape();
		const hiddenText = createTextLayer(hiddenExtra, "Hidden");
		hiddenText.hidden = true;
		hiddenExtra.layers.push(hiddenText);
		assert.equal(originalCompareDocument(hiddenExtra), null);
	});

	test("derives a single unedited base photo without mutating input or changing canvas size", () => {
		const document = landscape();
		document.width = 2000;
		document.height = 1500;
		document.background = "#18191A";
		const base = document.layers[0] as ImageLayer;
		base.transform = { x: 1100, y: 800, scaleX: 1, scaleY: 1, rotation: 0.1 };
		base.flipped = true;
		base.flippedY = true;
		base.hidden = true;
		base.blend = "multiply";
		base.opacity = 0.5;
		base.fills = [
			{ uri: "file:///fill.png", x: 10, y: 20, width: 100, height: 80 },
		];
		document.layers[0] = withMask(
			withImageStyle(
				withAdjustments(base, { ...neutralAdjustments, brightness: 0.4 }),
				{
					cornerRadius: 40,
					borderColor: "#FFFFFF",
					borderWidth: 16,
					shadow: softShadow("#18191A"),
					chrome: { style: "browser", theme: "dark", title: "Example" },
				},
			),
			"file:///mask.png",
		);
		const text = createTextLayer(document, "Label");
		document.layers.push(text);
		document.groups = [createLayerGroup("Group", [base.id, text.id])];

		const compare = originalCompareDocument(document);
		assert.ok(compare);
		assert.equal(compare.width, 2000);
		assert.equal(compare.height, 1500);
		assert.equal(compare.background, null);
		assert.deepEqual(compare.groups, []);
		assert.equal(compare.layers.length, 1);

		const compareBase = compare.layers[0] as ImageLayer;
		assert.equal(compareBase.id, base.id);
		assert.equal(compareBase.uri, base.uri);
		assert.deepEqual(compareBase.transform, base.transform);
		assert.equal(compareBase.hidden, false);
		assert.equal(compareBase.flipped, false);
		assert.equal(compareBase.flippedY, undefined);
		assert.equal(compareBase.blend, undefined);
		assert.equal("blend" in compareBase, false);
		assert.equal(compareBase.opacity, undefined);
		assert.equal(compareBase.adjustments, undefined);
		assert.equal(compareBase.mask, undefined);
		assert.equal(compareBase.maskStrokes, undefined);
		assert.equal(compareBase.fills, undefined);
		assert.equal(compareBase.cornerRadius, undefined);
		assert.equal(compareBase.borderColor, undefined);
		assert.equal(compareBase.borderWidth, undefined);
		assert.equal(compareBase.shadow, undefined);
		assert.equal(compareBase.chrome, undefined);

		// Original document stays untouched.
		assert.equal(document.layers.length, 2);
		assert.equal(document.background, "#18191A");
		assert.equal((document.layers[0] as ImageLayer).flipped, true);
		assert.equal((document.layers[0] as ImageLayer).hidden, true);
		assert.ok((document.layers[0] as ImageLayer).adjustments);
		assert.ok((document.layers[0] as ImageLayer).mask);
		assert.ok((document.layers[0] as ImageLayer).fills);
	});

	test("detects each individual visible edit on the base photo", () => {
		const cases: ((document: EditorDocument) => void)[] = [
			(document) => {
				document.layers.push(createTextLayer(document, "Note"));
			},
			(document) => {
				document.layers[0] = withAdjustments(document.layers[0] as ImageLayer, {
					...neutralAdjustments,
					contrast: 0.3,
				});
			},
			(document) => {
				document.layers[0] = withMask(
					document.layers[0] as ImageLayer,
					"file:///mask.png",
				);
			},
			(document) => {
				(document.layers[0] as ImageLayer).maskStrokes = [
					{ type: "pen", width: 20, points: [0, 0, 10, 10] },
				];
			},
			(document) => {
				(document.layers[0] as ImageLayer).fills = [
					{ uri: "file:///fill.png", x: 0, y: 0, width: 20, height: 20 },
				];
			},
			(document) => {
				(document.layers[0] as ImageLayer).flipped = true;
			},
			(document) => {
				(document.layers[0] as ImageLayer).flippedY = true;
			},
			(document) => {
				(document.layers[0] as ImageLayer).blend = "screen";
			},
			(document) => {
				document.layers[0].opacity = 0.5;
			},
			(document) => {
				document.layers[0].hidden = true;
			},
			(document) => {
				document.background = "#FFFFFF";
			},
			(document) => {
				document.background = GRADIENT_PRESETS[3].background;
			},
			(document) => {
				document.layers[0] = withImageStyle(document.layers[0] as ImageLayer, {
					cornerRadius: 24,
				});
			},
			(document) => {
				document.layers[0] = withImageStyle(document.layers[0] as ImageLayer, {
					borderColor: "#FFFFFF",
					borderWidth: 10,
				});
			},
			(document) => {
				document.layers[0] = withImageStyle(document.layers[0] as ImageLayer, {
					shadow: softShadow(),
				});
			},
			(document) => {
				document.layers[0] = withImageStyle(document.layers[0] as ImageLayer, {
					chrome: { style: "macos", theme: "light", title: "Docs" },
				});
			},
			(document) => {
				document.layers[0] = withImageStyle(document.layers[0] as ImageLayer, {
					shapeMask: "star",
				});
			},
			(document) => {
				document.layers[0] = withImageCrop(
					document.layers[0] as ImageLayer,
					{ x: 0.2, y: 0.3, width: 0.5, height: 0.4 },
					"pixels",
				);
			},
		];
		for (const applyEdit of cases) {
			const document = landscape();
			applyEdit(document);
			assert.ok(originalCompareDocument(document));
		}
	});

	test("strips crop and keeps the pixels aligned", () => {
		const document = landscape();
		const original = document.layers[0] as ImageLayer;
		const crop = { x: 0.1, y: 0.2, width: 0.5, height: 0.4 };
		const cropped = withImageCrop(original, crop, "pixels");
		document.layers[0] = cropped;
		const compare = originalCompareDocument(document);
		assert.ok(compare);
		const base = compare.layers[0] as ImageLayer;
		assert.equal("crop" in base, false);
		const pixel = { x: 1234, y: 567 };
		const croppedPoint = toDocumentSpace(
			cropped.transform,
			imagePixelToLocal(cropped, pixel),
		);
		const plainPoint = toDocumentSpace(
			base.transform,
			imagePixelToLocal(base, pixel),
		);
		assert.ok(Math.abs(croppedPoint.x - plainPoint.x) < 1e-6);
		assert.ok(Math.abs(croppedPoint.y - plainPoint.y) < 1e-6);
	});

	test("strips shapeMask from the compare document", () => {
		const document = landscape();
		document.layers[0] = withImageStyle(document.layers[0] as ImageLayer, {
			shapeMask: "diamond",
		});
		const compare = originalCompareDocument(document);
		assert.ok(compare);
		const base = compare.layers[0] as ImageLayer;
		assert.equal("shapeMask" in base, false);
		assert.equal((document.layers[0] as ImageLayer).shapeMask, "diamond");
	});

	test("strips gradient backdrop and framing from a padded screenshot while preserving canvas size", () => {
		const framed = applyCanvasFrame(
			createDocumentFromImage("file:///shot.png", 800, 600, true),
		);
		const compare = originalCompareDocument(framed);
		assert.ok(compare);
		assert.equal(compare.width, framed.width);
		assert.equal(compare.height, framed.height);
		assert.equal(compare.background, null);
		const base = compare.layers[0] as ImageLayer;
		assert.equal(base.cornerRadius, undefined);
		assert.equal(base.shadow, undefined);
		assert.deepEqual(base.transform, framed.layers[0].transform);
	});
});
