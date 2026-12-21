/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	addLayerOnTop,
	createBlankDocument,
	createDocumentFromImage,
	type EditorDocument,
} from "../../../document/document";
import { crispShadow, softShadow } from "../../shadow";
import { lineEndpoints } from "../../shape/connectorBindings";
import { createShapeLayer, type LineShape } from "../../shape/shape";
import { createTextLayer } from "../../text/text";
import { neutralAdjustments } from "../adjustments";
import {
	type CutStroke,
	createImageLayer,
	type ImageLayer,
	withImageCrop,
} from "../image";
import {
	addCutCopy,
	addFill,
	cropImage,
	invertMask,
	paintMask,
	removeFills,
	setAdjustments,
	setImageStyle,
	setMask,
} from "../imageEdits";

const photo = () =>
	createDocumentFromImage("file:///photo.jpg", 4000, 3000, true);
const brighter = { ...neutralAdjustments, brightness: 0.4 };
const image = (document: EditorDocument) => document.layers[0] as ImageLayer;
const eraser: CutStroke = { type: "eraser", width: 10, points: [2000, 1500] };
const pen: CutStroke = { ...eraser, type: "pen" };

describe("setAdjustments", () => {
	test("adjusts the image", () => {
		const next = setAdjustments(photo(), "photo", brighter);
		assert.deepEqual((next.layers[0] as ImageLayer).adjustments, brighter);
	});

	test("leaves the document be when nothing would change", () => {
		const document = photo();
		assert.equal(
			setAdjustments(document, "photo", neutralAdjustments),
			document,
		);
		const adjusted = setAdjustments(document, "photo", brighter);
		assert.equal(setAdjustments(adjusted, "photo", { ...brighter }), adjusted);
	});

	test("adjusts only images", () => {
		const document = photo();
		const withText = addLayerOnTop(
			document,
			createTextLayer(document, "Hello"),
		);
		const textId = withText.layers[1].id;
		assert.equal(setAdjustments(withText, textId, brighter), withText);
		assert.equal(setAdjustments(withText, "gone", brighter), withText);
	});
});

describe("setMask", () => {
	test("cuts the image out, and leaves the document be for the same mask", () => {
		const cut = setMask(photo(), "photo", "file:///a.png");
		assert.equal(image(cut).mask, "file:///a.png");
		assert.equal(setMask(cut, "photo", "file:///a.png"), cut);
	});

	test("keeps the strokes when asked", () => {
		const refined = paintMask(
			setMask(photo(), "photo", "file:///a.png"),
			"photo",
			eraser,
		);
		const grown = setMask(refined, "photo", "file:///b.png", {
			keepStrokes: true,
		});
		assert.deepEqual(image(grown).maskStrokes, image(refined).maskStrokes);
	});

	test("masks only images", () => {
		const document = photo();
		const withText = addLayerOnTop(
			document,
			createTextLayer(document, "Hello"),
		);
		assert.equal(
			setMask(withText, withText.layers[1].id, "file:///a.png"),
			withText,
		);
		assert.equal(setMask(withText, "gone", "file:///a.png"), withText);
	});
});

describe("invertMask", () => {
	test("takes the inverted mask for a cut image", () => {
		const cut = setMask(photo(), "photo", "file:///a.png");
		const inverted = invertMask(cut, "photo", "file:///b.png");
		assert.equal(image(inverted).mask, "file:///b.png");
	});

	test("leaves an uncut image be", () => {
		const document = photo();
		assert.equal(invertMask(document, "photo", "file:///b.png"), document);
	});
});

describe("paintMask", () => {
	test("refines the cut with a stroke", () => {
		const cut = setMask(photo(), "photo", "file:///a.png");
		const refined = paintMask(cut, "photo", pen);
		assert.equal(image(refined).maskStrokes?.length, 1);
	});

	test("erases an uncut image, but a pen there keeps it whole", () => {
		const document = photo();
		assert.equal(paintMask(document, "photo", pen), document);
		assert.equal(
			image(paintMask(document, "photo", eraser)).maskStrokes?.length,
			1,
		);
	});

	test("leaves the document be for a stroke with no points", () => {
		const document = photo();
		assert.equal(
			paintMask(document, "photo", { ...eraser, points: [] }),
			document,
		);
	});
});

