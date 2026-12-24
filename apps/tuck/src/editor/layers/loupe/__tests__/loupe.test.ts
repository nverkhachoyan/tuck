import { describe, expect, test } from "@jest/globals";
import {
	layerBounds,
	layerVisualBounds,
} from "../../../canvas/selection/layerBounds";
import {
	layerControl,
	layerTargets,
	resizeMode,
} from "../../../canvas/selection/layerTargets";
import {
	createBlankDocument,
	createDocumentFromImage,
	hasEdits,
	originalCompareDocument,
} from "../../../document/document";
import { documentColors } from "../../../document/documentColors";
import {
	applyMatrix,
	multiplyMatrices,
	toDocumentSpace,
	transformMatrix,
} from "../../../document/geometry";
import {
	duplicateLayer,
	isLayer,
	type Layer,
	layerKindName,
	resizeLayerBox,
	setLayerControl,
	transformLayerAbout,
} from "../../layer";
import { createRedactionBox } from "../../redaction/redaction";
import { crispShadow, softShadow } from "../../shadow";
import { createShapeLayer } from "../../shape/shape";
import { createSpotlightLayer } from "../../spotlight/spotlight";
import {
	clampLoupeBorderWidth,
	clampLoupeCornerRadius,
	clampLoupeZoom,
	createLoupeLayer,
	DEFAULT_LOUPE_BORDER_COLOR,
	DEFAULT_LOUPE_BORDER_WIDTH,
	DEFAULT_LOUPE_CORNER_RADIUS,
	DEFAULT_LOUPE_ZOOM,
	isLoupeLayer,
	isLoupeSourceDetached,
	LOUPE_SOURCE_DETACH_THRESHOLD,
	loupeConnectorEndpoints,
	loupeCornerRadius,
	loupeReticleRadius,
	loupeSceneLayers,
	loupeShadowScale,
	loupeShowsConnector,
	loupeSource,
	loupeSubsceneTransform,
	loupeVisualBounds,
	MAX_LOUPE_BORDER_WIDTH,
	MAX_LOUPE_SHADOW_SCALE,
	MAX_LOUPE_ZOOM,
	MIN_LOUPE_SHADOW_SCALE,
	MIN_LOUPE_ZOOM,
	restyleLoupe,
} from "../loupe";
import { addLoupe, setLoupeStyle } from "../loupeEdits";

