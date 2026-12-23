/// <reference types="node" />
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, jest, test } from "@jest/globals";
import {
	AlphaType,
	ColorType,
	Skia,
	type SkPicture,
	type SkTypeface,
	type SkTypefaceFontProvider,
} from "react-native-skia";
import {
	type Point,
	type Transform,
	toDocumentSpace,
	toLayerSpace,
} from "../../document/geometry";
import { lineFrame } from "../../layers/shape/elbowRoute";
import {
	createShapeLayer,
	isLine,
	type LineRouting,
	type LineShape,
	shapeLabelFont,
	shapeLabelFontSize,
} from "../../layers/shape/shape";
import {
	estimateLineLabelPill,
	lineLabelPillPadding,
	lineMidpoint,
	shapeBox,
	shapeLabelTransform,
	shapeVisualBox,
} from "../../layers/shape/shapeGeometry";
import { shapeOutline } from "../../layers/shape/shapeHitTest";
import { hitTestDrawing } from "../../layers/strokes";
import { textFontFamily } from "../../layers/text/text";
import {
	layoutShapeLabel,
	shapeLabelCaretRect,
	shapeLabelHitTest,
	shapeLabelLivePicture,
	turnedLabelPicture,
} from "../shapeLabel";

let mockTypeface: SkTypeface;
let mockProvider: SkTypefaceFontProvider;

jest.mock("../fonts", () => ({
	...jest.requireActual<object>("../fonts"),
	getFontProvider: () => mockProvider,
	getTextTypeface: () => mockTypeface,
}));

beforeAll(() => {
	const bytes = new Uint8Array(
		readFileSync(
			resolve(__dirname, "../../../../assets/fonts/Inter-Regular.ttf"),
		),
	);
	const data = Skia.Data.fromBytes(bytes);
	const loaded = Skia.Typeface.MakeFromData(data);
	data.dispose();
	assert.ok(loaded);
	mockTypeface = loaded;
	mockProvider = Skia.TypefaceFontProvider.Make();
	mockProvider.registerFont(
		loaded,
		textFontFamily(shapeLabelFont(elbow(0, "x"))),
	);
});

const PILL_COLOR = "#0000FF";
const LABEL = "A long connector label";

function line(
	routing: LineRouting,
	rotation: number,
	label = LABEL,
	bend = 40,
): LineShape {
	const layer = createShapeLayer(
		"arrow",
		{ x: 400, y: 400, rotation, width: 500, height: 0 },
		{ color: PILL_COLOR, strokeWidth: 8, routing, bend, label },
	);
	assert.ok(isLine(layer));
	return layer;
}

const elbow = (rotation: number, label?: string) =>
	line("elbow", rotation, label);

const ROTATIONS = [0, Math.PI / 2, Math.PI, (-3 * Math.PI) / 4, 0.4];

const midOf = (layer: LineShape) =>
	lineMidpoint(layer.length / 2, layer.strokeWidth, layer, lineFrame(layer));

const SIDE = 800;

/** The canvas pixels a picture drawn in a layer's space covers, as an upright box. */
async function paintedBox(picture: SkPicture, transform: Transform) {
	const surface = Skia.Surface.MakeOffscreen(SIDE, SIDE);
	assert.ok(surface);
	const canvas = surface.getCanvas();
	canvas.clear(Skia.Color("transparent"));
	canvas.translate(transform.x, transform.y);
	canvas.rotate((transform.rotation * 180) / Math.PI, 0, 0);
	canvas.drawPicture(picture);
	surface.flush();
	const pixels = (await surface.makeImageSnapshot().readPixels(0, 0, {
		width: SIDE,
		height: SIDE,
		colorType: ColorType.RGBA_8888,
		alphaType: AlphaType.Unpremul,
	})) as Uint8Array;
	let minX = SIDE;
	let minY = SIDE;
	let maxX = 0;
	let maxY = 0;
	let count = 0;
	for (let y = 0; y < SIDE; y++) {
		for (let x = 0; x < SIDE; x++) {
			if (pixels[(y * SIDE + x) * 4 + 3] < 128) continue;
			count++;
			minX = Math.min(minX, x);
			minY = Math.min(minY, y);
			maxX = Math.max(maxX, x + 1);
			maxY = Math.max(maxY, y + 1);
		}
	}
	const width = maxX - minX;
	const height = maxY - minY;
	return {
		width,
		height,
		centerX: minX + width / 2,
		centerY: minY + height / 2,
		// How much of the upright box is painted: a tilted pill leaves most of it bare.
		filled: count / (width * height),
	};
}

function livePicture(layer: LineShape): SkPicture {
	const picture = shapeLabelLivePicture(
		layer.label ?? "",
		layer.shape,
		layer.length / 2,
		layer.strokeWidth / 2,
		layer.strokeWidth,
		layer,
		lineFrame(layer),
		shapeLabelFontSize(layer),
		"#FFFFFF",
		"center",
		PILL_COLOR,
		mockTypeface,
	);
	assert.ok(picture);
	return picture;
}

const near = (actual: number, expected: number, within: number, what: string) =>
	assert.ok(
		Math.abs(actual - expected) <= within,
		`${what}: ${actual} is not within ${within} of ${expected}`,
	);

/** A point `dx`, `dy` canvas units from the label's middle, in layer space. */
function fromMiddle(layer: LineShape, dx: number, dy: number): Point {
	const middle = toDocumentSpace(layer.transform, midOf(layer));
	return toLayerSpace(layer.transform, { x: middle.x + dx, y: middle.y + dy });
}