describe("addCutCopy", () => {
	const strokes: CutStroke[] = [pen];
	const withText = () => {
		const document = photo();
		return addLayerOnTop(document, createTextLayer(document, "Hello"));
	};

	test("puts a copy cut to the selection just above its image, exactly over it", () => {
		const document = withText();
		const next = addCutCopy(
			document,
			"photo",
			{ mask: "file:///a.png", maskStrokes: strokes },
			"copy",
		);
		assert.deepEqual(
			next.layers.map((layer) => layer.id),
			["photo", "copy", document.layers[1].id],
		);
		const copy = next.layers[1] as ImageLayer;
		assert.equal(copy.uri, image(document).uri);
		assert.deepEqual(copy.transform, image(document).transform);
		assert.equal(copy.mask, "file:///a.png");
		assert.equal(copy.maskStrokes, strokes);
		assert.equal(next.layers[0], document.layers[0]);
	});

	test("takes the selection's cut, not its source's, and starts unlocked", () => {
		const cut = setMask(photo(), "photo", "file:///old.png");
		assert.equal(image(cut).locked, true);
		const copy = addCutCopy(cut, "photo", { maskStrokes: strokes }, "copy")
			.layers[1] as ImageLayer;
		assert.equal("mask" in copy, false);
		assert.equal(copy.maskStrokes, strokes);
		assert.equal(copy.locked, false);
		assert.equal(copy.hidden, false);
	});

	test("copies only images", () => {
		const document = withText();
		const textId = document.layers[1].id;
		const selection = { mask: "file:///a.png" };
		assert.equal(addCutCopy(document, textId, selection, "copy"), document);
		assert.equal(addCutCopy(document, "gone", selection, "copy"), document);
	});
});

describe("addFill", () => {
	const fill = {
		uri: "file:///fill.png",
		x: 10,
		y: 20,
		width: 512,
		height: 512,
	};
	const second = { ...fill, uri: "file:///second.png" };

	test("puts the latest fill last", () => {
		const filled = addFill(photo(), "photo", fill);
		assert.deepEqual(image(addFill(filled, "photo", second)).fills, [
			fill,
			second,
		]);
	});

	test("leaves the cut be, replaces it, or takes it off", () => {
		const cut = paintMask(
			setMask(photo(), "photo", "file:///a.png"),
			"photo",
			eraser,
		);
		const kept = image(addFill(cut, "photo", fill));
		assert.equal(kept.mask, "file:///a.png");
		assert.equal(kept.maskStrokes?.length, 1);
		const replaced = image(addFill(cut, "photo", fill, "file:///b.png"));
		assert.equal(replaced.mask, "file:///b.png");
		assert.equal(replaced.maskStrokes, undefined);
		const whole = image(addFill(cut, "photo", fill, null));
		assert.ok(!("mask" in whole) && !("maskStrokes" in whole));
	});

	test("goes along with a cut copied to a new layer", () => {
		const filled = addFill(photo(), "photo", fill);
		const copied = addCutCopy(
			filled,
			"photo",
			{ mask: "file:///a.png" },
			"copy",
		);
		assert.deepEqual((copied.layers[1] as ImageLayer).fills, [fill]);
	});

	test("removeFills takes them all off", () => {
		const filled = addFill(addFill(photo(), "photo", fill), "photo", second);
		assert.deepEqual(removeFills(filled, "photo"), photo());
		const bare = photo();
		assert.equal(removeFills(bare, "photo"), bare);
	});
});

describe("setImageStyle", () => {
	test("frames and shadows a locked base photo and skips no-ops", () => {
		const document = photo();
		assert.equal(image(document).locked, true);

		const framed = setImageStyle(document, "photo", {
			cornerRadius: 64,
			borderColor: "#FFFFFF",
			borderWidth: 16,
			shadow: softShadow("#18191A"),
		});
		const styled = image(framed);
		assert.equal(styled.cornerRadius, 64);
		assert.equal(styled.borderColor, "#FFFFFF");
		assert.equal(styled.borderWidth, 16);
		assert.deepEqual(styled.shadow, softShadow("#18191A"));
		assert.equal(styled.locked, true);

		assert.equal(
			setImageStyle(framed, "photo", {
				cornerRadius: 64,
				borderColor: "#FFFFFF",
				borderWidth: 16,
				shadow: softShadow("#18191A"),
			}),
			framed,
		);

		const crisp = setImageStyle(framed, "photo", { shadow: crispShadow() });
		assert.deepEqual(image(crisp).shadow, crispShadow());

		const cleared = setImageStyle(crisp, "photo", {
			cornerRadius: 0,
			borderColor: null,
			shadow: null,
		});
		assert.deepEqual(cleared, document);
	});

	test("sets, switches, and clears chrome on the base photo", () => {
		const document = photo();
		const macos = setImageStyle(document, "photo", {
			chrome: { style: "macos", theme: "light", title: "Screenshot" },
		});
		assert.deepEqual(image(macos).chrome, {
			style: "macos",
			theme: "light",
			title: "Screenshot",
		});
		assert.equal(image(macos).cornerRadius, 24);
		assert.equal(image(macos).locked, true);

		const browser = setImageStyle(macos, "photo", {
			chrome: { style: "browser", theme: "dark" },
		});
		assert.deepEqual(image(browser).chrome, {
			style: "browser",
			theme: "dark",
		});
		assert.equal(image(browser).cornerRadius, 24);

		const cleared = setImageStyle(browser, "photo", { chrome: null });
		assert.equal("chrome" in image(cleared), false);
		assert.equal(image(cleared).cornerRadius, 24);
	});

	test("sets and clears shapeMask and switches cleanly with chrome", () => {
		const document = photo();
		const masked = setImageStyle(document, "photo", { shapeMask: "hexagon" });
		assert.equal(image(masked).shapeMask, "hexagon");
		assert.equal(
			setImageStyle(masked, "photo", { shapeMask: "hexagon" }),
			masked,
		);

		const chromed = setImageStyle(masked, "photo", {
			chrome: { style: "browser", theme: "light" },
		});
		assert.equal("shapeMask" in image(chromed), false);
		assert.deepEqual(image(chromed).chrome, {
			style: "browser",
			theme: "light",
		});

		const cleared = setImageStyle(chromed, "photo", { chrome: null });
		assert.equal("chrome" in image(cleared), false);
		assert.equal(image(cleared).cornerRadius, 24);
	});

	test("styles only image layers", () => {
		const document = photo();
		const withText = addLayerOnTop(
			document,
			createTextLayer(document, "Hello"),
		);
		const textId = withText.layers[1].id;
		assert.equal(
			setImageStyle(withText, textId, { cornerRadius: 24 }),
			withText,
		);
		assert.equal(
			setImageStyle(withText, "missing", { shadow: softShadow() }),
			withText,
		);
	});
});

