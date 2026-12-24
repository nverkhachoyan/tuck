/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	createBlankDocument,
	createDocumentFromImage,
	createDrawingLayer,
	createLoupeLayer,
	createMaskedRedaction,
	createRedactionBox,
	createRedactionStrokes,
	createShapeLayer,
	createSpotlightLayer,
	createStickerLayer,
	createTextLayer,
	crispShadow,
	type EditorDocument,
	GRADIENT_PRESETS,
	type ImageLayer,
	isLayerShadow,
	type LayerShadow,
	type MaskStroke,
	matchingShadowPreset,
	SHADOW_PRESETS,
	type ShadowPreset,
	type ShadowReach,
	shadowPresets,
	shadowReach,
	shadowsEqual,
	softShadow,
	THUMBNAIL_DRAWING_VERSION,
	withAdjustments,
	withImageStyle,
	withMask,
} from "@/editor/core";
import { replaceImage } from "@/editor/layers/image/photoSlots";
import { setLayersBlend } from "@/editor/layers/layerEdits";
import {
	copyName,
	formatCreatedAt,
	imageFiles,
	isImageFile,
	listedProject,
	mapImageUris,
	newImageFile,
	PHOTO_FILE,
	PROJECT_VERSION,
	parseSavedProject,
	projectLabel,
	projectName,
	type SavedProject,
	summarize,
	TEXT_TITLE_MAX_LENGTH,
} from "../projectFile";

function documentWithText(...texts: string[]): EditorDocument {
	const document = createDocumentFromImage(
		"file:///photo.jpg",
		4000,
		3000,
		true,
	);
	for (const text of texts) {
		document.layers.push(createTextLayer(document, text));
	}
	return document;
}

function drawingLayer() {
	return createDrawingLayer({
		type: "pen",
		color: "#FF3B30",
		width: 12,
		points: [0, 0, 100, 50],
	});
}

function shapeLayer(shape: "rectangle" | "arrow") {
	return createShapeLayer(
		shape,
		{ x: 50, y: 60, rotation: 0.5, width: 200, height: 100 },
		{ color: "#0A84FF", strokeWidth: 12 },
	);
}

function savedJson(project: Partial<SavedProject> = {}) {
	return JSON.stringify({
		version: PROJECT_VERSION,
		createdAt: 1,
		updatedAt: 2,
		document: mapImageUris(documentWithText("TOP TEXT"), () => "original.jpg"),
		...project,
	});
}

describe("mapImageUris", () => {
	test("rewrites image layers only, and maps back to the same document", () => {
		const document = documentWithText("TOP TEXT");
		const saved = mapImageUris(document, () => "original.jpg");
		assert.equal(
			saved.layers[0].type === "image" && saved.layers[0].uri,
			"original.jpg",
		);
		assert.equal(saved.layers[1], document.layers[1]);
		assert.deepEqual(
			mapImageUris(saved, () => "file:///photo.jpg"),
			document,
		);
	});
});

describe("imageFiles", () => {
	test("names each image and mask file once", () => {
		const document = documentWithText("TOP TEXT");
		const [photo] = document.layers as ImageLayer[];
		document.layers.push(withMask(photo, "file:///mask.png"), photo);
		assert.deepEqual(
			[...imageFiles(document)],
			["file:///photo.jpg", "file:///mask.png"],
		);
	});

	test("names a masked redaction's mask, and maps it", () => {
		const document = documentWithText();
		const [photo] = document.layers as ImageLayer[];
		document.layers.push(
			createMaskedRedaction(
				photo,
				"file:///selection.png",
				{ x: 10, y: 20, width: 300, height: 400 },
				{ type: "blur", radius: 24 },
			),
		);
		assert.deepEqual(
			[...imageFiles(document)],
			["file:///photo.jpg", "file:///selection.png"],
		);
		const saved = mapImageUris(document, (uri) => uri.slice(8));
		const [, redaction] = saved.layers;
		assert.equal(
			redaction.type === "redaction" &&
				redaction.shape === "mask" &&
				redaction.mask,
			"selection.png",
		);
	});
});

describe("image files", () => {
	test("the photo's file and new ones are known, and new ones differ", () => {
		const names = new Set(
			Array.from({ length: 50 }, (_, i) => newImageFile(i % 2 === 0)),
		);
		assert.equal(names.size, 50);
		assert.ok(!names.has(PHOTO_FILE));
		for (const name of [PHOTO_FILE, ...names]) {
			assert.ok(isImageFile(name), name);
		}
	});

	test("a new file is a JPEG's for an opaque image, else a PNG's", () => {
		assert.match(newImageFile(true), /\.jpg$/);
		assert.match(newImageFile(false), /\.png$/);
	});

	test("anything else isn't, such as a path or another format", () => {
		const unknown = [
			"",
			"file:///original.jpg",
			"../original.jpg",
			"original.png",
			"image-a/b.jpg",
			"image-a.webp",
			"stickers/cat.png",
		];
		for (const name of unknown) {
			assert.equal(isImageFile(name), false, name);
		}
	});
});