describe("LoupeLayer model", () => {
	test("creates a circle loupe with sensible defaults and soft shadow", () => {
		const layer = createLoupeLayer({ x: 100, y: 200, width: 200, height: 200 });
		expect(layer.type).toBe("loupe");
		expect(layer.shape).toBe("circle");
		expect(layer.width).toBe(200);
		expect(layer.height).toBe(200);
		expect(layer.cornerRadius).toBeUndefined();
		expect(layer.zoom).toBe(DEFAULT_LOUPE_ZOOM);
		expect(layer.source).toBeUndefined();
		expect(layer.connector).toBeUndefined();
		expect(layer.borderColor).toBe(DEFAULT_LOUPE_BORDER_COLOR);
		expect(layer.borderWidth).toBe(DEFAULT_LOUPE_BORDER_WIDTH);
		expect(layer.shadow).toEqual(softShadow());
		expect(layer.transform).toEqual({
			x: 200,
			y: 300,
			scaleX: 1,
			scaleY: 1,
			rotation: 0,
		});
		expect(isLayer(layer)).toBe(true);
		expect(layerKindName(layer)).toBe("Loupe");
	});

	test("clamps zoom, cornerRadius, borderWidth, and shadowScale safely", () => {
		expect(clampLoupeZoom(0.5)).toBe(MIN_LOUPE_ZOOM);
		expect(clampLoupeZoom(9)).toBe(MAX_LOUPE_ZOOM);
		expect(clampLoupeZoom(Number.NaN)).toBe(DEFAULT_LOUPE_ZOOM);
		expect(clampLoupeZoom(2.345)).toBe(2.35);

		expect(clampLoupeCornerRadius(50, 30, 100)).toBe(30);
		expect(clampLoupeCornerRadius(50, 30, -5)).toBe(0);
		expect(clampLoupeCornerRadius(50, 30, Number.NaN)).toBe(0);

		expect(clampLoupeBorderWidth(-2)).toBe(DEFAULT_LOUPE_BORDER_WIDTH);
		expect(clampLoupeBorderWidth(100)).toBe(MAX_LOUPE_BORDER_WIDTH);

		expect(loupeShadowScale(40, 40)).toBe(MIN_LOUPE_SHADOW_SCALE);
		expect(loupeShadowScale(240, 200)).toBe(50);
		expect(loupeShadowScale(4000, 3000)).toBe(MAX_LOUPE_SHADOW_SCALE);
		expect(loupeShadowScale(Number.NaN, 100)).toBe(MIN_LOUPE_SHADOW_SCALE);
	});

	test("restyleLoupe updates shape, zoom, detached source, connector, and shadow cleanly", () => {
		const layer = createLoupeLayer({ x: 0, y: 0, width: 180, height: 180 });
		expect(restyleLoupe(layer, {})).toBe(layer);

		const rectLoupe = restyleLoupe(layer, {
			shape: "rect",
			zoom: 3.25,
			source: { x: 140, y: -60 },
			borderColor: "#0A84FF",
			borderWidth: 6,
			shadow: crispShadow("#112233"),
		});
		expect(rectLoupe.shape).toBe("rect");
		expect(rectLoupe.cornerRadius).toBe(DEFAULT_LOUPE_CORNER_RADIUS);
		expect(loupeCornerRadius(rectLoupe)).toBe(DEFAULT_LOUPE_CORNER_RADIUS);
		expect(rectLoupe.zoom).toBe(3.25);
		expect(rectLoupe.source).toEqual({ x: 140, y: -60 });
		expect(rectLoupe.borderColor).toBe("#0A84FF");
		expect(rectLoupe.borderWidth).toBe(6);
		expect(rectLoupe.shadow).toEqual(crispShadow("#112233"));

		// Snaps source back to center when within threshold or cleared with null.
		const snapped = restyleLoupe(rectLoupe, { source: { x: 2, y: 2 } });
		expect(snapped.source).toBeUndefined();
		expect(loupeSource(snapped)).toEqual({ x: 0, y: 0 });
		expect(isLoupeSourceDetached(loupeSource(snapped))).toBe(false);

		const noShadowNoConnector = restyleLoupe(rectLoupe, {
			connector: false,
			shadow: null,
		});
		expect(noShadowNoConnector.connector).toBe(false);
		expect(noShadowNoConnector.shadow).toBeUndefined();
		expect(
			loupeShowsConnector(
				noShadowNoConnector,
				loupeSource(noShadowNoConnector),
			),
		).toBe(false);
	});

	test("keeps a border too thin to store on a layer scaled far up", () => {
		const layer = createLoupeLayer({ x: 0, y: 0, width: 180, height: 180 });
		const thinned = restyleLoupe(layer, { borderWidth: 1 / 250 });
		expect(thinned.borderWidth).toBe(0.01);
		expect(isLoupeLayer(thinned)).toBe(true);
	});

	test("isLoupeLayer rejects malformed saved data strictly", () => {
		const valid = createLoupeLayer(
			{ x: 10, y: 20, width: 160, height: 160 },
			{ shape: "rect", cornerRadius: 12, zoom: 2.5, source: { x: 90, y: 40 } },
		);
		expect(isLoupeLayer(valid)).toBe(true);
		expect(isLoupeLayer({ ...valid, shape: "triangle" })).toBe(false);
		expect(isLoupeLayer({ ...valid, width: 0 })).toBe(false);
		expect(isLoupeLayer({ ...valid, height: -10 })).toBe(false);
		expect(isLoupeLayer({ ...valid, zoom: 1.0 })).toBe(false);
		expect(isLoupeLayer({ ...valid, zoom: 5.0 })).toBe(false);
		expect(isLoupeLayer({ ...valid, zoom: Number.NaN })).toBe(false);
		expect(isLoupeLayer({ ...valid, borderColor: "" })).toBe(false);
		expect(isLoupeLayer({ ...valid, borderWidth: 0 })).toBe(false);
		expect(isLoupeLayer({ ...valid, cornerRadius: -1 })).toBe(false);
		expect(isLoupeLayer({ ...valid, source: { x: "bad", y: 0 } })).toBe(false);
		expect(isLoupeLayer({ ...valid, connector: "yes" })).toBe(false);
		expect(isLoupeLayer({ ...valid, shadow: { color: "" } })).toBe(false);
	});
});

