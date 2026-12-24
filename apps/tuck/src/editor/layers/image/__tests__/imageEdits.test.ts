/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import { layerBounds } from "../../../canvas/selection/layerBounds";
import {
	addLayerOnTop,
	createBlankDocument,
	createDocumentFromImage,
	type EditorDocument,
} from "../../../document/document";
import {
	createMaskedRedaction,
	createRedactionBox,
	createRedactionStrokes,
} from "../../redaction/redaction";
import { crispShadow, softShadow } from "../../shadow";
import {
	connectorPortPoint,
	lineEndpoints,
} from "../../shape/connectorBindings";
import {
	type ConnectorAnchor,
	connectorAnchors,
	createShapeLayer,
	type LineShape,
} from "../../shape/shape";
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
import { assertNear, drawnAt } from "./drawnAt";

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
		const next = cropImage(
			doc,
			placed.id,
			crop,
			{ x: 400, y: 500 },
			layerBounds,
		);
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
		assert.equal(
			cropImage(next, placed.id, crop, { x: 400, y: 500 }, layerBounds),
			next,
		);

		// Clearing with null or full omits `crop`.
		const reset = cropImage(
			next,
			placed.id,
			null,
			{ x: 500, y: 500 },
			layerBounds,
		);
		assert.equal("crop" in (reset.layers[0] as ImageLayer), false);
		assert.equal((reset.layers[0] as ImageLayer).transform.x, 500);
	});

	test("ignores locked images, stickers, and cutouts", () => {
		const doc = photo();
		assert.equal(
			cropImage(
				doc,
				"photo",
				{ x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
				undefined,
				layerBounds,
			),
			doc,
		);
		const blank = createBlankDocument(500, 500, null);
		const sticker: ImageLayer = {
			...createImageLayer(blank, "file:///s.png", 200, 200, false),
			sticker: true,
		};
		const stickerDoc = addLayerOnTop(blank, sticker);
		assert.equal(
			cropImage(
				stickerDoc,
				sticker.id,
				{
					x: 0.1,
					y: 0.1,
					width: 0.5,
					height: 0.5,
				},
				undefined,
				layerBounds,
			),
			stickerDoc,
		);
	});
});