describe("parseSavedProject", () => {
	test("reads back what was saved", () => {
		const project = parseSavedProject(savedJson());
		assert.equal(project?.updatedAt, 2);
		assert.equal(project?.document.layers.length, 2);
	});

	test("keeps a window bar's scale, and rejects one that isn't above 0", () => {
		const saved = (scale: unknown) => {
			const document = mapImageUris(
				documentWithText("TOP TEXT"),
				() => "original.jpg",
			);
			const [photo] = document.layers as ImageLayer[];
			document.layers[0] = {
				...photo,
				chrome: { style: "macos", theme: "light", scale: scale as number },
			};
			return parseSavedProject(savedJson({ document }));
		};
		const layer = saved(0.3)?.document.layers[0] as ImageLayer;
		assert.equal(layer.chrome?.scale, 0.3);
		for (const scale of [0, -1, "2", null]) {
			assert.equal(saved(scale), null, String(scale));
		}
	});

	test("keeps a thumbnail, and drops a malformed one but not the project", () => {
		const thumbnail = { url: "data:image/jpeg;base64,AA", updatedAt: 2 };
		assert.deepEqual(
			parseSavedProject(savedJson({ thumbnail }))?.thumbnail,
			thumbnail,
		);
		const malformed = { url: "file:///thumb.jpg", updatedAt: 2 };
		const project = parseSavedProject(savedJson({ thumbnail: malformed }));
		assert.ok(project);
		assert.equal(project.thumbnail, undefined);
	});

	test("reads version 1, from before backgrounds, locks, and flips", () => {
		const current = mapImageUris(documentWithText("TOP"), () => "original.jpg");
		const { background, ...document } = current;
		const layers = document.layers.map((layer) => {
			const { locked, ...rest } = layer;
			if (rest.type !== "image") return rest;
			const { flipped, opaque, ...image } = rest;
			return image;
		});
		const project = parseSavedProject(
			savedJson({ version: 1, document: { ...document, layers } } as never),
		);
		assert.equal(project?.version, PROJECT_VERSION);
		assert.deepEqual(project?.document, current);
	});

	test("reads version 2, when the photo was always first", () => {
		const document = mapImageUris(
			documentWithText("TOP"),
			() => "original.jpg",
		);
		const project = parseSavedProject(savedJson({ version: 2, document }));
		assert.equal(project?.version, PROJECT_VERSION);
		assert.deepEqual(project?.document, document);
	});

	test("reads image layers from before transparent images as opaque", () => {
		const current = mapImageUris(documentWithText("TOP"), () => "original.jpg");
		const layers = current.layers.map((layer) => {
			if (layer.type !== "image") return layer;
			const { opaque, ...image } = layer;
			return image;
		});
		const project = parseSavedProject(
			savedJson({ document: { ...current, layers } } as never),
		);
		assert.deepEqual(project?.document, current);
	});

	const borderedPhoto = (borderWidth: unknown) => {
		const document = mapImageUris(
			documentWithText("TOP"),
			() => "original.jpg",
		);
		const layers = document.layers.map((layer) =>
			layer.type === "image"
				? { ...layer, borderColor: "#000000", borderWidth }
				: layer,
		);
		return savedJson({ document: { ...document, layers } } as never);
	};

	test("gives a border saved with no width the smallest one", () => {
		const layer = parseSavedProject(borderedPhoto(0))?.document.layers[0];
		assert.ok(layer?.type === "image");
		assert.equal(layer.borderColor, "#000000");
		assert.equal(layer.borderWidth, 0.01);
	});

	test("still rejects other damaged border widths", () => {
		for (const borderWidth of [-1, null, "0", Number.NaN]) {
			assert.equal(parseSavedProject(borderedPhoto(borderWidth)), null);
		}
	});

	test("reads back a thin border after its photo was replaced by an icon", () => {
		const photo = createDocumentFromImage("original.jpg", 4000, 3000, true);
		const [layer] = photo.layers;
		assert.ok(layer.type === "image");
		const replaced = replaceImage(
			withImageStyle(layer, { borderColor: "#000000", borderWidth: 1 }),
			{ uri: "original.jpg", width: 16, height: 16, opaque: false },
		);
		const document = { ...photo, layers: [replaced] };
		assert.deepEqual(
			parseSavedProject(savedJson({ document }))?.document,
			document,
		);
	});

	test("reads a blank canvas, and a photo that isn't first", () => {
		const blank = createBlankDocument(1080, 1920, "#000000");
		assert.deepEqual(
			parseSavedProject(savedJson({ document: blank }))?.document,
			blank,
		);
		const withText = mapImageUris(
			documentWithText("TOP"),
			() => "original.jpg",
		);
		const reordered = { ...withText, layers: withText.layers.toReversed() };
		assert.deepEqual(
			parseSavedProject(savedJson({ document: reordered }))?.document,
			reordered,
		);
	});

	test("reads several image layers, sharing files or not", () => {
		const document = documentWithText("TOP");
		const [photo] = document.layers;
		const added = "image-abc-123.jpg";
		document.layers.push({ ...photo, id: "copy" }, { ...photo, id: "added" });
		const saved = mapImageUris(document, (uri) => uri);
		saved.layers = saved.layers.map((layer) =>
			layer.type === "image"
				? { ...layer, uri: layer.id === "added" ? added : PHOTO_FILE }
				: layer,
		);
		assert.deepEqual(
			parseSavedProject(savedJson({ document: saved }))?.document,
			saved,
		);
	});

	test("reads a sticker, an image layer in a file of its own", () => {
		const document = documentWithText();
		document.layers.push(
			createStickerLayer(document, "image-abc-123.png", 512, 512, false),
		);
		const saved = mapImageUris(document, (uri) =>
			uri === "image-abc-123.png" ? uri : PHOTO_FILE,
		);
		const project = parseSavedProject(savedJson({ document: saved }));
		assert.deepEqual(project?.document, saved);
	});

	test("reads an image layer's adjustments", () => {
		const document = documentWithText();
		document.layers[0] = withAdjustments(document.layers[0] as ImageLayer, {
			brightness: 0.25,
			contrast: -1,
			saturation: 1,
			temperature: -0.4,
		});
		const saved = mapImageUris(document, () => PHOTO_FILE);
		const project = parseSavedProject(savedJson({ document: saved }));
		assert.deepEqual(project?.document, saved);
	});

	test("reads legacy image layers untouched and round-trips framed and shadowed images", () => {
		const legacyDoc = mapImageUris(documentWithText(), () => PHOTO_FILE);
		const loadedLegacy = parseSavedProject(savedJson({ document: legacyDoc }));
		assert.deepEqual(loadedLegacy?.document, legacyDoc);
		const legacyImage = loadedLegacy?.document.layers[0] as ImageLayer;
		assert.equal("cornerRadius" in legacyImage, false);
		assert.equal("borderColor" in legacyImage, false);
		assert.equal("borderWidth" in legacyImage, false);
		assert.equal("shadow" in legacyImage, false);

		const styledDoc = documentWithText();
		styledDoc.layers[0] = withImageStyle(styledDoc.layers[0] as ImageLayer, {
			cornerRadius: 48,
			borderColor: "#FFFFFF",
			borderWidth: 16,
			shadow: softShadow("#18191A"),
		});
		styledDoc.layers.push(
			withImageStyle(
				createStickerLayer(styledDoc, "image-abc-123.png", 512, 512, false),
				{ shadow: crispShadow("#2F6BFF") },
			),
		);
		const saved = mapImageUris(styledDoc, (uri) =>
			uri === "image-abc-123.png" ? uri : PHOTO_FILE,
		);
		const loadedStyled = parseSavedProject(savedJson({ document: saved }));
		assert.deepEqual(loadedStyled?.document, saved);

		for (const badPatch of [
			{ cornerRadius: -4 },
			{ borderColor: "" },
			{ borderWidth: -4 },
			{ shadow: "soft" },
			{ shadow: { color: "#000000", blur: -0.1, offsetX: 0, offsetY: 0 } },
			{ chrome: "macos" },
			{ chrome: { style: "windows", theme: "light" } },
			{ chrome: { style: "macos", theme: "light", title: "a".repeat(81) } },
		]) {
			const damaged = {
				...legacyDoc,
				layers: [{ ...legacyDoc.layers[0], ...badPatch }],
			};
			assert.equal(
				parseSavedProject(savedJson({ document: damaged as never })),
				null,
			);
		}
	});

	test("round-trips image chrome and keeps legacy images without it", () => {
		const legacy = mapImageUris(documentWithText(), () => PHOTO_FILE);
		const loadedLegacy = parseSavedProject(savedJson({ document: legacy }))
			?.document.layers[0] as ImageLayer;
		assert.equal("chrome" in loadedLegacy, false);

		const document = documentWithText();
		document.layers[0] = withImageStyle(document.layers[0] as ImageLayer, {
			chrome: { style: "browser", theme: "dark", title: "Example" },
		});
		const saved = mapImageUris(document, () => PHOTO_FILE);
		const loaded = parseSavedProject(savedJson({ document: saved }));
		assert.deepEqual(loaded?.document, saved);
	});

	test("round-trips image shape masks and rejects invalid ones", () => {
		const legacy = mapImageUris(documentWithText(), () => PHOTO_FILE);
		const loadedLegacy = parseSavedProject(savedJson({ document: legacy }))
			?.document.layers[0] as ImageLayer;
		assert.equal("shapeMask" in loadedLegacy, false);

		const document = documentWithText();
		document.layers[0] = withImageStyle(document.layers[0] as ImageLayer, {
			shapeMask: "hexagon",
		});
		const saved = mapImageUris(document, () => PHOTO_FILE);
		const loaded = parseSavedProject(savedJson({ document: saved }));
		assert.ok(loaded);
		assert.deepEqual(loaded.document, saved);
		assert.equal(
			(loaded.document.layers[0] as ImageLayer).shapeMask,
			"hexagon",
		);

		const cleared = withImageStyle(loaded.document.layers[0] as ImageLayer, {
			shapeMask: null,
		});
		assert.equal(JSON.stringify(cleared).includes("shapeMask"), false);

		for (const shapeMask of ["triangle", "Circle", 42, {}]) {
			const damaged = {
				...saved,
				layers: [{ ...saved.layers[0], shapeMask } as unknown as ImageLayer],
			};
			assert.equal(
				parseSavedProject(savedJson({ document: damaged })),
				null,
				String(shapeMask),
			);
		}
	});

	test("reads legacy images without crop and round-trips a crop", () => {
		const legacyDoc = mapImageUris(documentWithText(), () => PHOTO_FILE);
		const loadedLegacy = parseSavedProject(savedJson({ document: legacyDoc }));
		assert.ok(loadedLegacy);
		assert.equal(
			JSON.stringify(loadedLegacy.document).includes('"crop"'),
			false,
		);
		const legacyImage = loadedLegacy.document.layers[0] as ImageLayer;
		assert.equal("crop" in legacyImage, false);

		const croppedDoc = documentWithText();
		const crop = { x: 0.1, y: 0.7, width: 0.3, height: 0.1 };
		croppedDoc.layers[0] = { ...(croppedDoc.layers[0] as ImageLayer), crop };
		const saved = mapImageUris(croppedDoc, () => PHOTO_FILE);
		const loaded = parseSavedProject(savedJson({ document: saved }));
		assert.ok(loaded);
		assert.deepEqual(loaded.document, saved);
		assert.deepEqual((loaded.document.layers[0] as ImageLayer).crop, crop);

		for (const crop of [
			{ x: -0.1, y: 0, width: 0.5, height: 0.5 },
			{ x: 0, y: 0, width: 0, height: 0.5 },
			{ x: 0.8, y: 0, width: 0.5, height: 0.5 },
			{ x: 0, y: 0, width: 1, height: 1.5 },
			"crop",
			{ x: 0, y: 0, width: 1 },
		]) {
			const damaged = {
				...legacyDoc,
				layers: [{ ...legacyDoc.layers[0], crop }],
			};
			assert.equal(
				parseSavedProject(savedJson({ document: damaged as never })),
				null,
				JSON.stringify(crop),
			);
		}
	});

	test("reads a cut-out image, its mask in a file of its own", () => {
		const document = documentWithText();
		document.layers[0] = withMask(
			document.layers[0] as ImageLayer,
			"image-abc-123.png",
		);
		const saved = mapImageUris(document, (uri) =>
			uri === "image-abc-123.png" ? uri : PHOTO_FILE,
		);
		const project = parseSavedProject(savedJson({ document: saved }));
		assert.deepEqual(project?.document, saved);
		assert.equal(
			parseSavedProject(
				savedJson({
					document: {
						...saved,
						layers: [{ ...saved.layers[0], mask: 1 } as unknown as ImageLayer],
					},
				}),
			),
			null,
		);
	});

	test("reads a cut refined by hand, and rejects damaged strokes", () => {
		const document = mapImageUris(documentWithText(), () => PHOTO_FILE);
		const photo = document.layers[0] as ImageLayer;
		const stroke: MaskStroke = {
			type: "eraser",
			width: 12,
			points: [1, 2, 3, 4],
		};
		document.layers[0] = {
			...photo,
			maskStrokes: [stroke, { ...stroke, feather: 2 }],
		};
		assert.deepEqual(
			parseSavedProject(savedJson({ document }))?.document,
			document,
		);
		for (const maskStrokes of [
			[],
			[{ ...stroke, points: [1] }],
			[{ ...stroke, feather: -1 }],
			"strokes",
		]) {
			const damaged = {
				...document,
				layers: [{ ...photo, maskStrokes } as unknown as ImageLayer],
			};
			assert.equal(parseSavedProject(savedJson({ document: damaged })), null);
		}
	});

	test("reads version 4, from before cut-outs, as it was", () => {
		const document = mapImageUris(documentWithText("A"), () => PHOTO_FILE);
		const project = parseSavedProject(savedJson({ version: 4, document }));
		assert.equal(project?.version, PROJECT_VERSION);
		assert.deepEqual(project?.document, document);
	});

	test("reads a version 5 file from before layer opacity as it was", () => {
		const document = mapImageUris(documentWithText("A"), () => PHOTO_FILE);
		const project = parseSavedProject(savedJson({ version: 5, document }));
		assert.deepEqual(project?.document, document);
		assert.ok(project?.document.layers.every((layer) => !("opacity" in layer)));
	});

	test("keeps a filled photo through a save and reopen", () => {
		const document = documentWithText();
		const photo = document.layers[0] as ImageLayer;
		const fill = {
			uri: "file:///fill.png",
			x: 0,
			y: 10,
			width: 512,
			height: 512,
		};
		const filled = { ...document, layers: [{ ...photo, fills: [fill] }] };
		const files = new Map([[fill.uri, "image-a-b.png"]]);
		const saved = mapImageUris(filled, (uri) => files.get(uri) ?? PHOTO_FILE);
		assert.deepEqual([...imageFiles(saved)], [PHOTO_FILE, "image-a-b.png"]);
		const project = parseSavedProject(savedJson({ document: saved }));
		assert.deepEqual(project?.document, saved);
		for (const fills of [[], [{ ...fill, width: 0 }], [{ ...fill, uri: 1 }]]) {
			const damaged = { ...saved, layers: [{ ...saved.layers[0], fills }] };
			assert.equal(
				parseSavedProject(savedJson({ document: damaged as never })),
				null,
			);
		}
	});

	test("keeps a faded layer through a save and reopen", () => {
		const document = documentWithText("A");
		document.layers.push({ ...shapeLayer("rectangle"), opacity: 0.35 });
		const saved = mapImageUris(document, () => PHOTO_FILE);
		const project = parseSavedProject(savedJson({ document: saved }));
		assert.equal(project?.document.layers.at(-1)?.opacity, 0.35);
	});

	test("round-trips non-normal blends and omits normal ones from saved JSON", () => {
		const plain = mapImageUris(documentWithText("A"), () => PHOTO_FILE);
		assert.equal(JSON.stringify(plain).includes('"blend"'), false);

		const document = documentWithText("A");
		document.layers[0].locked = false;
		document.layers[0] = {
			...(document.layers[0] as ImageLayer),
			blend: "multiply",
		};
		document.layers[1] = {
			...document.layers[1],
			blend: "screen",
		};
		document.layers.push(
			{ ...shapeLayer("rectangle"), blend: "overlay" },
			{ ...drawingLayer(), blend: "darken" },
		);
		const saved = mapImageUris(document, () => PHOTO_FILE);
		const loaded = parseSavedProject(savedJson({ document: saved }));
		assert.deepEqual(loaded?.document, saved);
		assert.deepEqual(
			loaded?.document.layers.map((layer) => layer.blend),
			["multiply", "screen", "overlay", "darken"],
		);

		const cleared = setLayersBlend(
			loaded?.document ?? saved,
			saved.layers.map((layer) => layer.id),
			"normal",
		);
		const clearedSaved = mapImageUris(cleared, () => PHOTO_FILE);
		assert.equal(JSON.stringify(clearedSaved).includes('"blend"'), false);
		assert.deepEqual(
			parseSavedProject(savedJson({ document: clearedSaved }))?.document,
			clearedSaved,
		);
	});

	test("reads a drawing, with pen and eraser strokes", () => {
		const document = documentWithText();
		const drawing = drawingLayer();
		drawing.strokes.push(
			{
				type: "pen",
				color: "#FFD60A",
				width: 40,
				points: [0, 0],
				tip: "marker",
			},
			{ type: "pen", color: "#0A84FF", width: 20, points: [5, 5], tip: "neon" },
			{ type: "eraser", width: 30, points: [10, 10] },
		);
		document.layers.push(drawing);
		const saved = mapImageUris(document, () => "original.jpg");
		const project = parseSavedProject(savedJson({ document: saved }));
		assert.deepEqual(project?.document, saved);
	});

	test("reads a version 5 drawing from before the Eraser reached every drawing, unpruned", () => {
		const document = documentWithText();
		// Two Pen sessions, each erased in its own Eraser session, the second
		// with a pen stroke its eraser covers entirely.
		const first = drawingLayer();
		first.strokes.push(
			{
				type: "pen",
				color: "#FFD60A",
				width: 40,
				points: [0, 0, 80, 0],
				tip: "marker",
			},
			{ type: "eraser", width: 30, points: [10, 10, 40, 40] },
		);
		const second = drawingLayer();
		second.strokes.push(
			{
				type: "pen",
				color: "#0A84FF",
				width: 8,
				points: [200, 0, 260, 0],
				tip: "neon",
			},
			{ type: "pen", color: "#000000", width: 4, points: [300, 0, 320, 0] },
			{ type: "eraser", width: 60, points: [290, 0, 330, 0] },
		);
		document.layers.push(first, second);
		const saved = mapImageUris(document, () => "original.jpg");
		const json = JSON.stringify({
			version: 5,
			createdAt: 1,
			updatedAt: 2,
			document: saved,
		});
		const project = parseSavedProject(json);
		assert.equal(project?.version, PROJECT_VERSION);
		assert.deepEqual(project?.document, saved);
	});

	test("reads a version 5 session drawing of mixed tips as one drawing, before marks", () => {
		const document = documentWithText();
		const session = drawingLayer();
		session.strokes.push(
			{
				type: "pen",
				color: "#FFD60A",
				width: 40,
				points: [0, 40, 80, 40],
				tip: "marker",
			},
			{
				type: "pen",
				color: "#0A84FF",
				width: 8,
				points: [0, 80, 60, 80],
				tip: "neon",
			},
		);
		document.layers.push(session);
		const saved = mapImageUris(document, () => "original.jpg");
		const json = JSON.stringify({
			version: 5,
			createdAt: 1,
			updatedAt: 2,
			document: saved,
		});
		const project = parseSavedProject(json);
		assert.deepEqual(project?.document, saved);
		assert.equal(
			project?.document.layers.filter((layer) => layer.type === "drawing")
				.length,
			1,
		);
	});

	test("reads redactions: boxes, brushed strokes, and masks, solid, blurred, and pixelated", () => {
		const document = documentWithText();
		const strokes = createRedactionStrokes(
			{ type: "pen", width: 40, points: [0, 0, 100, 0] },
			{ type: "blur", radius: 24 },
		);
		strokes.strokes.push({ type: "eraser", width: 20, points: [50, 0] });
		document.layers.push(
			createRedactionBox(
				{ x: 10, y: 20, width: 300, height: 80 },
				{ type: "solid", color: "#000000" },
			),
			strokes,
			createRedactionBox(
				{ x: 0, y: 0, width: 40, height: 40 },
				{ type: "pixelate", size: 16 },
			),
			createMaskedRedaction(
				document.layers[0] as ImageLayer,
				"file:///selection.png",
				{ x: 10, y: 20, width: 300, height: 400 },
				{ type: "pixelate", size: 16 },
			),
		);
		const saved = mapImageUris(document, () => "original.jpg");
		const project = parseSavedProject(savedJson({ document: saved }));
		assert.deepEqual(project?.document, saved);
	});

	test("reads shapes: legacy hollow boxes, lines, and styled filled/tinted/rounded boxes", () => {
		const document = documentWithText();
		const filled = createShapeLayer(
			"rectangle",
			{ x: 100, y: 120, rotation: 0, width: 240, height: 140 },
			{
				color: "#18191A",
				strokeWidth: 10,
				fillMode: "filled",
				fill: "#FFFFFF",
				cornerRadius: 20,
			},
		);
		const tinted = createShapeLayer(
			"ellipse",
			{ x: 300, y: 200, rotation: 0, width: 180, height: 120 },
			{
				color: "#FF3B30",
				strokeWidth: 8,
				fillMode: "tinted",
				strokeStyle: "rough",
				roughSeed: 54321,
			},
		);
		const dashedArrow = createShapeLayer(
			"arrow",
			{ x: 250, y: 260, rotation: 0.3, width: 220, height: 0 },
			{ color: "#0A84FF", strokeWidth: 10, strokeStyle: "dashed" },
		);
		const triangle = createShapeLayer(
			"triangle",
			{ x: 180, y: 300, rotation: 0, width: 160, height: 140 },
			{ color: "#34C759", strokeWidth: 8, cornerRadius: 12 },
		);
		const diamond = createShapeLayer(
			"diamond",
			{ x: 360, y: 300, rotation: 0, width: 140, height: 140 },
			{ color: "#BF5AF2", strokeWidth: 8, fillMode: "tinted" },
		);
		const polygon = createShapeLayer(
			"polygon",
			{ x: 520, y: 300, rotation: 0, width: 160, height: 160 },
			{ color: "#0A84FF", strokeWidth: 10, sides: 8, fillMode: "filled" },
		);
		const star = createShapeLayer(
			"star",
			{ x: 700, y: 300, rotation: 0, width: 180, height: 180 },
			{
				color: "#FFD60A",
				strokeWidth: 8,
				fillMode: "tinted",
				fill: "#FF3B30",
				cornerRadius: 10,
				strokeStyle: "rough",
				roughSeed: 77777,
				points: 7,
				innerRatio: 0.32,
			},
		);
		document.layers.push(
			shapeLayer("rectangle"),
			shapeLayer("arrow"),
			filled,
			tinted,
			dashedArrow,
			triangle,
			diamond,
			polygon,
			star,
		);
		const saved = mapImageUris(document, () => "original.jpg");
		const project = parseSavedProject(savedJson({ document: saved }));
		assert.deepEqual(project?.document, saved);
	});

	test("round-trips a photo slot rectangle, keeps old shapes without it, and rejects invalid photoSlot", () => {
		const document = documentWithText("A");
		document.layers.push(
			createShapeLayer(
				"rectangle",
				{ x: 100, y: 120, rotation: 0, width: 240, height: 140 },
				{
					color: "#18191A",
					strokeWidth: 10,
					fillMode: "filled",
					fill: "#FFFFFF",
					cornerRadius: 20,
					photoSlot: true,
				},
			),
		);
		const saved = mapImageUris(document, () => "original.jpg");
		const project = parseSavedProject(savedJson({ document: saved }));
		assert.ok(project);
		assert.deepEqual(project.document, saved);
		const loadedSlot = project.document.layers.at(-1);
		assert.ok(loadedSlot?.type === "shape" && loadedSlot.shape === "rectangle");
		assert.equal(loadedSlot.photoSlot, true);

		const legacyDocument = mapImageUris(
			documentWithText("A"),
			() => "original.jpg",
		);
		legacyDocument.layers.push(shapeLayer("rectangle"));
		const legacyProject = parseSavedProject(
			savedJson({ document: legacyDocument }),
		);
		assert.ok(legacyProject);
		assert.deepEqual(legacyProject.document, legacyDocument);
		const legacyShape = legacyProject.document.layers.at(-1);
		assert.ok(legacyShape?.type === "shape");
		assert.equal("photoSlot" in legacyShape, false);

		const invalidEllipse = {
			...createShapeLayer(
				"ellipse",
				{ x: 0, y: 0, rotation: 0, width: 100, height: 100 },
				{ color: "#18191A", strokeWidth: 8 },
			),
			photoSlot: true,
		};
		const invalid = {
			...legacyDocument,
			layers: [...legacyDocument.layers, invalidEllipse],
		};
		assert.equal(
			parseSavedProject(savedJson({ document: invalid as never })),
			null,
		);
	});

	test("round-trips spotlight layers with rect, ellipse, corner radius, and highlight border", () => {
		const document = createDocumentFromImage(
			"file:///photo.jpg",
			4000,
			3000,
			true,
		);
		document.layers.push(
			createSpotlightLayer(
				{ x: 400, y: 300, width: 1200, height: 800 },
				{
					shape: "rect",
					cornerRadius: 24,
					dimColor: "#000000",
					dimOpacity: 0.6,
					borderColor: "#FFD60A",
					borderWidth: 6,
				},
			),
			createSpotlightLayer(
				{ x: 1800, y: 900, width: 600, height: 600 },
				{ shape: "ellipse", dimColor: "#112233", dimOpacity: 0.45 },
			),
		);
		const saved = mapImageUris(document, () => "original.jpg");
		const project = parseSavedProject(savedJson({ document: saved }));
		assert.deepEqual(project?.document, saved);
	});

	test("round-trips LoupeLayer circle, rect, detached source, and shadow", () => {
		const document = createDocumentFromImage(
			"file:///photo.jpg",
			4000,
			3000,
			true,
		);
		document.layers.push(
			createLoupeLayer(
				{ x: 400, y: 300, width: 320, height: 320 },
				{
					shape: "circle",
					zoom: 2.5,
					source: { x: -240, y: 120 },
					borderColor: "#FFFFFF",
					borderWidth: 6,
				},
			),
			createLoupeLayer(
				{ x: 1200, y: 900, width: 400, height: 260 },
				{
					shape: "rect",
					cornerRadius: 20,
					zoom: 3.0,
					connector: false,
					borderColor: "#0A84FF",
					borderWidth: 4,
					shadow: null,
				},
			),
		);
		const saved = mapImageUris(document, () => "original.jpg");
		const project = parseSavedProject(savedJson({ document: saved }));
		assert.deepEqual(project?.document, saved);
	});

	test("reads legacy text layers untouched and round-trips Phase 3 text styles and shadows", () => {
		const document = createDocumentFromImage(
			"file:///photo.jpg",
			4000,
			3000,
			true,
		);
		const legacyText = createTextLayer(document, "Legacy caption", {
			font: "classic",
			outlineColor: "#000000",
			shadow: null,
		});
		document.layers.push(legacyText);
		const shadow: LayerShadow = softShadow();
		const preset: ShadowPreset | null = matchingShadowPreset(shadow);
		const reach: ShadowReach = shadowReach(shadow, 100);
		assert.equal(preset, shadowPresets[0]);
		assert.equal(isLayerShadow(SHADOW_PRESETS.soft), true);
		assert.equal(shadowsEqual(shadow, softShadow()), true);
		assert.equal(reach.bottom > 0, true);

		const styledPill = createTextLayer(document, "straße", {
			font: "sans",
			fontWeight: "bold",
			color: "#18191A",
			outlineColor: null,
			backgroundColor: "#FFD21F",
			backgroundStyle: "block",
			backgroundRadius: 0.45,
			backgroundOpacity: 0.9,
			shadow,
			align: "left",
			lineHeight: 1.3,
			letterSpacing: 0.06,
			textCase: "uppercase",
		});
		const styledOutline = createTextLayer(document, "Crisp callout", {
			font: "mono",
			outlineColor: "#000000",
			outlineWidth: 0.28,
			shadow: crispShadow("#18191A"),
		});
		document.layers.push(styledPill, styledOutline);

		const saved = mapImageUris(document, () => "original.jpg");
		const project = parseSavedProject(savedJson({ document: saved }));
		assert.deepEqual(project?.document, saved);

		const loadedLegacy = project?.document.layers[1];
		assert.deepEqual(loadedLegacy, legacyText);
		assert.equal(loadedLegacy && "shadow" in loadedLegacy, false);
		assert.equal(loadedLegacy && "backgroundStyle" in loadedLegacy, false);
		assert.equal(loadedLegacy && "textCase" in loadedLegacy, false);
	});

	test("marks Find's groups from before they were, by name and layers", () => {
		const boxes = ["a", "b"].map((id) => ({
			...createRedactionBox(
				{ x: 0, y: 0, width: 40, height: 20 },
				{ type: "solid", color: "#000000" },
			),
			id,
		}));
		const document = documentWithText("TOP TEXT");
		const text = document.layers[1].id;
		const group = (name: string, layerIds: string[]) => ({
			id: name + layerIds,
			name,
			layerIds,
		});
		const saved = parseSavedProject(
			savedJson({
				document: {
					...mapImageUris(document, () => PHOTO_FILE),
					layers: [
						...mapImageUris(document, () => PHOTO_FILE).layers,
						...boxes,
					],
					groups: [
						group("Face results", ["a"]),
						group("Find results", ["b", text]),
						group("Group 1", ["a", "b"]),
					],
				},
			}),
		);
		assert.deepEqual(
			saved?.document.groups?.map(({ from }) => from),
			["find", undefined, undefined],
		);
	});

	test("keeps a name, and drops a malformed one but not the project", () => {
		assert.equal(parseSavedProject(savedJson({ name: "Trip" }))?.name, "Trip");
		for (const name of [3, "   "]) {
			const project = parseSavedProject(
				savedJson({ name } as unknown as Partial<SavedProject>),
			);
			assert.ok(project);
			assert.equal("name" in project, false);
		}
	});

	test("keeps template: true and drops false or malformed template", () => {
		const marked = parseSavedProject(savedJson({ template: true }));
		assert.equal(marked?.template, true);

		const regular = parseSavedProject(savedJson({ template: false }));
		assert.ok(regular);
		assert.equal("template" in regular, false);

		for (const template of ["yes", 1, null, {}, []]) {
			const parsed = parseSavedProject(
				savedJson({ template } as unknown as Partial<SavedProject>),
			);
			assert.ok(parsed);
			assert.equal("template" in parsed, false, String(template));
		}
	});

	test("reads a photo-only marker after the last edit is removed", () => {
		const photo = mapImageUris(documentWithText(), () => "original.jpg");
		const project = parseSavedProject(savedJson({ document: photo }));
		assert.equal(project?.document.layers.length, 1);
	});

	test("rejects what this version can't open", () => {
		const photo = mapImageUris(documentWithText(), () => "original.jpg");
		const unreadable = [
			"{ not json",
			"null",
			savedJson({ version: PROJECT_VERSION + 1 }),
			savedJson({ document: { ...photo, layers: null } } as never),
			savedJson({ document: { ...photo, width: 0 } }),
			savedJson({ document: { ...photo, background: 1 } } as never),
			savedJson({ document: { ...photo, background: "" } } as never),
			savedJson({
				document: {
					...photo,
					background: {
						type: "radial",
						angle: 0,
						colors: ["#FFFFFF", "#000000"],
					},
				},
			} as never),
			savedJson({
				document: {
					...photo,
					background: { type: "linear", angle: 90, colors: ["#FFFFFF"] },
				},
			} as never),
			savedJson({
				document: {
					...photo,
					background: {
						type: "linear",
						angle: 90,
						colors: ["#111111", "#222222", "#333333", "#444444"],
					},
				},
			} as never),
			savedJson({
				document: {
					...photo,
					background: { type: "linear", angle: 90, colors: ["red", "#000000"] },
				},
			} as never),
			savedJson({
				document: {
					...photo,
					layers: [
						...photo.layers,
						{ ...documentWithText("TEXT").layers[1], font: "missing" },
					],
				},
			} as unknown as Partial<SavedProject>),
			...[
				{ shadow: "soft" },
				{ shadow: { color: "#000000", blur: -0.1, offsetX: 0, offsetY: 0 } },
				{ outlineWidth: 0.01 },
				{ backgroundStyle: "pill" },
				{ backgroundRadius: 0.9 },
				{ backgroundOpacity: 0 },
				{ lineHeight: 3 },
				{ letterSpacing: 0.5 },
				{ textCase: "lowercase" },
			].map((patch) =>
				savedJson({
					document: {
						...photo,
						layers: [
							...photo.layers,
							{ ...documentWithText("TEXT").layers[1], ...patch },
						],
					},
				} as unknown as Partial<SavedProject>),
			),
			savedJson({
				document: { ...photo, layers: [...photo.layers, { type: "sticker" }] },
			} as unknown as Partial<SavedProject>),
			savedJson({
				document: {
					...photo,
					layers: [
						{
							...photo.layers[0],
							transform: { ...photo.layers[0].transform, x: null },
						},
					],
				},
			} as unknown as Partial<SavedProject>),
			savedJson({
				document: { ...photo, layers: [{ ...photo.layers[0], opaque: 1 }] },
			} as unknown as Partial<SavedProject>),
			savedJson({
				document: {
					...photo,
					layers: [{ ...photo.layers[0], sticker: "yes" }],
				},
			} as unknown as Partial<SavedProject>),
			...[
				"warm",
				{ brightness: 0.5, contrast: 0, saturation: 0 },
				{ brightness: 1.5, contrast: 0, saturation: 0, temperature: 0 },
				{ brightness: null, contrast: 0, saturation: 0, temperature: 0 },
				{ brightness: "0", contrast: 0, saturation: 0, temperature: 0 },
			].map((adjustments) =>
				savedJson({
					document: { ...photo, layers: [{ ...photo.layers[0], adjustments }] },
				} as unknown as Partial<SavedProject>),
			),
			...[
				{ type: "pen", width: 4, points: [0, 0] },
				{ type: "pencil", color: "#000", width: 4, points: [0, 0] },
				{ type: "pen", color: "#000", width: 4, points: [0, 0], tip: "chalk" },
				{ type: "eraser", width: 0, points: [0, 0] },
				{ type: "eraser", width: 4, points: [] },
				{ type: "eraser", width: 4, points: [0, 0, 1] },
				{ type: "eraser", width: 4, points: [0, "1"] },
			].map((stroke) =>
				savedJson({
					document: {
						...photo,
						layers: [...photo.layers, { ...drawingLayer(), strokes: [stroke] }],
					},
				} as unknown as Partial<SavedProject>),
			),
			...[
				{ effect: { type: "mosaic", size: 8 } },
				{ effect: { type: "pixelate", size: 0 } },
				{ effect: { type: "blur", radius: 0 } },
				{ effect: { type: "solid" } },
				{ width: 0 },
				{ shape: "circle" },
				{ shape: "strokes" },
				{
					shape: "strokes",
					strokes: [{ type: "pencil", width: 4, points: [0, 0] }],
				},
			].map((patch) =>
				savedJson({
					document: {
						...photo,
						layers: [
							...photo.layers,
							{
								...createRedactionBox(
									{ x: 0, y: 0, width: 10, height: 10 },
									{ type: "blur", radius: 8 },
								),
								...patch,
							},
						],
					},
				} as unknown as Partial<SavedProject>),
			),
			...[
				{ shape: "spiral" },
				{ color: null },
				{ strokeWidth: 0 },
				{ width: 0 },
				{ fillMode: "solid" },
				{ fill: 42 },
				{ cornerRadius: -4 },
				{ sides: 2 },
				{ points: 13 },
				{ innerRatio: 0.05 },
				// A line needs a length, not a box.
				{ shape: "line" },
			].map((patch) =>
				savedJson({
					document: {
						...photo,
						layers: [...photo.layers, { ...shapeLayer("rectangle"), ...patch }],
					},
				} as unknown as Partial<SavedProject>),
			),
		];
		for (const json of unreadable) {
			assert.equal(parseSavedProject(json), null, json);
		}
	});
});