describe("an elbow's label", () => {
	for (const rotation of ROTATIONS) {
		describe(`on a line turned ${rotation.toFixed(2)}`, () => {
			test("is level on the canvas, at rest and mid-drag, at the line's middle", async () => {
				const layer = elbow(rotation);
				const layout = layoutShapeLabel(layer);
				assert.ok(layout);
				const pad = lineLabelPillPadding(shapeLabelFontSize(layer));
				const middle = toDocumentSpace(layer.transform, midOf(layer));
				const committed = await paintedBox(layout.picture, layer.transform);
				const live = await paintedBox(livePicture(layer), layer.transform);
				near(committed.width, layout.width + pad.x * 2, 2, "width");
				near(committed.height, layout.height + pad.y * 2, 2, "height");
				for (const painted of [committed, live]) {
					assert.ok(painted.filled > 0.9, `filled ${painted.filled}`);
					near(painted.centerX, middle.x, 1.5, "center x");
					near(painted.centerY, middle.y, 1.5, "center y");
				}
				near(live.width, committed.width, 8, "live width");
				near(live.height, committed.height, 8, "live height");
			});

			test("is hit at its end and missed just above it", () => {
				const layer = elbow(rotation);
				const pill = estimateLineLabelPill(layer);
				assert.ok(pill);
				const end = pill.width / 2 - pill.height / 2;
				const strokes = { strokes: shapeOutline(layer) };
				for (const side of [-1, 1]) {
					assert.ok(
						hitTestDrawing(strokes, fromMiddle(layer, side * end, 0), 0),
						`hit ${side}`,
					);
					assert.ok(
						!hitTestDrawing(
							strokes,
							fromMiddle(layer, side * end, -pill.height / 2 - 3),
							0,
						),
						`miss above ${side}`,
					);
				}
			});

			test("is covered by the visual box", () => {
				const layer = elbow(rotation);
				const pill = estimateLineLabelPill(layer);
				assert.ok(pill);
				const box = shapeVisualBox(layer);
				for (const x of [-pill.width / 2, pill.width / 2]) {
					for (const y of [-pill.height / 2, pill.height / 2]) {
						const corner = fromMiddle(layer, x, y);
						assert.ok(Math.abs(corner.x) <= box.halfWidth + 1e-6);
						assert.ok(Math.abs(corner.y) <= box.halfHeight + 1e-6);
					}
				}
			});

			test("places an upright caret that a tap there finds again", () => {
				const layer = elbow(rotation);
				const space = shapeLabelTransform(layer);
				for (const index of [0, 7, LABEL.length]) {
					const rect = shapeLabelCaretRect(layer, index);
					const top = toDocumentSpace(space, { x: rect.x, y: rect.y });
					const bottom = toDocumentSpace(space, {
						x: rect.x,
						y: rect.y + rect.height,
					});
					near(bottom.x, top.x, 1e-6, "upright");
					assert.ok(bottom.y > top.y);
					const canvasPoint = { x: top.x, y: (top.y + bottom.y) / 2 };
					assert.equal(
						shapeLabelHitTest(layer, toLayerSpace(space, canvasPoint)).index,
						index,
					);
				}
			});
		});
	}

	test("stays level when the line turns under its committed picture", async () => {
		for (const from of ROTATIONS) {
			const layer = elbow(from);
			const layout = layoutShapeLabel(layer);
			assert.ok(layout);
			for (const to of ROTATIONS) {
				const picture = turnedLabelPicture(
					layout.picture,
					layout.levelBounds,
					from - to,
				);
				// The same label, on the line now turned to `to`.
				const middle = midOf(layer);
				const transform = { ...layer.transform, rotation: to };
				const center = toDocumentSpace(transform, middle);
				const painted = await paintedBox(picture, transform);
				assert.ok(painted.filled > 0.9, `${from} to ${to}: ${painted.filled}`);
				near(painted.centerX, center.x, 1.5, "center x");
				near(painted.centerY, center.y, 1.5, "center y");
				near(
					painted.width,
					layout.levelBounds.maxX - layout.levelBounds.minX,
					2,
					"width",
				);
			}
		}
	});

	test("turns at once when the line's routing changes", () => {
		for (const routing of ["straight", "curved"] as const) {
			const layer = line(routing, 0.4);
			assert.deepEqual(shapeLabelTransform(layer), layer.transform);
		}
		const space = shapeLabelTransform(elbow(0.4));
		assert.equal(space.rotation, 0);
	});
});

describe("a straight or curved line's label", () => {
	test("keeps following the line", async () => {
		for (const routing of ["straight", "curved"] as const) {
			const layer = line(routing, (-3 * Math.PI) / 4);
			const layout = layoutShapeLabel(layer);
			assert.ok(layout);
			const painted = await paintedBox(layout.picture, layer.transform);
			assert.ok(painted.filled < 0.6, `filled ${painted.filled}`);
		}
	});

	test("has the bounds and visual box it had", () => {
		const straight = line("straight", 0.4, "Step 1", 0);
		const curved = line("curved", 0.4, "Step 1", -80);
		for (const layer of [straight, curved]) {
			const pill = estimateLineLabelPill(layer);
			const layout = layoutShapeLabel(layer);
			assert.ok(pill && layout);
			const pad = lineLabelPillPadding(shapeLabelFontSize(layer));
			assert.deepEqual(layout.bounds, {
				minX: layout.originX - pad.x,
				minY: layout.originY - pad.y,
				maxX: layout.originX - pad.x + (layout.width + pad.x * 2),
				maxY: layout.originY - pad.y + (layout.height + pad.y * 2),
			});
			assert.equal(
				shapeVisualBox(layer).halfHeight,
				Math.max(
					Math.abs(pill.y),
					Math.abs(pill.y + pill.height),
					shapeBox(layer).halfHeight,
				),
			);
		}
	});
});
