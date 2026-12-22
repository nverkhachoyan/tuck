/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	createBlankDocument,
	type EditorDocument,
} from "../../../document/document";
import { softShadow } from "../../shadow";
import {
	type BoxShape,
	createShapeLayer,
	type ShapeLayer,
	shapeShadowScale,
} from "../../shape/shape";
import {
	createImageLayer,
	type ImageLayer,
	imageCornerRadius,
	imageShadowScale,
	isImageLayer,
	withImageStyle,
} from "../image";
import { imageVisibleSize } from "../imageCrop";
import {
	emptySlotsInReadingOrder,
	fillPhotoSlot,
	replaceImage,
	type SlotImage,
} from "../photoSlots";

const CANVAS = { width: 1000, height: 800 };

function assertClose(actual: number, expected: number, epsilon = 1e-6): void {
	assert.ok(
		Math.abs(actual - expected) <= epsilon,
		`expected ${actual} to be within ${epsilon} of ${expected}`,
	);
}

function slotAt(
	x: number,
	y: number,
	width = 200,
	height = 100,
	style: Parameters<typeof createShapeLayer>[2] = {
		color: "#18191A",
		strokeWidth: 8,
		photoSlot: true,
	},
): BoxShape {
	return createShapeLayer(
		"rectangle",
		{ x, y, rotation: 0, width, height },
		style,
	) as BoxShape;
}

describe("fillPhotoSlot", () => {
	test("crops a portrait image to a landscape slot and carries slot transform, style, and shadow", () => {
		const baseSlot = slotAt(500, 300, 400, 200, {
			color: "#FF3B30",
			strokeWidth: 12,
			fillMode: "filled",
			fill: "#FFFFFF",
			cornerRadius: 40,
			photoSlot: true,
			label: "Ignored slot label",
			labelStyle: { font: "serif", color: "#000000" },
		});
		const slot: BoxShape = {
			...baseSlot,
			id: "slot-1",
			name: "Portrait slot",
			opacity: 0.6,
			blend: "multiply",
			hidden: true,
			locked: true,
			shadow: softShadow("#000000"),
			transform: {
				x: 500,
				y: 300,
				scaleX: 2,
				scaleY: 1,
				rotation: 0.4,
			},
		};
		const image: SlotImage = {
			uri: "file:///portrait.jpg",
			width: 600,
			height: 900,
			opaque: true,
		};

		const filled = fillPhotoSlot(slot, image);
		assert.equal(filled.type, "image");
		assert.equal(filled.id, "slot-1");
		assert.equal(filled.name, "Portrait slot");
		assert.equal(filled.uri, image.uri);
		assert.equal(filled.width, 600);
		assert.equal(filled.height, 900);
		assert.equal(filled.opaque, true);
		assert.equal(filled.hidden, false);
		assert.equal(filled.locked, false);
		assert.equal(filled.flipped, false);
		assert.equal(filled.opacity, 0.6);
		assert.equal(filled.blend, "multiply");

		assert.equal(filled.crop?.x, 0);
		assertClose(filled.crop?.y ?? 0, 5 / 12);
		assert.equal(filled.crop?.width, 1);
		assertClose(filled.crop?.height ?? 0, 1 / 6);

		const scale = 800 / 600;
		assert.equal(filled.transform.x, slot.transform.x);
		assert.equal(filled.transform.y, slot.transform.y);
		assert.equal(filled.transform.rotation, slot.transform.rotation);
		assertClose(filled.transform.scaleX, scale);
		assertClose(filled.transform.scaleY, scale);

		// Slot radius 40 local px * min scale 1 = 40 doc px, divided by image scale.
		assertClose(filled.cornerRadius ?? 0, 40 / scale);
		assertClose(imageCornerRadius(filled), 40 / scale);

		const expectedBlurDoc = 0.12 * shapeShadowScale(slot) * Math.sqrt(2);
		const expectedOffsetDoc = 0.04 * shapeShadowScale(slot) * Math.sqrt(2);
		const shadowScale = imageShadowScale(filled) * scale;
		assert.ok(filled.shadow);
		assertClose((filled.shadow?.blur ?? 0) * shadowScale, expectedBlurDoc);
		assertClose((filled.shadow?.offsetY ?? 0) * shadowScale, expectedOffsetDoc);
		assert.equal(filled.shadow?.color, "#000000");
		assert.equal(filled.shadow?.offsetX, 0);

		assert.equal("fill" in filled, false);
		assert.equal("fillMode" in filled, false);
		assert.equal("strokeWidth" in filled, false);
		assert.equal("color" in filled, false);
		assert.equal("label" in filled, false);
		assert.equal("labelStyle" in filled, false);
		assert.equal("photoSlot" in filled, false);
	});

	test("crops a landscape image to a portrait slot and fills its document box uniformly", () => {
		const slot = slotAt(250, 400, 200, 400);
		const image: SlotImage = {
			uri: "file:///landscape.jpg",
			width: 1200,
			height: 600,
			opaque: false,
		};

		const filled = fillPhotoSlot(slot, image);
		assert.equal(filled.opaque, false);
		assertClose(filled.crop?.x ?? 0, 0.375);
		assert.equal(filled.crop?.y, 0);
		assertClose(filled.crop?.width ?? 0, 0.25);
		assert.equal(filled.crop?.height, 1);
		const scale = 200 / 300;
		assertClose(filled.transform.scaleX, scale);
		assertClose(filled.transform.scaleY, scale);
		const visible = imageVisibleSize(filled);
		assert.ok(filled.crop);
		assertClose(visible.width * filled.transform.scaleX, 200);
		assertClose(visible.height * filled.transform.scaleY, 400);
		assert.equal("cornerRadius" in filled, false);
		assert.equal("shadow" in filled, false);
	});
});