describe("projectLabel", () => {
	const createdAt = new Date(2026, 9, 24, 15, 15).getTime();
	const dated = (kind: "Photo" | "Canvas") =>
		`${kind} · ${formatCreatedAt(createdAt)}`;

	test("is the top visible text, on one line", () => {
		const document = documentWithText("BOTTOM", "TOP\n  TEXT ");
		assert.equal(projectLabel(document, createdAt), "TOP TEXT");
		document.layers[2] = { ...document.layers[2], hidden: true };
		assert.equal(projectLabel(document, createdAt), "BOTTOM");
	});

	test("falls back to what the project holds and when it was made", () => {
		assert.equal(projectLabel(documentWithText(), createdAt), dated("Photo"));
		assert.equal(
			projectLabel(createBlankDocument(100, 100, null), createdAt),
			dated("Canvas"),
		);
		const hidden = documentWithText("SECRET");
		hidden.layers[1] = { ...hidden.layers[1], hidden: true };
		assert.equal(projectLabel(hidden, createdAt), dated("Photo"));
		assert.equal(
			projectLabel(documentWithText(), createdAt, "Keeper"),
			"Keeper",
		);
	});

	test("reads text at the bottom of the stack", () => {
		const document = createBlankDocument(1080, 1080, "#FFFFFF");
		document.layers.push(createTextLayer(document, "ONLY"));
		assert.equal(projectLabel(document, createdAt), "ONLY");
	});

	test("caps long text-layer titles at a word boundary without breaking surrogate pairs", () => {
		const longSentence = documentWithText(
			"Today we went to the farmers market in Pasadena and picked up fresh peaches",
		);
		const sentenceTitle = projectLabel(longSentence, createdAt);
		assert.equal(sentenceTitle, "Today we went to the farmers market in");
		assert.ok(sentenceTitle.length <= TEXT_TITLE_MAX_LENGTH);

		const longWord = documentWithText("a".repeat(100));
		assert.equal(
			projectLabel(longWord, createdAt),
			"a".repeat(TEXT_TITLE_MAX_LENGTH),
		);

		const boundaryEmoji = documentWithText(`${"a".repeat(39)}😀😀`);
		assert.equal(projectLabel(boundaryEmoji, createdAt), "a".repeat(39));

		const manualName = "a".repeat(55);
		assert.equal(projectLabel(longWord, createdAt, manualName), manualName);
	});
});