describe("edits that change the bar or the crop", () => {
	const macos = { style: "macos", theme: "light" } as const;
	const black = { type: "solid", color: "#000000" } as const;
	const pixel = { x: 500, y: 300 };
	const crop = { x: 0.1, y: 0.2, width: 0.5, height: 0.5 };

	// A 1280×800 photo with a box, a brush stroke and a cut shape over `pixel`.
	const covered = (extra: Partial<ImageLayer> = {}): EditorDocument => {
		const base = createDocumentFromImage("file:///a.png", 1280, 800, true);
		const photo = { ...image(base), ...extra };
		const at = drawnAt(photo, pixel);
		const redactions = [
			createRedactionBox(
				{ x: at.x - 20, y: at.y - 10, width: 40, height: 20 },
				black,
			),
			createRedactionStrokes(
				{ type: "pen", width: 20, points: [at.x, at.y, at.x, at.y] },
				black,
			),
			createMaskedRedaction(
				photo,
				"file:///mask.png",
				{ x: pixel.x - 20, y: pixel.y - 10, width: 40, height: 20 },
				black,
			),
		];
		return { ...base, layers: [photo, ...redactions] };
	};
	const assertCovered = (document: EditorDocument) => {
		const at = drawnAt(image(document), pixel);
		for (const redaction of document.layers.slice(1)) {
			// A brushed one keeps its middle to a hundredth of a pixel.
			const brushed =
				redaction.type === "redaction" && redaction.shape === "strokes";
			assertNear(redaction.transform, at, brushed ? 0.01 : 1e-6);
		}
	};
	const smaller = {
		locked: false,
		transform: { x: 300, y: 200, scaleX: 0.25, scaleY: 0.25, rotation: 0 },
	};
	const turned = {
		locked: false,
		transform: { x: 500, y: 300, scaleX: 0.5, scaleY: 0.75, rotation: 0.6 },
	};

	test("a window on the canvas's own photo moves every layer with its pixels", () => {
		for (const locked of [true, false]) {
			const before = covered({ locked });
			const after = setImageStyle(before, "photo", { chrome: macos });
			assert.deepEqual(image(after).transform, image(before).transform);
			assert.equal(after.layers[1].transform.y, 327);
			assertCovered(after);
			const removed = setImageStyle(after, "photo", { chrome: null });
			for (const [index, layer] of removed.layers.entries()) {
				assertNear(layer.transform, before.layers[index].transform);
			}
		}
	});

	test("a window on a smaller or turned photo leaves the others be", () => {
		for (const placed of [smaller, turned]) {
			const before = covered(placed);
			const after = setImageStyle(before, "photo", { chrome: macos });
			assertNear(drawnAt(image(after), pixel), drawnAt(image(before), pixel));
			assert.deepEqual(after.layers.slice(1), before.layers.slice(1));
			assertCovered(after);
		}
		const after = setImageStyle(covered(smaller), "photo", { chrome: macos });
		assertNear(image(after).transform, { x: 300, y: 193.25 });
	});

	test("a turned photo covering the canvas carries the others along", () => {
		const before = covered({
			transform: { x: 640, y: 400, scaleX: 3, scaleY: 3, rotation: 0.3 },
		});
		const after = setImageStyle(before, "photo", { chrome: macos });
		assert.deepEqual(image(after).transform, image(before).transform);
		assertCovered(after);
	});

	test("an edit that keeps the bar moves nothing", () => {
		const before = covered({ ...smaller, chrome: macos });
		for (const patch of [
			{ chrome: { style: "browser", theme: "dark" } },
			{ borderColor: "#000000" },
		] as const) {
			const after = setImageStyle(before, "photo", patch);
			assert.deepEqual(image(after).transform, image(before).transform);
			assert.deepEqual(after.layers.slice(1), before.layers.slice(1));
		}
	});

	test("a shape mask in a window's place keeps the pixels", () => {
		const before = covered({ ...smaller, chrome: macos });
		const after = setImageStyle(before, "photo", { shapeMask: "circle" });
		assert.deepEqual(image(after).chrome, macos);
		assertNear(drawnAt(image(after), pixel), drawnAt(image(before), pixel));
		assertCovered(after);
	});

	for (const [name, frame] of [
		["a window", { chrome: macos }],
		["a crop", { crop }],
		["a window and a crop", { chrome: macos, crop }],
	] as const) {
		test(`cutting a photo with ${name}, and restoring it, keeps its pixels`, () => {
			for (const placed of [{ locked: true }, smaller, turned]) {
				const before = covered({ ...placed, ...frame });
				const cuts = [
					setMask(before, "photo", "file:///cut.png"),
					paintMask(before, "photo", {
						...eraser,
						points: [0, 0, 1, 1],
					}),
				];
				for (const after of cuts) {
					assertCovered(after);
					const restored = setMask(after, "photo", null);
					assertCovered(restored);
					assertNear(image(restored).transform, image(before).transform);
				}
			}
		});

		test(`a cut copy of a photo with ${name} lies over it`, () => {
			const before = covered({ ...turned, ...frame });
			const after = addCutCopy(
				before,
				"photo",
				{ mask: "file:///cut.png" },
				"copy",
			);
			const copy = after.layers[1] as ImageLayer;
			assertNear(drawnAt(copy, pixel), drawnAt(image(before), pixel));
			assert.equal(after.layers[0], before.layers[0]);
		});
	}
});

