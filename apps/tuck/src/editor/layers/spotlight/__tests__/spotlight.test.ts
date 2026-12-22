import { describe, expect, test } from "@jest/globals";
import {
	createBlankDocument,
	createDocumentFromImage,
	hasEdits,
	originalCompareDocument,
} from "../../../document/document";
import { documentColors } from "../../../document/documentColors";
import {
	duplicateLayer,
	isLayer,
	layerKindName,
	resizeLayerBox,
	transformLayerAbout,
} from "../../layer";
import {
	clampSpotlightCornerRadius,
	clampSpotlightDimOpacity,
	createSpotlightLayer,
	DEFAULT_SPOTLIGHT_DIM_COLOR,
	DEFAULT_SPOTLIGHT_DIM_OPACITY,
	isSpotlightLayer,
	restyleSpotlight,
	spotlightBorderWidth,
	spotlightCornerRadius,
} from "../spotlight";
import { addSpotlight, setSpotlightStyle } from "../spotlightEdits";

describe("SpotlightLayer model & validator", () => {
	test("keeps a border too thin to store on a layer scaled far up", () => {
		const layer = createSpotlightLayer(
			{ x: 0, y: 0, width: 100, height: 80 },
			{ borderColor: "#FFFFFF" },
		);
		const thinned = restyleSpotlight(layer, { borderWidth: 1 / 250 });
		expect(thinned.borderWidth).toBe(0.01);
		expect(isSpotlightLayer(thinned)).toBe(true);
	});

	test("createSpotlightLayer applies defaults and centers transform on area", () => {
		const layer = createSpotlightLayer({
			x: 100,
			y: 200,
			width: 300,
			height: 150,
		});
		expect(layer.type).toBe("spotlight");
		expect(layer.shape).toBe("rect");
		expect(layer.width).toBe(300);
		expect(layer.height).toBe(150);
		expect(layer.dimColor).toBe(DEFAULT_SPOTLIGHT_DIM_COLOR);
		expect(layer.dimOpacity).toBe(DEFAULT_SPOTLIGHT_DIM_OPACITY);
		expect(layer.borderColor).toBeUndefined();
		expect(layer.borderWidth).toBeUndefined();
		expect(layer.transform).toEqual({
			x: 250,
			y: 275,
			scaleX: 1,
			scaleY: 1,
			rotation: 0,
		});
		expect(isLayer(layer)).toBe(true);
	});

	test("createSpotlightLayer clamps dimOpacity and omits cornerRadius on ellipse", () => {
		const layer = createSpotlightLayer(
			{ x: 0, y: 0, width: 100, height: 80 },
			{
				shape: "ellipse",
				cornerRadius: 24,
				dimColor: "#112233",
				dimOpacity: 0.99,
				borderColor: "#FFD21F",
				borderWidth: 4,
			},
		);
		expect(layer.shape).toBe("ellipse");
		expect(layer.cornerRadius).toBeUndefined();
		expect(layer.dimOpacity).toBe(0.9);
		expect(layer.borderColor).toBe("#FFD21F");
		expect(layer.borderWidth).toBe(4);
		expect(spotlightCornerRadius(layer)).toBe(0);
		expect(spotlightBorderWidth(layer)).toBe(4);
		expect(isLayer(layer)).toBe(true);
	});

	test("cornerRadius clamps to min(width, height) / 2", () => {
		const layer = createSpotlightLayer(
			{ x: 0, y: 0, width: 80, height: 40 },
			{ shape: "rect", cornerRadius: 50 },
		);
		expect(spotlightCornerRadius(layer)).toBe(20);
		expect(clampSpotlightCornerRadius(40, 20, 50)).toBe(20);
		expect(clampSpotlightDimOpacity(0.01)).toBe(0.1);
		expect(clampSpotlightDimOpacity(0.99)).toBe(0.9);
	});

	test("restyleSpotlight returns same reference on no-op and updates changed fields", () => {
		const layer = createSpotlightLayer(
			{ x: 10, y: 20, width: 200, height: 100 },
			{ shape: "rect", cornerRadius: 12, dimOpacity: 0.55 },
		);
		expect(restyleSpotlight(layer, {})).toBe(layer);
		expect(
			restyleSpotlight(layer, {
				shape: "rect",
				cornerRadius: 12,
				dimOpacity: 0.55,
			}),
		).toBe(layer);

		const withBorder = restyleSpotlight(layer, {
			borderColor: "#2F6BFF",
			borderWidth: 5,
			dimOpacity: 0.7,
		});
		expect(withBorder.borderColor).toBe("#2F6BFF");
		expect(withBorder.borderWidth).toBe(5);
		expect(withBorder.dimOpacity).toBe(0.7);

		const clearedBorder = restyleSpotlight(withBorder, { borderColor: null });
		expect(clearedBorder.borderColor).toBeUndefined();
		expect(clearedBorder.borderWidth).toBeUndefined();
		expect(spotlightBorderWidth(clearedBorder)).toBe(0);

		const asEllipse = restyleSpotlight(layer, { shape: "ellipse" });
		expect(asEllipse.shape).toBe("ellipse");
		expect(asEllipse.cornerRadius).toBeUndefined();
	});

	test("isSpotlightLayer rejects malformed data strictly", () => {
		const valid = createSpotlightLayer({
			x: 0,
			y: 0,
			width: 100,
			height: 100,
		});
		expect(isSpotlightLayer(valid)).toBe(true);
		expect(isLayer(valid)).toBe(true);

		expect(isLayer({ ...valid, shape: "triangle" })).toBe(false);
		expect(isLayer({ ...valid, width: 0 })).toBe(false);
		expect(isLayer({ ...valid, height: -10 })).toBe(false);
		expect(isLayer({ ...valid, cornerRadius: -1 })).toBe(false);
		expect(isLayer({ ...valid, dimColor: "" })).toBe(false);
		expect(isLayer({ ...valid, dimOpacity: 0.05 })).toBe(false);
		expect(isLayer({ ...valid, dimOpacity: 0.95 })).toBe(false);
		expect(isLayer({ ...valid, borderColor: "" })).toBe(false);
		expect(isLayer({ ...valid, borderWidth: 0 })).toBe(false);
		expect(isLayer({ ...valid, borderWidth: -2 })).toBe(false);
	});
});