describe("projectName", () => {
	test("is the text on one line, trimmed", () => {
		assert.equal(projectName("  Trip\n to\tRome "), "Trip to Rome");
	});

	test("is null for blank text, which lists a project by its text", () => {
		assert.equal(projectName(" \n "), null);
	});

	test("is cut to the longest a name can be", () => {
		assert.equal(projectName("a".repeat(100))?.length, 60);
	});
});

describe("copyName", () => {
	test("adds copy, then counts on past names that are taken", () => {
		assert.equal(copyName("Trip", ["Trip"]), "Trip copy");
		assert.equal(copyName("Trip", ["Trip", "Trip copy"]), "Trip copy 2");
		assert.equal(
			copyName("Trip", ["Trip copy", "Trip copy 2", "Trip copy 4"]),
			"Trip copy 3",
		);
	});

	test("counts a copy of a copy on from the original", () => {
		assert.equal(copyName("Trip copy", ["Trip copy"]), "Trip copy 2");
		assert.equal(copyName("Trip copy 2", ["Trip copy"]), "Trip copy 2");
	});

	test("names a copy of a dated label from that label", () => {
		const label = "Photo · Oct 24, 3:15 PM";
		assert.equal(copyName(label, []), `${label} copy`);
		assert.equal(copyName(label, [`${label} copy`]), `${label} copy 2`);
	});

	test("leaves room for the count after a long label", () => {
		const name = copyName("a".repeat(100), []);
		assert.ok(projectName(`${name} 99`)?.endsWith(" 99"));
	});
});