describe("LoupeLayer connector, bounds, and subscene math", () => {
	test("computes connector endpoints cleanly for circle and rounded rect", () => {
		const reticleR = loupeReticleRadius(100, 100, 4);
		const circleConn = loupeConnectorEndpoints(
			"circle",
			100,
			100,
			0,
			4,
			{ x: 200, y: 0 },
			reticleR,
		);
		expect(circleConn).not.toBeNull();
		expect(circleConn?.from.x).toBeCloseTo(102, 4);
		expect(circleConn?.from.y).toBeCloseTo(0, 4);
		expect(circleConn?.to.x).toBeCloseTo(200 - reticleR, 4);
		expect(circleConn?.to.y).toBeCloseTo(0, 4);

		// Reticle overlapping lens border produces no connector.
		expect(
			loupeConnectorEndpoints(
				"circle",
				100,
				100,
				0,
				4,
				{ x: 90, y: 0 },
				reticleR,
			),
		).toBeNull();

		// Rounded rect diagonal ray meets the rounded corner rather than sharp corner.
		const rectConn = loupeConnectorEndpoints(
			"rect",
			100,
			100,
			30,
			4,
			{ x: 250, y: 250 },
			reticleR,
		);
		expect(rectConn).not.toBeNull();
		const cornerDist = Math.hypot(rectConn?.from.x ?? 0, rectConn?.from.y ?? 0);
		expect(cornerDist).toBeLessThan(Math.hypot(102, 102));
		expect(cornerDist).toBeGreaterThan(102);
	});

	test("loupeSubsceneTransform maps sourceDoc to lens center upright at exact zoom", () => {
		const transform = {
			x: 320,
			y: 240,
			scaleX: 1.25,
			scaleY: 1.25,
			rotation: Math.PI / 6,
		};
		const source = { x: -80, y: 50 };
		const zoom = 2.5;
		const list = loupeSubsceneTransform(transform, source, zoom);
		expect(list).not.toBeNull();
		if (!list) return;

		// Compose outer layer transform T with inner subscene transform M.
		const outerM = transformMatrix(transform);
		const innerM = multiplyMatrices(
			{ a: list[0].scaleX, b: 0, c: 0, d: list[1].scaleY, tx: 0, ty: 0 },
			multiplyMatrices(
				transformMatrix({
					x: 0,
					y: 0,
					scaleX: 1,
					scaleY: 1,
					rotation: list[2].rotate,
				}),
				multiplyMatrices(
					{ a: list[3].scale, b: 0, c: 0, d: list[3].scale, tx: 0, ty: 0 },
					{
						a: 1,
						b: 0,
						c: 0,
						d: 1,
						tx: list[4].translateX,
						ty: list[5].translateY,
					},
				),
			),
		);
		const combined = multiplyMatrices(outerM, innerM);
		const sourceDoc = toDocumentSpace(transform, source);

		const mappedCenter = applyMatrix(combined, sourceDoc);
		expect(mappedCenter.x).toBeCloseTo(transform.x, 6);
		expect(mappedCenter.y).toBeCloseTo(transform.y, 6);

		// A +10px horizontal document offset appears +25px horizontally (upright, 2.5x).
		const mappedOffset = applyMatrix(combined, {
			x: sourceDoc.x + 10,
			y: sourceDoc.y,
		});
		expect(mappedOffset.x).toBeCloseTo(transform.x + 25, 6);
		expect(mappedOffset.y).toBeCloseTo(transform.y, 6);
	});
});

describe("loupeSceneLayers", () => {
	const area = { x: 100, y: 100, width: 150, height: 150 };
	const photo = createDocumentFromImage("file:///photo.jpg", 800, 600, true)
		.layers[0];
	const shape = () =>
		createShapeLayer(
			"rectangle",
			{ x: 40, y: 40, width: 100, height: 100, rotation: 0 },
			{ color: "#FF3B30", strokeWidth: 4 },
		);
	const loupe = () => createLoupeLayer(area);
	const redaction = () =>
		createRedactionBox(area, { type: "blur", radius: 12 });
	const hide = (layer: Layer): Layer => ({ ...layer, hidden: true });

	function expectScene(layers: Layer[], lens: Layer, expected: Layer[]) {
		expect(
			loupeSceneLayers(layers, layers.indexOf(lens)).map(({ id }) => id),
		).toEqual(expected.map(({ id }) => id));
	}

	test("includes a visible redaction above the loupe, after what's below it", () => {
		const [below, lens, above] = [shape(), loupe(), redaction()];
		expectScene([photo, below, lens, above], lens, [photo, below, above]);
	});

	test("keeps redactions on both sides in document order", () => {
		const lens = loupe();
		const [first, second, third, fourth] = [
			redaction(),
			redaction(),
			redaction(),
			redaction(),
		];
		const below = shape();
		expectScene(
			[photo, first, below, second, lens, third, shape(), fourth],
			lens,
			[photo, first, below, second, third, fourth],
		);
	});

	test("leaves out hidden redactions, and hidden layers below", () => {
		const lens = loupe();
		expectScene(
			[photo, hide(shape()), hide(redaction()), lens, hide(redaction())],
			lens,
			[photo],
		);
	});

	test("leaves out every other layer above the loupe", () => {
		const lens = loupe();
		const spotlight = createSpotlightLayer(area);
		expectScene([photo, lens, shape(), spotlight], lens, [photo]);
	});

	test("never includes a loupe", () => {
		const [below, lens, above] = [loupe(), loupe(), loupe()];
		const hiding = redaction();
		expectScene([photo, below, lens, above, hiding], lens, [photo, hiding]);
	});
});