describe("SpotlightLayer edits and Layer union wiring", () => {
	test("addSpotlight and setSpotlightStyle update document immutably", () => {
		const base = createBlankDocument(1080, 1080, "#FFFFFF");
		expect(addSpotlight(base, { x: 0, y: 0, width: 0, height: 100 })).toBe(
			base,
		);

		const added = addSpotlight(
			base,
			{ x: 100, y: 100, width: 300, height: 200 },
			{ dimColor: "#123456", dimOpacity: 0.6 },
		);
		expect(added.layers).toHaveLength(1);
		const layer = added.layers[0];
		expect(layer.type).toBe("spotlight");
		expect(layerKindName(layer)).toBe("Spotlight");

		const restyled = setSpotlightStyle(added, layer.id, {
			shape: "ellipse",
			borderColor: "#ABCDEF",
			borderWidth: 4,
		});
		expect(restyled).not.toBe(added);
		expect(restyled.layers[0]).toMatchObject({
			type: "spotlight",
			shape: "ellipse",
			borderColor: "#ABCDEF",
			borderWidth: 4,
		});
		expect(documentColors(restyled)).toEqual(["#123456", "#ABCDEF"]);
	});

	test("resizeLayerBox, transformLayerAbout, and duplicateLayer preserve spotlight geometry", () => {
		const layer = createSpotlightLayer(
			{ x: 100, y: 100, width: 200, height: 100 },
			{ dimOpacity: 0.5 },
		);
		const resized = resizeLayerBox(
			layer,
			{ ...layer.transform, x: 250, y: 200 },
			320,
			180,
		);
		expect(resized).not.toBeNull();
		expect(resized?.type).toBe("spotlight");
		if (resized?.type === "spotlight") {
			expect(resized.width).toBe(320);
			expect(resized.height).toBe(180);
			expect(resized.transform.x).toBe(250);
		}

		const scaled = transformLayerAbout(layer, {
			pivot: { x: 200, y: 150 },
			dx: 10,
			dy: 20,
			scale: 1.5,
			rotation: 0,
		});
		if (scaled.type === "spotlight") {
			expect(scaled.width).toBe(300);
			expect(scaled.height).toBe(150);
			expect(scaled.transform.scaleX).toBe(1);
			expect(scaled.transform.scaleY).toBe(1);
		}

		const copy = duplicateLayer(layer);
		expect(copy.id).not.toBe(layer.id);
		expect(copy.transform.x).toBeGreaterThan(layer.transform.x);
	});

	test("hasEdits and originalCompareDocument treat spotlight as an overlay", () => {
		const photoDoc = createDocumentFromImage(
			"file:///photo.jpg",
			800,
			600,
			true,
		);
		expect(hasEdits(photoDoc)).toBe(false);
		expect(originalCompareDocument(photoDoc)).toBeNull();

		const withSpot = addSpotlight(photoDoc, {
			x: 200,
			y: 150,
			width: 300,
			height: 200,
		});
		expect(hasEdits(withSpot)).toBe(true);
		const compare = originalCompareDocument(withSpot);
		expect(compare).not.toBeNull();
		expect(compare?.layers).toHaveLength(1);
		expect(compare?.layers[0]?.id).toBe("photo");
	});
});