describe("formatCreatedAt", () => {
	test("is the locale's date and time, not a relative day", () => {
		const time = new Date(2026, 9, 24, 15, 15).getTime();
		assert.equal(
			formatCreatedAt(time),
			new Date(time).toLocaleString(undefined, {
				month: "short",
				day: "numeric",
				hour: "numeric",
				minute: "2-digit",
			}),
		);
		assert.equal(formatCreatedAt(time).includes("Today"), false);
	});
});

describe("summarize and listedProject", () => {
	test("keeps valid legacy solid/null and linear gradient backgrounds across round-trips", () => {
		const photo = mapImageUris(documentWithText(), () => "original.jpg");
		for (const background of [
			null,
			"#FFFFFF",
			"#2F6BFF",
			GRADIENT_PRESETS[0].background,
			GRADIENT_PRESETS[4].background,
		]) {
			const loaded = parseSavedProject(
				savedJson({ document: { ...photo, background } }),
			);
			assert.ok(loaded);
			assert.deepEqual(loaded.document.background, background);
		}
	});

	test("keeps PROJECT_VERSION at 6 and exposes kind and layerCount", () => {
		assert.equal(PROJECT_VERSION, 6);

		const photoDoc = documentWithText("TOP", "BOTTOM");
		const photoSummary = summarize({
			createdAt: 100,
			updatedAt: 200,
			document: photoDoc,
		});
		assert.equal(
			JSON.parse(photoSummary).version,
			`6.6.${THUMBNAIL_DRAWING_VERSION}`,
		);
		const listedPhoto = listedProject("p1", photoSummary);
		assert.ok(listedPhoto && listedPhoto.status === "ready");
		assert.equal(listedPhoto.kind, "Photo");
		assert.equal(listedPhoto.layerCount, 3);

		const blankDoc = createBlankDocument(1080, 1920, "#FFFFFF");
		const blankSummary = summarize({
			createdAt: 100,
			updatedAt: 200,
			document: blankDoc,
		});
		const listedBlank = listedProject("p2", blankSummary);
		assert.ok(listedBlank && listedBlank.status === "ready");
		assert.equal(listedBlank.kind, "Canvas");
		assert.equal(listedBlank.layerCount, 0);

		const stickerCanvas = createBlankDocument(1080, 1080, null);
		stickerCanvas.layers.push(
			createStickerLayer(stickerCanvas, "file:///sticker.png", 500, 500, false),
		);
		const listedSticker = listedProject(
			"p3",
			summarize({ createdAt: 100, updatedAt: 200, document: stickerCanvas }),
		);
		assert.ok(listedSticker && listedSticker.status === "ready");
		assert.equal(listedSticker.kind, "Canvas");
		assert.equal(listedSticker.layerCount, 1);
	});

	test("carries template only when true in summaries and listings", () => {
		const document = documentWithText("TEMPLATE");
		const regular = summarize({ createdAt: 100, updatedAt: 200, document });
		assert.equal("template" in JSON.parse(regular), false);
		const regularListed = listedProject("p1", regular);
		assert.ok(regularListed && regularListed.status === "ready");
		assert.equal("template" in regularListed, false);

		const explicitFalse = summarize({
			createdAt: 100,
			updatedAt: 200,
			document,
			template: false,
		});
		assert.equal("template" in JSON.parse(explicitFalse), false);

		const template = summarize({
			createdAt: 100,
			updatedAt: 200,
			document,
			template: true,
		});
		assert.equal(JSON.parse(template).template, true);
		const templateListed = listedProject("p2", template);
		assert.ok(templateListed && templateListed.status === "ready");
		assert.equal(templateListed.template, true);

		const malformed = JSON.stringify({
			...JSON.parse(regular),
			template: "yes",
		});
		assert.equal(listedProject("p3", malformed), null);
	});

	test("rejects stale 6.1 summaries and invalid layerCount so they rebuild", () => {
		const valid = JSON.parse(
			summarize({
				createdAt: 100,
				updatedAt: 200,
				document: documentWithText(),
			}),
		);
		assert.equal(
			listedProject("stale", JSON.stringify({ ...valid, version: "6.1" })),
			null,
		);
		const { layerCount: _missing, ...withoutCount } = valid;
		assert.equal(listedProject("missing", JSON.stringify(withoutCount)), null);
		for (const badCount of [-1, 1.5, Number.NaN, "2"]) {
			assert.equal(
				listedProject(
					"bad",
					JSON.stringify({ ...valid, layerCount: badCount }),
				),
				null,
			);
		}
	});
});