describe("LoupeLayer edits, selection, resize, and control handle", () => {
	test("addLoupe and setLoupeStyle edit document and mark hasEdits", () => {
		const base = createDocumentFromImage("file:///photo.jpg", 1000, 800, true);
		expect(hasEdits(base)).toBe(false);

		const noop = addLoupe(base, { x: 0, y: 0, width: 0, height: 100 });
		expect(noop).toBe(base);

		const withLoupe = addLoupe(
			base,
			{ x: 200, y: 200, width: 220, height: 220 },
			{ borderColor: "#123456", shadow: softShadow("#654321") },
		);
		expect(withLoupe.layers).toHaveLength(2);
		expect(hasEdits(withLoupe)).toBe(true);
		expect(originalCompareDocument(withLoupe)?.layers).toHaveLength(1);

		const loupeId = withLoupe.layers[1].id;
		const styled = setLoupeStyle(withLoupe, loupeId, {
			zoom: 3.0,
			source: { x: 160, y: -40 },
		});
		const updated = styled.layers[1];
		expect(updated.type).toBe("loupe");
		if (updated.type === "loupe") {
			expect(updated.zoom).toBe(3.0);
			expect(updated.source).toEqual({ x: 160, y: -40 });
		}

		// Extracts custom borderColor and shadow color into documentColors.
		const colors = documentColors(styled);
		expect(colors).toContain("#123456");
		expect(colors).toContain("#654321");
	});

	test("resizeLayerBox, transformLayerAbout, setLayerControl, and duplicateLayer handle detached source", () => {
		const loupe = createLoupeLayer(
			{ x: 100, y: 100, width: 200, height: 200 },
			{ source: { x: 100, y: -50 } },
		);

		const resized = resizeLayerBox(loupe, loupe.transform, 300, 100);
		expect(resized?.type).toBe("loupe");
		if (resized?.type === "loupe") {
			expect(resized.width).toBe(300);
			expect(resized.height).toBe(100);
			expect(resized.source).toEqual({ x: 100, y: -50 });
		}

		const groupScaled = transformLayerAbout(loupe, {
			pivot: { x: 200, y: 200 },
			dx: 10,
			dy: 20,
			scale: 1.5,
			rotation: 0,
		});
		expect(groupScaled.type).toBe("loupe");
		if (groupScaled.type === "loupe") {
			expect(groupScaled.width).toBe(300);
			expect(groupScaled.height).toBe(300);
			expect(groupScaled.source).toEqual({ x: 150, y: -75 });
		}

		// Control handle moves source and snaps back to center within threshold.
		const movedCtrl = setLayerControl(loupe, { x: -120.126, y: 45.554 });
		expect(movedCtrl?.type).toBe("loupe");
		if (movedCtrl?.type === "loupe") {
			expect(movedCtrl.source).toEqual({ x: -120.13, y: 45.55 });
		}
		const snappedCtrl = setLayerControl(loupe, {
			x: LOUPE_SOURCE_DETACH_THRESHOLD * 0.5,
			y: 0,
		});
		expect(snappedCtrl?.type).toBe("loupe");
		if (snappedCtrl?.type === "loupe") {
			expect(snappedCtrl.source).toBeUndefined();
		}

		const dup = duplicateLayer(loupe);
		expect(dup.id).not.toBe(loupe.id);
		expect(dup.transform.x).toBeGreaterThan(loupe.transform.x);
	});

	test("layerBounds stays on lens box while layerVisualBounds covers detached reticle; layerTargets exposes point control handle", () => {
		const doc = createBlankDocument(800, 600, "#FFFFFF");
		const loupe = createLoupeLayer(
			{ x: 200, y: 200, width: 160, height: 160 },
			{ source: { x: 180, y: 0 }, shadow: softShadow() },
		);
		const withLoupe = { ...doc, layers: [loupe] };

		expect(layerBounds(loupe)).toEqual({ halfWidth: 80, halfHeight: 80 });
		const visual = layerVisualBounds(loupe);
		expect(visual).toEqual(loupeVisualBounds(loupe));
		expect(visual.halfWidth).toBeGreaterThan(180);
		expect(resizeMode(loupe)).toBe("box");
		expect(layerControl(loupe)).toEqual({
			mode: "point",
			point: { x: 180, y: 0 },
		});

		const [target] = layerTargets(withLoupe, 1);
		expect(target.resizeMode).toBe("box");
		expect(target.controlMode).toBe("point");
		expect(target.control).toEqual({ x: 180, y: 0 });
		expect(target.fillShape?.shape).toBe("ellipse");
	});
});