describe("arrows attached to a photo whose window bar changes", () => {
	const macos = { style: "macos", theme: "light" } as const;
	const blank = createBlankDocument(1000, 1000, null);
	const placed = (transform: Partial<ImageLayer["transform"]> = {}) => ({
		...createImageLayer(blank, "file:///p.png", 600, 400, true),
		id: "photo",
		locked: false,
		transform: {
			x: 500,
			y: 500,
			scaleX: 1,
			scaleY: 1,
			rotation: 0,
			...transform,
		},
	});
	// The canvas's own photo takes every layer along as its bar changes.
	const placements = [
		{ name: "smaller", photo: placed(), carried: false },
		{
			name: "turned and scaled",
			photo: placed({ scaleX: 0.5, scaleY: 0.75, rotation: 0.6 }),
			carried: false,
		},
		{
			name: "covering the canvas",
			photo: placed({ scaleX: 3, scaleY: 3, rotation: 0.3 }),
			carried: true,
		},
	];
	const free = { x: 60, y: 40 };
	const arrow = (
		id: string,
		startAnchor: ConnectorAnchor | null,
		endAnchor: ConnectorAnchor | null,
	): LineShape => ({
		...(createShapeLayer(
			"arrow",
			{ x: free.x + 50, y: free.y, width: 100, height: 0, rotation: 0 },
			{ color: "#FF3B30", strokeWidth: 4 },
		) as LineShape),
		id,
		...(startAnchor && {
			startBinding: { layerId: "photo", anchor: startAnchor },
		}),
		...(endAnchor && { endBinding: { layerId: "photo", anchor: endAnchor } }),
	});
	const arrows = [
		...connectorAnchors.flatMap((anchor) => [
			arrow(`start-${anchor}`, anchor, null),
			arrow(`end-${anchor}`, null, anchor),
		]),
		arrow("both", "left", "top"),
		{ ...arrow("elbow", null, "top"), routing: "elbow" as const, bend: 30 },
	];
	const framed = (photoLayer: ImageLayer): EditorDocument => ({
		...blank,
		layers: [photoLayer, ...arrows],
	});
	const lines = (document: EditorDocument) =>
		document.layers.slice(1) as LineShape[];
	// Attached ends are on their ports; the rest moved only if carried.
	const assertFollowed = (
		before: EditorDocument,
		after: EditorDocument,
		carried: boolean,
	) => {
		const was = drawnAt(image(before), { x: 0, y: 0 });
		const now = drawnAt(image(after), { x: 0, y: 0 });
		const shift = carried
			? { x: now.x - was.x, y: now.y - was.y }
			: { x: 0, y: 0 };
		for (const [index, line] of lines(after).entries()) {
			const old = lineEndpoints(lines(before)[index]);
			const ends = lineEndpoints(line);
			for (const [end, binding] of [
				["start", line.startBinding],
				["end", line.endBinding],
			] as const) {
				assertNear(
					ends[end],
					binding
						? connectorPortPoint(image(after), binding.anchor)
						: { x: old[end].x + shift.x, y: old[end].y + shift.y },
				);
			}
		}
	};

	for (const { name, photo: photoLayer, carried } of placements) {
		test(`follow adding, rescaling and removing it, ${name}`, () => {
			// A window on and off again attaches every arrow as drawn.
			const bare = setImageStyle(
				setImageStyle(framed(photoLayer), "photo", { chrome: macos }),
				"photo",
				{ chrome: null },
			);
			const added = setImageStyle(bare, "photo", { chrome: macos });
			assertFollowed(bare, added, carried);
			const rescaled = setImageStyle(added, "photo", {
				chrome: { ...macos, style: "browser", scale: 2 },
			});
			assert.notDeepEqual(lines(rescaled), lines(added));
			assertFollowed(added, rescaled, carried);
			const removed = setImageStyle(rescaled, "photo", { chrome: null });
			assertFollowed(rescaled, removed, carried);
			assert.equal(lines(removed).at(-1)?.bend, 30);
			const masked = setImageStyle(added, "photo", { shapeMask: "circle" });
			assertFollowed(added, masked, carried);
			assertFollowed(added, setMask(added, "photo", "file:///c.png"), carried);
		});
	}

	test("stay the same objects through edits that keep the bar's height", () => {
		const bare = framed(placed());
		const window = setImageStyle(bare, "photo", { chrome: macos });
		const edits = [
			setImageStyle(window, "photo", {
				chrome: { style: "browser", theme: "dark", title: "tuck.tools" },
			}),
			setImageStyle(window, "photo", { cornerRadius: 40 }),
			setMask(bare, "photo", "file:///cut.png"),
		];
		const originals = [window, window, bare];
		for (const [index, after] of edits.entries()) {
			assert.notEqual(after, originals[index]);
			for (const [at, line] of lines(after).entries()) {
				assert.equal(line, lines(originals[index])[at]);
			}
		}
	});

	test("leave an end on another layer where its drawn box put it", () => {
		const text = createTextLayer(blank, "a long label");
		const between: LineShape = {
			...arrow("between", null, "top"),
			startBinding: { layerId: text.id, anchor: "right" },
		};
		const before: EditorDocument = {
			...blank,
			layers: [placed(), text, between],
		};
		const after = setImageStyle(before, "photo", { chrome: macos });
		const line = after.layers[2] as LineShape;
		assertNear(lineEndpoints(line).start, lineEndpoints(between).start);
		assertNear(
			lineEndpoints(line).end,
			connectorPortPoint(image(after), "top"),
		);
	});
});