describe("replaceImage", () => {
	test("keeps the visible frame, flips, framing, adjustments, opacity, and blend while rescaling shadow", () => {
		const source: ImageLayer = {
			...createImageLayer(CANVAS, "file:///old.jpg", 800, 600, true),
			id: "image-1",
			name: "Hero",
			transform: {
				x: 300,
				y: 200,
				scaleX: 2,
				scaleY: 1.5,
				rotation: 0.3,
			},
			flipped: true,
			flippedY: true,
			resizable: true,
			opacity: 0.8,
			blend: "screen",
			adjustments: {
				brightness: 0.2,
				contrast: -0.1,
				saturation: 0.3,
				temperature: 0.4,
			},
			cornerRadius: 24,
			borderColor: "#FFFFFF",
			borderWidth: 8,
			shadow: softShadow("#111111"),
			chrome: { style: "browser", theme: "dark", title: "  My   Title  " },
			fills: [{ uri: "file:///fill.png", x: 0, y: 0, width: 10, height: 10 }],
		};
		const image: SlotImage = {
			uri: "file:///new.jpg",
			width: 1200,
			height: 1600,
			opaque: false,
		};

		const replaced = replaceImage(source, image);
		assert.equal(replaced.id, "image-1");
		assert.equal(replaced.name, "Hero");
		assert.equal(replaced.uri, image.uri);
		assert.equal(replaced.width, 1200);
		assert.equal(replaced.height, 1600);
		assert.equal(replaced.opaque, false);
		assert.equal(replaced.flipped, true);
		assert.equal(replaced.flippedY, true);
		assert.equal(replaced.resizable, true);
		assert.equal(replaced.opacity, 0.8);
		assert.equal(replaced.blend, "screen");
		assert.deepEqual(replaced.adjustments, source.adjustments);
		assert.equal("fills" in replaced, false);

		const expectedScale = 1600 / 1200;
		assert.equal(replaced.transform.x, 300);
		assert.equal(replaced.transform.y, 200);
		assert.equal(replaced.transform.rotation, 0.3);
		assertClose(replaced.transform.scaleX, expectedScale);
		assertClose(replaced.transform.scaleY, expectedScale);
		assertClose(replaced.crop?.y ?? 0, 0.2890625);
		assertClose(replaced.crop?.height ?? 0, 0.421875);
		assert.equal(replaced.crop?.x, 0);
		assert.equal(replaced.crop?.width, 1);

		const visible = imageVisibleSize(replaced);
		assertClose(visible.width * replaced.transform.scaleX, 1600);
		assertClose(visible.height * replaced.transform.scaleY, 900);

		assertClose(replaced.cornerRadius ?? 0, 27);
		assert.equal(replaced.borderColor, "#FFFFFF");
		assertClose(replaced.borderWidth ?? 0, 9);
		assert.deepEqual(replaced.chrome, {
			style: "browser",
			theme: "dark",
			title: "My Title",
		});

		const oldShadowScale = imageShadowScale(source) * Math.sqrt(2 * 1.5);
		const newShadowScale = imageShadowScale(replaced) * expectedScale;
		assert.ok(replaced.shadow);
		assertClose(
			(replaced.shadow?.blur ?? 0) * newShadowScale,
			0.12 * oldShadowScale,
		);
		assertClose(
			(replaced.shadow?.offsetY ?? 0) * newShadowScale,
			0.04 * oldShadowScale,
		);
	});

	test("uses the old visible frame for the crop and drops mask, maskStrokes, fills, sticker, and old crop", () => {
		const source: ImageLayer = {
			...createImageLayer(CANVAS, "file:///old.png", 500, 500, false),
			transform: { x: 100, y: 100, scaleX: 1, scaleY: 1, rotation: 0 },
			sticker: true,
			mask: "file:///mask.png",
			maskStrokes: [{ type: "pen", width: 4, points: [0, 0, 10, 10] }],
			fills: [{ uri: "file:///fill.png", x: 0, y: 0, width: 10, height: 10 }],
			crop: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
		};
		const image: SlotImage = {
			uri: "file:///new.jpg",
			width: 800,
			height: 400,
			opaque: true,
		};

		const replaced = replaceImage(source, image);
		assert.equal("sticker" in replaced, false);
		assert.equal("mask" in replaced, false);
		assert.equal("maskStrokes" in replaced, false);
		assert.equal("fills" in replaced, false);
		assertClose(replaced.crop?.x ?? 0, 0.25);
		assert.equal(replaced.crop?.y, 0);
		assertClose(replaced.crop?.width ?? 0, 0.5);
		assert.equal(replaced.crop?.height, 1);
		assertClose(replaced.transform.scaleX, 1.25);
		assertClose(replaced.transform.scaleY, 1.25);
		assert.equal("cornerRadius" in replaced, false);
		assert.equal("borderColor" in replaced, false);
		assert.equal("chrome" in replaced, false);
		assert.equal("shapeMask" in replaced, false);
	});

	test("keeps shapeMask when the old image had one", () => {
		const source = withImageStyle(
			createImageLayer(CANVAS, "file:///old.jpg", 800, 600, true),
			{ shapeMask: "circle" },
		);
		const replaced = replaceImage(source, {
			uri: "file:///new.jpg",
			width: 400,
			height: 400,
			opaque: true,
		});
		assert.equal(replaced.shapeMask, "circle");
		assert.equal("chrome" in replaced, false);
	});

	function thinBorderReplacedBy(
		from: { width: number; height: number },
		to: number,
	): ImageLayer {
		const source = withImageStyle(
			createImageLayer(from, "file:///old.jpg", from.width, from.height, true),
			{ borderColor: "#000000", borderWidth: 1 },
		);
		const unscaled = { ...source.transform, scaleX: 1, scaleY: 1 };
		return replaceImage(
			{ ...source, transform: unscaled },
			{ uri: "file:///icon.png", width: to, height: to, opaque: false },
		);
	}

	test("keeps a border that shrinks below the smallest stored width", () => {
		for (const [from, to] of [
			[{ width: 4000, height: 3000 }, 16],
			[{ width: 12000, height: 9000 }, 1],
		] as const) {
			const replaced = thinBorderReplacedBy(from, to);
			assert.equal(replaced.borderColor, "#000000");
			assert.equal(replaced.borderWidth, 0.01);
			assert.equal(isImageLayer(replaced), true);
		}
	});

	test("scales a border that stays above the smallest stored width", () => {
		const replaced = thinBorderReplacedBy({ width: 4000, height: 3000 }, 24);
		assert.equal(replaced.borderWidth, 0.01);
		assert.equal(
			thinBorderReplacedBy({ width: 4000, height: 3000 }, 400).borderWidth,
			0.1,
		);
	});
});