describe("thumbnails of projects with a redaction", () => {
	const url = "data:image/jpeg;base64,AA";

	function redacted(hidden = false): EditorDocument {
		const document = documentWithText("SECRET");
		document.layers.push({
			...createRedactionBox(
				{ x: 0, y: 0, width: 100, height: 50 },
				{ type: "solid", color: "#000000" },
			),
			hidden,
		});
		return document;
	}

	function listed(
		document: EditorDocument,
		drawingVersion?: number,
		drawnAt = 200,
	) {
		const summary = summarize({
			createdAt: 100,
			updatedAt: 200,
			document,
			thumbnail: { url, updatedAt: drawnAt, drawingVersion },
		});
		const project = listedProject("p1", summary);
		assert.ok(project && project.status === "ready");
		return { summary, project };
	}

	test("leaves out one that older drawing code made, hidden redaction or not", () => {
		for (const hidden of [false, true]) {
			for (const version of [undefined, 0, 1, 2]) {
				const { summary, project } = listed(redacted(hidden), version);
				assert.equal(summary.includes(url), false);
				assert.equal(project.thumbnail, null);
				assert.equal(project.thumbnailOutdated, true);
			}
		}
	});

	test("keeps one that current drawing code made", () => {
		const { project } = listed(redacted(), THUMBNAIL_DRAWING_VERSION);
		assert.equal(project.thumbnail, url);
		assert.equal(project.thumbnailOutdated, false);
	});

	test("keeps an older one when nothing is redacted", () => {
		const { project } = listed(documentWithText("TOP"));
		assert.equal(project.thumbnail, url);
		assert.equal(project.thumbnailOutdated, false);
	});

	test("leaves out one older than the document, hidden redaction or not", () => {
		for (const hidden of [false, true]) {
			const { summary, project } = listed(
				redacted(hidden),
				THUMBNAIL_DRAWING_VERSION,
				199,
			);
			assert.equal(summary.includes(url), false);
			assert.equal(project.thumbnail, null);
			assert.equal(project.thumbnailOutdated, true);
		}
	});

	test("keeps an outdated one when nothing is redacted", () => {
		const document = documentWithText("TOP");
		const { project } = listed(document, THUMBNAIL_DRAWING_VERSION, 199);
		assert.equal(project.thumbnail, url);
		assert.equal(project.thumbnailOutdated, true);
	});

	test("leaves out an older drawing of a loupe", () => {
		const document = documentWithText("TOP");
		document.layers.push(
			createLoupeLayer({ x: 0, y: 0, width: 100, height: 100 }),
		);
		for (const version of [undefined, 1]) {
			const { project } = listed(document, version);
			assert.equal(project.thumbnail, null);
			assert.equal(project.thumbnailOutdated, true);
		}
		const { project } = listed(document, THUMBNAIL_DRAWING_VERSION);
		assert.equal(project.thumbnail, url);
	});

	test("remakes a summary saved before drawing versions", () => {
		const { summary } = listed(documentWithText("TOP"));
		const old = { ...JSON.parse(summary), version: "6.4" };
		assert.equal(listedProject("p1", JSON.stringify(old)), null);
	});

	test("drops a thumbnail whose drawing version isn't a number", () => {
		const thumbnail = { url, updatedAt: 2, drawingVersion: "1" };
		const project = parseSavedProject(
			savedJson({ thumbnail: thumbnail as never }),
		);
		assert.ok(project);
		assert.equal(project.thumbnail, undefined);
	});
});
