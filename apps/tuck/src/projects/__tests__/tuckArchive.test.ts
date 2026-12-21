/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	createBlankDocument,
	createDocumentFromImage,
	createDrawingLayer,
	createMaskedRedaction,
	createRedactionBox,
	createShapeLayer,
	createStickerLayer,
	createTextLayer,
	type EditorDocument,
	type ImageLayer,
} from "@/editor/core";
import type { Layer } from "@/editor/layers/layer";
import {
	imageFiles,
	mapImageUris,
	PROJECT_VERSION,
	type SavedProject,
} from "../projectFile";
import { decodeUtf8, encodeUtf8, packZip, unpackZip } from "../storedZip";
import {
	packTuckArchive,
	TUCK_ARCHIVE_FORMAT,
	TUCK_ARCHIVE_VERSION,
	tuckArchiveFileName,
	unpackTuckArchive,
} from "../tuckArchive";

const INVALID = /isn't a valid Tuck project/i;
const NEWER = /newer version of Tuck/i;
const MISSING = /missing one of its photos/i;

function fileBytes(seed: number, length = 64): Uint8Array {
	const data = new Uint8Array(length);
	for (let i = 0; i < length; i++) {
		data[i] = (seed * 37 + i * 13) & 0xff;
	}
	return data;
}

function multiLayerDocument() {
	const document = createDocumentFromImage(
		"file:///photo.jpg",
		4000,
		3000,
		true,
	);
	const photo = document.layers[0] as ImageLayer;
	const sticker = createStickerLayer(
		document,
		"file:///sticker.png",
		512,
		512,
		false,
	);
	const masked = createMaskedRedaction(
		photo,
		"file:///selection.png",
		{ x: 10, y: 20, width: 300, height: 400 },
		{ type: "blur", radius: 24 },
	);
	const fill = {
		uri: "file:///fill.png",
		x: 0,
		y: 10,
		width: 128,
		height: 128,
	};
	document.layers[0] = { ...photo, fills: [fill] };
	const text = createTextLayer(document, "Caption");
	const shape = createShapeLayer(
		"rectangle",
		{ x: 50, y: 60, rotation: 0.5, width: 200, height: 100 },
		{ color: "#0A84FF", strokeWidth: 12 },
	);
	const drawing = createDrawingLayer({
		type: "pen",
		color: "#FF3B30",
		width: 12,
		points: [0, 0, 100, 50],
	});
	document.layers.push(sticker, masked, text, shape, drawing);
	document.groups = [
		{
			id: "group-1",
			name: "Group 1",
			layerIds: [sticker.id, masked.id],
		},
	];
	const names = new Map([
		["file:///photo.jpg", "original.jpg"],
		["file:///sticker.png", "image-sticker-1.png"],
		["file:///selection.png", "image-mask-1.png"],
		["file:///fill.png", "image-fill-1.png"],
	]);
	return mapImageUris(document, (uri) => {
		const mapped = names.get(uri);
		assert.ok(mapped, uri);
		return mapped;
	});
}

function fixtureProject(document = multiLayerDocument()): SavedProject {
	return {
		version: PROJECT_VERSION,
		createdAt: 1000,
		updatedAt: 2000,
		document,
		thumbnail: { url: "data:image/jpeg;base64,AA", updatedAt: 2000 },
		name: "Trip",
	};
}

function fixtureFiles(): Map<string, Uint8Array> {
	return new Map([
		["original.jpg", fileBytes(1, 4096)],
		["image-sticker-1.png", fileBytes(2, 512)],
		["image-mask-1.png", fileBytes(3, 256)],
		["image-fill-1.png", fileBytes(4, 128)],
		["image-orphan-1.png", fileBytes(5, 1024)],
	]);
}