describe("emptySlotsInReadingOrder", () => {
	test("orders visible unlocked slots by median-height row bands and skips other layers", () => {
		const hidden = {
			...slotAt(20, 110, 200, 100),
			id: "hidden-slot",
			hidden: true,
		};
		const locked = {
			...slotAt(1180, 110, 200, 100),
			id: "locked-slot",
			locked: true,
		};
		const row1Left = { ...slotAt(200, 110, 200, 100), id: "row1-left" };
		const row1Right = { ...slotAt(800, 130, 200, 100), id: "row1-right" };
		const row2Left = { ...slotAt(300, 500, 200, 100), id: "row2-left" };
		const row2Right = { ...slotAt(700, 480, 200, 100), id: "row2-right" };
		const plain = {
			...createShapeLayer(
				"rectangle",
				{ x: 500, y: 110, rotation: 0, width: 200, height: 100 },
				{ color: "#18191A", strokeWidth: 8 },
			),
			id: "plain",
		};
		const ellipse = createShapeLayer(
			"ellipse",
			{ x: 500, y: 500, rotation: 0, width: 200, height: 100 },
			{ color: "#18191A", strokeWidth: 8 },
		);
		const document: EditorDocument = {
			...createBlankDocument(1200, 1000, null),
			layers: [
				hidden,
				row2Right,
				plain,
				row1Right,
				locked,
				row2Left,
				ellipse as ShapeLayer,
				row1Left,
			],
		};

		assert.deepEqual(
			emptySlotsInReadingOrder(document).map((slot) => slot.id),
			["row1-left", "row1-right", "row2-left", "row2-right"],
		);
		assert.deepEqual(
			emptySlotsInReadingOrder(createBlankDocument(100, 100, null)),
			[],
		);
	});
});