describe("setImageStyle on a cropped image", () => {
	test("keeps the crop and clamps radius and border to the visible frame", () => {
		const document = photo();
		const crop = { x: 0.25, y: 0.25, width: 0.25, height: 0.25 };
		document.layers[0] = withImageCrop(
			document.layers[0] as ImageLayer,
			crop,
			"frame",
		);
		const styled = setImageStyle(document, "photo", {
			cornerRadius: 99999,
			borderColor: "#FFFFFF",
			borderWidth: 99999,
		});
		const layer = image(styled);
		assert.deepEqual(layer.crop, crop);
		assert.equal(layer.cornerRadius, 375);
		assert.equal(layer.borderWidth, 375);
	});
});

describe("cropImage", () => {
	test("crops an unlocked image, applies its transform, and recomputes bound connectors", () => {
		const blank = createBlankDocument(1000, 1000, null);
		const placed: ImageLayer = {
			...createImageLayer(blank, "file:///placed.jpg", 400, 200, true),
			transform: { x: 500, y: 500, scaleX: 1, scaleY: 1, rotation: 0 },
		};
		const arrow: LineShape = {
			...(createShapeLayer(
				"arrow",
				{ x: 100, y: 500, width: 200, height: 0, rotation: 0 },
				{ color: "#FF3B30", strokeWidth: 4, fill: "outline" },
			) as LineShape),
			endBinding: { layerId: placed.id, anchor: "right" },
		};
		const doc = addLayerOnTop(addLayerOnTop(blank, placed), arrow);
		const crop = { x: 0, y: 0, width: 0.5, height: 1 };
		const next = cropImage(doc, placed.id, crop, { x: 400, y: 500 });
		const nextImage = next.layers[0] as ImageLayer;
		const nextArrow = next.layers[1] as LineShape;
		assert.deepEqual(nextImage.crop, crop);
		assert.equal(nextImage.transform.x, 400);
		assert.equal(nextImage.transform.y, 500);
		// Right edge of 200 px visible frame centered at x = 400 is x = 500.
		const endpoints = lineEndpoints(nextArrow);
		assert.ok(Math.abs(endpoints.end.x - 500) < 1e-6);
		assert.ok(Math.abs(endpoints.end.y - 500) < 1e-6);

		// Identity no-op when neither crop nor transform changes.
		assert.equal(cropImage(next, placed.id, crop, { x: 400, y: 500 }), next);

		// Clearing with null or full omits `crop`.
		const reset = cropImage(next, placed.id, null, { x: 500, y: 500 });
		assert.equal("crop" in (reset.layers[0] as ImageLayer), false);
		assert.equal((reset.layers[0] as ImageLayer).transform.x, 500);
	});

	test("ignores locked images, stickers, and cutouts", () => {
		const doc = photo();
		assert.equal(
			cropImage(doc, "photo", { x: 0.1, y: 0.1, width: 0.5, height: 0.5 }),
			doc,
		);
		const blank = createBlankDocument(500, 500, null);
		const sticker: ImageLayer = {
			...createImageLayer(blank, "file:///s.png", 200, 200, false),
			sticker: true,
		};
		const stickerDoc = addLayerOnTop(blank, sticker);
		assert.equal(
			cropImage(stickerDoc, sticker.id, {
				x: 0.1,
				y: 0.1,
				width: 0.5,
				height: 0.5,
			}),
			stickerDoc,
		);
	});
});