function rawArchive(
	projectJson: string,
	files: Record<string, Uint8Array> = {},
	manifestOverrides: Record<string, unknown> = {},
): Uint8Array {
	const manifest = {
		format: TUCK_ARCHIVE_FORMAT,
		archiveVersion: TUCK_ARCHIVE_VERSION,
		projectVersion: PROJECT_VERSION,
		...manifestOverrides,
	};
	return packZip([
		{
			name: "manifest.json",
			data: encodeUtf8(JSON.stringify(manifest)),
		},
		{ name: "project.json", data: encodeUtf8(projectJson) },
		...Object.entries(files).map(([name, data]) => ({ name, data })),
	]);
}

function replaceAll(archive: Uint8Array, from: string, to: string): Uint8Array {
	const needle = encodeUtf8(from);
	const replacement = encodeUtf8(to);
	assert.equal(needle.length, replacement.length);
	const output = archive.slice();
	for (let i = 0; i <= output.length - needle.length; i++) {
		let matches = true;
		for (let j = 0; j < needle.length; j++) {
			if (output[i + j] !== needle[j]) {
				matches = false;
				break;
			}
		}
		if (!matches) continue;
		output.set(replacement, i);
		i += needle.length - 1;
	}
	return output;
}

describe("packTuckArchive and unpackTuckArchive", () => {
	test("round-trips a multi-layer project with exact image bytes and strips transient data", () => {
		const project = fixtureProject();
		const files = fixtureFiles();
		const packed = packTuckArchive(project, files);

		const zip = unpackZip(packed);
		const referenced = [...imageFiles(project.document)].sort();
		assert.deepEqual(
			[...zip.keys()],
			["manifest.json", "project.json", ...referenced],
		);
		const manifestEntry = zip.get("manifest.json");
		const projectEntry = zip.get("project.json");
		assert.ok(manifestEntry && projectEntry);
		assert.deepEqual(JSON.parse(decodeUtf8(manifestEntry)), {
			format: TUCK_ARCHIVE_FORMAT,
			archiveVersion: TUCK_ARCHIVE_VERSION,
			projectVersion: PROJECT_VERSION,
		});
		const serialized = JSON.parse(decodeUtf8(projectEntry));
		assert.equal("thumbnail" in serialized, false);

		const unpacked = unpackTuckArchive(packed);
		assert.equal("thumbnail" in unpacked.project, false);
		assert.deepEqual(unpacked.project, {
			version: PROJECT_VERSION,
			createdAt: 1000,
			updatedAt: 2000,
			document: project.document,
			name: "Trip",
		});
		assert.equal(unpacked.project.document.layers.length, 6);
		assert.deepEqual(
			unpacked.project.document.layers.map((layer) => layer.type),
			["image", "image", "redaction", "text", "shape", "drawing"],
		);
		assert.equal(unpacked.project.document.groups?.length, 1);
		assert.deepEqual([...unpacked.files.keys()], referenced);
		for (const name of referenced) {
			assert.deepEqual(unpacked.files.get(name), files.get(name), name);
		}
		assert.equal(unpacked.files.has("image-orphan-1.png"), false);
	});

	test("round-trips blend modes on images, shapes, text, and drawings", () => {
		const document = multiLayerDocument();
		const blended: EditorDocument = {
			...document,
			layers: document.layers.map((layer): Layer => {
				switch (layer.type) {
					case "image":
						return {
							...layer,
							blend: layer.id === "photo" ? "screen" : "multiply",
						};
					case "text":
						return { ...layer, blend: "overlay" };
					case "shape":
						return { ...layer, blend: "darken" };
					case "drawing":
						return { ...layer, blend: "softLight" };
					default:
						return layer;
				}
			}),
		};
		const unpacked = unpackTuckArchive(
			packTuckArchive(fixtureProject(blended), fixtureFiles()),
		);
		assert.deepEqual(unpacked.project.document, blended);
		assert.deepEqual(
			unpacked.project.document.layers.flatMap((layer) =>
				layer.blend === undefined ? [] : [[layer.type, layer.blend]],
			),
			[
				["image", "screen"],
				["image", "multiply"],
				["text", "overlay"],
				["shape", "darken"],
				["drawing", "softLight"],
			],
		);
	});

	test("round-trips an image shape mask", () => {
		const document = multiLayerDocument();
		const photo = document.layers[0] as ImageLayer;
		document.layers[0] = { ...photo, shapeMask: "circle" };
		const unpacked = unpackTuckArchive(
			packTuckArchive(fixtureProject(document), fixtureFiles()),
		);
		assert.deepEqual(unpacked.project.document, document);
		assert.equal(
			(unpacked.project.document.layers[0] as ImageLayer).shapeMask,
			"circle",
		);
	});

	test("round-trips an image crop", () => {
		const document = multiLayerDocument();
		const photo = document.layers[0] as ImageLayer;
		const crop = { x: 0.1, y: 0.2, width: 0.5, height: 0.6 };
		document.layers[0] = { ...photo, crop };
		const unpacked = unpackTuckArchive(
			packTuckArchive(fixtureProject(document), fixtureFiles()),
		);
		assert.deepEqual(unpacked.project.document, document);
		assert.deepEqual(
			(unpacked.project.document.layers[0] as ImageLayer).crop,
			crop,
		);
	});

	test("round-trips a photo slot, leaves old shapes without it, and rejects invalid photoSlot", () => {
		const document = createBlankDocument(800, 600, null);
		document.layers.push(
			createShapeLayer(
				"rectangle",
				{ x: 200, y: 300, rotation: 0, width: 240, height: 140 },
				{
					color: "#18191A",
					strokeWidth: 10,
					cornerRadius: 20,
					photoSlot: true,
				},
			),
		);
		const unpacked = unpackTuckArchive(
			packTuckArchive(fixtureProject(document), new Map()),
		);
		assert.deepEqual(unpacked.project.document, document);
		const loadedSlot = unpacked.project.document.layers[0];
		assert.ok(loadedSlot?.type === "shape" && loadedSlot.shape === "rectangle");
		assert.equal(loadedSlot.photoSlot, true);

		const legacy = createBlankDocument(800, 600, null);
		legacy.layers.push(
			createShapeLayer(
				"rectangle",
				{ x: 200, y: 300, rotation: 0, width: 240, height: 140 },
				{ color: "#18191A", strokeWidth: 10 },
			),
		);
		const oldUnpacked = unpackTuckArchive(
			packTuckArchive(fixtureProject(legacy), new Map()),
		);
		assert.deepEqual(oldUnpacked.project.document, legacy);
		const oldShape = oldUnpacked.project.document.layers[0];
		assert.ok(oldShape?.type === "shape");
		assert.equal("photoSlot" in oldShape, false);

		const invalid = createBlankDocument(800, 600, null);
		invalid.layers.push({
			...createShapeLayer(
				"ellipse",
				{ x: 100, y: 100, rotation: 0, width: 100, height: 100 },
				{ color: "#18191A", strokeWidth: 8 },
			),
			photoSlot: true,
		} as never);
		assert.throws(
			() =>
				unpackTuckArchive(packTuckArchive(fixtureProject(invalid), new Map())),
			INVALID,
		);
	});

	test("round-trips a blank canvas project with no image files", () => {
		const document = createBlankDocument(1080, 1080, "#FFFFFF");
		const project = fixtureProject(document);
		const packed = packTuckArchive(project, new Map());
		const unpacked = unpackTuckArchive(packed);
		assert.equal(unpacked.files.size, 0);
		assert.equal("thumbnail" in unpacked.project, false);
		assert.deepEqual(unpacked.project.document, document);
		assert.equal(unpacked.project.name, "Trip");
	});

	test("round-trips template status and omits template for regular projects", () => {
		const document = createBlankDocument(1080, 1080, "#FFFFFF");
		const templateProject: SavedProject = {
			...fixtureProject(document),
			template: true,
		};
		const templatePacked = packTuckArchive(templateProject, new Map());
		const templateEntry = unpackZip(templatePacked).get("project.json");
		assert.ok(templateEntry);
		assert.equal(JSON.parse(decodeUtf8(templateEntry)).template, true);
		const unpackedTemplate = unpackTuckArchive(templatePacked);
		assert.equal(unpackedTemplate.project.template, true);

		const regularPacked = packTuckArchive(fixtureProject(document), new Map());
		const regularEntry = unpackZip(regularPacked).get("project.json");
		assert.ok(regularEntry);
		assert.equal("template" in JSON.parse(decodeUtf8(regularEntry)), false);
		const unpackedRegular = unpackTuckArchive(regularPacked);
		assert.equal("template" in unpackedRegular.project, false);
	});

	test("rejects non-image referenced filenames on pack", () => {
		const base = createDocumentFromImage("file:///photo.jpg", 10, 10, true);
		for (const name of ["../evil.png", "image-x.svg"]) {
			const document = mapImageUris(base, () => name);
			const files = new Map([[name, fileBytes(1)]]);
			assert.throws(
				() => packTuckArchive(fixtureProject(document), files),
				/Invalid image file name/,
				name,
			);
		}
	});

	test("rejects missing or empty referenced images on pack, ignoring orphans", () => {
		const project = fixtureProject();
		const missing = fixtureFiles();
		missing.delete("original.jpg");
		assert.throws(
			() => packTuckArchive(project, missing),
			/Missing image file: original\.jpg/,
		);

		const empty = fixtureFiles();
		empty.set("original.jpg", new Uint8Array(0));
		assert.throws(
			() => packTuckArchive(project, empty),
			/Image file is empty: original\.jpg/,
		);

		const withOrphan = fixtureFiles();
		withOrphan.set("not-an-image.bin", new Uint8Array(4));
		const unpacked = unpackTuckArchive(packTuckArchive(project, withOrphan));
		assert.equal(unpacked.files.has("not-an-image.bin"), false);
	});

	test("rejects a missing photo on unpack", () => {
		const project = fixtureProject();
		const document = project.document;
		const referenced = [...imageFiles(document)];
		const files: Record<string, Uint8Array> = {};
		for (const name of referenced) {
			if (name !== "original.jpg") files[name] = fileBytes(7, 32);
		}
		const projectJson = JSON.stringify({
			version: PROJECT_VERSION,
			createdAt: 1,
			updatedAt: 2,
			document,
		});
		assert.throws(
			() => unpackTuckArchive(rawArchive(projectJson, files)),
			MISSING,
		);
	});

	test("rejects empty referenced image bytes and non-image referenced names on unpack", () => {
		const project = fixtureProject();
		const referenced = [...imageFiles(project.document)];
		const files: Record<string, Uint8Array> = {};
		for (const name of referenced) {
			if (name !== "original.jpg") files[name] = fileBytes(7, 32);
		}
		files["original.jpg"] = new Uint8Array(0);
		const projectJson = JSON.stringify({
			version: PROJECT_VERSION,
			createdAt: 1,
			updatedAt: 2,
			document: project.document,
		});
		assert.throws(
			() => unpackTuckArchive(rawArchive(projectJson, files)),
			MISSING,
		);

		const evilDocument = mapImageUris(
			createDocumentFromImage("file:///photo.jpg", 10, 10, true),
			() => "evil.svg",
		);
		const evilJson = JSON.stringify({
			version: PROJECT_VERSION,
			createdAt: 1,
			updatedAt: 2,
			document: evilDocument,
		});
		assert.throws(
			() =>
				unpackTuckArchive(
					rawArchive(evilJson, { "evil.svg": fileBytes(1, 32) }),
				),
			INVALID,
		);
	});

	test("rejects malformed manifests and project entries", () => {
		const document = createBlankDocument(100, 100, "#FFFFFF");
		const projectJson = JSON.stringify({
			version: PROJECT_VERSION,
			createdAt: 1,
			updatedAt: 2,
			document,
		});
		const manifest = encodeUtf8(
			JSON.stringify({
				format: TUCK_ARCHIVE_FORMAT,
				archiveVersion: TUCK_ARCHIVE_VERSION,
				projectVersion: PROJECT_VERSION,
			}),
		);
		const project = encodeUtf8(projectJson);

		assert.throws(
			() =>
				unpackTuckArchive(packZip([{ name: "project.json", data: project }])),
			INVALID,
		);
		for (const data of [
			encodeUtf8("{"),
			encodeUtf8("[]"),
			encodeUtf8("null"),
		]) {
			assert.throws(
				() =>
					unpackTuckArchive(
						packZip([
							{ name: "manifest.json", data },
							{ name: "project.json", data: project },
						]),
					),
				INVALID,
			);
		}
		for (const archiveVersion of [0, -1, 1.5, "1"]) {
			assert.throws(
				() =>
					unpackTuckArchive(rawArchive(projectJson, {}, { archiveVersion })),
				INVALID,
				String(archiveVersion),
			);
		}
		assert.throws(
			() =>
				unpackTuckArchive(packZip([{ name: "manifest.json", data: manifest }])),
			INVALID,
		);
		assert.throws(() => unpackTuckArchive(rawArchive("{")), INVALID);
		assert.throws(() => unpackTuckArchive(rawArchive("[]")), INVALID);
	});

	test("omits an undefined project name on pack and unpack", () => {
		const document = createBlankDocument(1080, 1080, "#FFFFFF");
		const project: SavedProject = {
			...fixtureProject(document),
			name: undefined,
		};
		const packed = packTuckArchive(project, new Map());
		const entry = unpackZip(packed).get("project.json");
		assert.ok(entry);
		const serialized = JSON.parse(decodeUtf8(entry));
		assert.equal("name" in serialized, false);
		const unpacked = unpackTuckArchive(packed);
		assert.equal("name" in unpacked.project, false);
		assert.equal(unpacked.project.name, undefined);
	});

	test("rejects unknown extra entries in an archive", () => {
		const document = createBlankDocument(100, 100, "#FFFFFF");
		const projectJson = JSON.stringify({
			version: PROJECT_VERSION,
			createdAt: 1,
			updatedAt: 2,
			document,
		});
		assert.throws(
			() =>
				unpackTuckArchive(
					rawArchive(projectJson, {
						"image-extra-1.png": fileBytes(1, 10),
					}),
				),
			INVALID,
		);
		assert.throws(
			() =>
				unpackTuckArchive(
					rawArchive(projectJson, { "notes.txt": encodeUtf8("hello") }),
				),
			INVALID,
		);
	});

	test("rejects corrupt or path-traversal archives", () => {
		const project = fixtureProject();
		const files = fixtureFiles();
		const packed = packTuckArchive(project, files);
		assert.throws(
			() => unpackTuckArchive(packed.slice(0, packed.length - 4)),
			INVALID,
		);
		assert.throws(() => unpackTuckArchive(packed.slice(0, 10)), INVALID);

		const blank = createBlankDocument(100, 100, "#FFFFFF");
		const projectJson = JSON.stringify({
			version: PROJECT_VERSION,
			createdAt: 1,
			updatedAt: 2,
			document: blank,
		});
		const extra = rawArchive(projectJson, {
			aaaaaaaaaaaaaaaa: fileBytes(1, 10),
		});
		assert.throws(
			() =>
				unpackTuckArchive(
					replaceAll(extra, "aaaaaaaaaaaaaaaa", "../evil/00000000"),
				),
			INVALID,
		);
	});

	test("rejects newer archive and project versions with clear messages", () => {
		const document = createBlankDocument(100, 100, "#FFFFFF");
		const projectJson = JSON.stringify({
			version: PROJECT_VERSION,
			createdAt: 1,
			updatedAt: 2,
			document,
		});
		assert.throws(
			() =>
				unpackTuckArchive(
					rawArchive(
						projectJson,
						{},
						{
							archiveVersion: TUCK_ARCHIVE_VERSION + 1,
						},
					),
				),
			NEWER,
		);
		assert.throws(
			() =>
				unpackTuckArchive(
					rawArchive(
						JSON.stringify({
							version: PROJECT_VERSION + 1,
							createdAt: 1,
							updatedAt: 2,
							document,
						}),
					),
				),
			NEWER,
		);
		assert.throws(
			() =>
				unpackTuckArchive(
					rawArchive(
						projectJson,
						{},
						{
							format: "not-tuck",
						},
					),
				),
			INVALID,
		);
	});

	test("upgrades legacy v5 and v6 project.json inside an archive", () => {
		const document = multiLayerDocument();
		const box = createRedactionBox(
			{ x: 0, y: 0, width: 40, height: 20 },
			{ type: "solid", color: "#000000" },
		);
		const findDocument = {
			...document,
			layers: [...document.layers, box],
			groups: [
				{
					id: "find-group",
					name: "Find results",
					layerIds: [box.id],
				},
			],
		};
		const files = fixtureFiles();
		const fileRecord: Record<string, Uint8Array> = {};
		for (const name of imageFiles(findDocument)) {
			const data = files.get(name);
			assert.ok(data);
			fileRecord[name] = data;
		}

		const v5Json = JSON.stringify({
			version: 5,
			createdAt: 10,
			updatedAt: 20,
			document: {
				...findDocument,
				groups: findDocument.groups.map(({ id, name, layerIds }) => ({
					id,
					name,
					layerIds,
				})),
			},
		});
		const fromV5 = unpackTuckArchive(
			rawArchive(v5Json, fileRecord, { projectVersion: 5 }),
		);
		assert.equal(fromV5.project.version, PROJECT_VERSION);
		assert.equal(fromV5.project.document.groups?.[0].from, "find");
		assert.deepEqual(
			fromV5.files.get("original.jpg"),
			files.get("original.jpg"),
		);

		const v6Json = JSON.stringify({
			version: 6,
			createdAt: 10,
			updatedAt: 20,
			document,
		});
		const fromV6 = unpackTuckArchive(
			rawArchive(v6Json, fileRecord, { projectVersion: 6 }),
		);
		assert.equal(fromV6.project.version, PROJECT_VERSION);
		assert.deepEqual(fromV6.project.document, document);
	});
});

describe("tuckArchiveFileName", () => {
	test("sanitizes punctuation and path separators", () => {
		assert.equal(
			tuckArchiveFileName("Trip: Rome/2024?"),
			"Trip Rome 2024.tuck",
		);
		assert.equal(
			tuckArchiveFileName('a<b>c:d"e/f\\g|h*i?j'),
			"a b c d e f g h i j.tuck",
		);
		assert.equal(tuckArchiveFileName("..\\..\\evil"), "evil.tuck");
		assert.equal(tuckArchiveFileName("a---b"), "a-b.tuck");
		assert.equal(tuckArchiveFileName("  hello   world  "), "hello world.tuck");
		assert.equal(tuckArchiveFileName("a\nb\tc"), "a b c.tuck");
	});

	test("strips an existing .tuck suffix and falls back when empty", () => {
		assert.equal(tuckArchiveFileName("Trip.tuck"), "Trip.tuck");
		assert.equal(tuckArchiveFileName("Trip.TUCK"), "Trip.tuck");
		assert.equal(tuckArchiveFileName(""), "tuck-project.tuck");
		assert.equal(tuckArchiveFileName("   "), "tuck-project.tuck");
		assert.equal(tuckArchiveFileName("///"), "tuck-project.tuck");
		assert.equal(tuckArchiveFileName(" .tuck "), "tuck-project.tuck");
	});

	test("caps long labels at a safe length and trims dots and spaces", () => {
		const long = tuckArchiveFileName("a".repeat(200));
		assert.ok(long.length <= 60);
		assert.ok(long.endsWith(".tuck"));
		const trailing = tuckArchiveFileName("Trip ...   ");
		assert.equal(trailing, "Trip.tuck");
	});

	test("caps surrogate pairs without splitting them", () => {
		const loneSurrogate =
			/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
		for (const label of ["😀".repeat(28), `${"a".repeat(54)}😀`]) {
			const name = tuckArchiveFileName(label);
			assert.equal(loneSurrogate.test(name), false, JSON.stringify(name));
			assert.ok(name.endsWith(".tuck"), name);
			const base = name.slice(0, -".tuck".length);
			assert.ok([...base].length <= 55, `${[...base].length}`);
		}
	});
});
