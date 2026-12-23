/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	createBlankDocument,
	createDocumentFromImage,
} from "../../../document/document";
import { toDocumentSpace } from "../../../document/geometry";
import { duplicateLayer } from "../../layer";
import { crispShadow, softShadow } from "../../shadow";
import { neutralAdjustments } from "../adjustments";
import {
	canCropImage,
	canFrameImage,
	createImageLayer,
	createStickerLayer,
	defaultImageBorderWidth,
	hasImageStyle,
	type ImageFrameChrome,
	type ImageLayer,
	imageBorderWidth,
	imageChromeBarBox,
	imageChromeHeight,
	imageCornerRadius,
	imageFrameBounds,
	imageLocalToPixel,
	imagePixelToLocal,
	imageShadowScale,
	imageShapeMask,
	isImageLayer,
	MAX_IMAGE_CHROME_TITLE_LENGTH,
	MAX_IMAGE_SHADOW_SCALE,
	MIN_IMAGE_SHADOW_SCALE,
	maxImageCornerRadius,
	maxNewImageShortSide,
	withAdjustments,
	withImageCrop,
	withImageStyle,
} from "../image";
import { imageVisibleSize } from "../imageCrop";
import { withMask } from "../mask";
import { assertNear, drawnAt } from "./drawnAt";

const landscape = () =>
	createDocumentFromImage("file:///photo.jpg", 4000, 3000, true);

describe("placing a new image in the part of the photo in view", () => {
	// A quarter of the photo either way, zoomed into near its top-left.
	const area = { x: 400, y: 300, width: 1000, height: 750 };

	test("shrinks a photo to sit inside it", () => {
		const layer = createImageLayer(landscape(), "x", 2000, 1500, true, area);
		assert.equal(layer.transform.x, 900);
		assert.equal(layer.transform.y, 675);
		assert.equal(layer.transform.scaleX, 0.4);
	});

	test("sizes a sticker to it", () => {
		const layer = createStickerLayer(landscape(), "x", 500, 500, false, area);
		assert.equal(layer.transform.x, 900);
		assert.equal(layer.transform.scaleX, (750 * 0.3) / 500);
	});
});

describe("createStickerLayer", () => {
	test("centers a sticker across a share of the canvas's shorter side", () => {
		const document = createBlankDocument(1080, 1920, "#FFFFFF");
		const layer = createStickerLayer(
			document,
			"file:///sticker.png",
			512,
			512,
			false,
		);
		const scale = (1080 * 0.3) / 512;
		assert.deepEqual(layer, {
			type: "image",
			id: layer.id,
			uri: "file:///sticker.png",
			width: 512,
			height: 512,
			flipped: false,
			opaque: false,
			sticker: true,
			transform: { x: 540, y: 960, scaleX: scale, scaleY: scale, rotation: 0 },
			hidden: false,
			locked: false,
		});
	});

	test("is enlarged past its pixels on a large photo", () => {
		const layer = createStickerLayer(landscape(), "a", 512, 512, false);
		assert.equal(layer.transform.scaleX, (3000 * 0.3) / 512);
	});

	test("fits its longer side", () => {
		const layer = createStickerLayer(landscape(), "a", 256, 512, false);
		assert.equal(layer.transform.scaleY, (3000 * 0.3) / 512);
	});

	test("keeps its mark when duplicated", () => {
		const layer = createStickerLayer(landscape(), "a", 512, 512, false);
		assert.equal(duplicateLayer(layer).sticker, true);
	});
});

describe("createImageLayer", () => {
	test("centers a large photo, shrunk to fit well inside the canvas", () => {
		const document = createBlankDocument(1080, 1920, "#FFFFFF");
		const layer = createImageLayer(
			document,
			"file:///added.jpg",
			4000,
			3000,
			true,
		);
		const scale = (1080 * 0.8) / 4000;
		assert.deepEqual(layer, {
			type: "image",
			id: layer.id,
			uri: "file:///added.jpg",
			width: 4000,
			height: 3000,
			flipped: false,
			opaque: true,
			transform: { x: 540, y: 960, scaleX: scale, scaleY: scale, rotation: 0 },
			hidden: false,
			locked: false,
		});
	});

	test("fits by whichever side is tighter", () => {
		const layer = createImageLayer(landscape(), "a", 1000, 3000, true);
		assert.equal(layer.transform.scaleX, (3000 * 0.8) / 3000);
		const wide = createImageLayer(landscape(), "b", 8000, 1000, true);
		assert.equal(wide.transform.scaleX, (4000 * 0.8) / 8000);
	});

	test("never enlarges a small photo", () => {
		const layer = createImageLayer(landscape(), "a", 300, 200, true);
		assert.equal(layer.transform.scaleX, 1);
		assert.equal(layer.transform.scaleY, 1);
	});

	test("gives every layer a unique id", () => {
		const document = landscape();
		const ids = new Set(
			Array.from(
				{ length: 50 },
				() => createImageLayer(document, "a", 10, 10, true).id,
			),
		);
		assert.equal(ids.size, 50);
	});
});

describe("maxNewImageShortSide", () => {
	test("covers the canvas turned either way, with room to enlarge", () => {
		// A landscape photo filling a Story canvas needs a shorter side of 1920.
		assert.equal(
			maxNewImageShortSide(createBlankDocument(1080, 1920, null)),
			2880,
		);
		assert.equal(
			maxNewImageShortSide(createBlankDocument(1920, 1080, null)),
			2880,
		);
		assert.equal(
			maxNewImageShortSide(createBlankDocument(1081, 1081, null)),
			1622,
		);
	});

	test("keeps enough that a photo shrunk to it lands as the original would", () => {
		const document = createBlankDocument(1080, 1350, "#FFFFFF");
		assert.equal(maxNewImageShortSide(document), 2025);
		// A 24MP camera photo, and the same photo with its shorter side at 2025.
		for (const [width, height] of [
			[5712, 4284],
			[2700, 2025],
		]) {
			const { transform } = createImageLayer(
				document,
				"a",
				width,
				height,
				true,
			);
			assert.equal(Math.round(width * transform.scaleX), 864);
			assert.equal(Math.round(height * transform.scaleY), 648);
		}
	});
});

describe("withAdjustments", () => {
	const photo = () => landscape().layers[0] as ImageLayer;
	const warm = { ...neutralAdjustments, temperature: 0.4 };

	test("sets adjustments, and leaves the layer be when they're the same", () => {
		const adjusted = withAdjustments(photo(), warm);
		assert.deepEqual(adjusted.adjustments, warm);
		assert.equal(withAdjustments(adjusted, { ...warm }), adjusted);
	});

	test("leaves out adjustments that change nothing", () => {
		const layer = photo();
		assert.equal(withAdjustments(layer, neutralAdjustments), layer);
		const reset = withAdjustments(
			withAdjustments(layer, warm),
			neutralAdjustments,
		);
		assert.equal("adjustments" in reset, false);
		assert.deepEqual(reset, layer);
	});
});

describe("image framing and shadows", () => {
	const photo = () => landscape().layers[0] as ImageLayer;

	test("imageShadowScale scales deterministically and clamps small stickers and 4K photos", () => {
		assert.equal(
			imageShadowScale({ width: 64, height: 64 }),
			MIN_IMAGE_SHADOW_SCALE,
		);
		assert.equal(imageShadowScale({ width: 512, height: 512 }), 102.4);
		assert.equal(imageShadowScale({ width: 800, height: 600 }), 120);
		assert.equal(imageShadowScale({ width: 1080, height: 1080 }), 216);
		assert.equal(
			imageShadowScale({ width: 4000, height: 3000 }),
			MAX_IMAGE_SHADOW_SCALE,
		);
	});

	test("withImageStyle sets cornerRadius, border, and shadow, clamping and omitting defaults", () => {
		const base = photo();
		assert.equal(hasImageStyle(base), false);

		const styled = withImageStyle(base, {
			cornerRadius: 48,
			borderColor: "#FFFFFF",
			shadow: softShadow(),
		});
		assert.equal(styled.cornerRadius, 48);
		assert.equal(styled.borderColor, "#FFFFFF");
		assert.equal(styled.borderWidth, defaultImageBorderWidth(base));
		assert.deepEqual(styled.shadow, softShadow());
		assert.equal(hasImageStyle(styled), true);

		// Identity return on no-op edit.
		assert.equal(
			withImageStyle(styled, {
				cornerRadius: 48,
				borderColor: "#FFFFFF",
				borderWidth: styled.borderWidth,
				shadow: softShadow(),
			}),
			styled,
		);

		// Clamps oversized corner radius to min(width, height) / 2.
		const pill = withImageStyle(base, { cornerRadius: 99999 });
		assert.equal(pill.cornerRadius, 1500);
		assert.equal(imageCornerRadius(pill), 1500);

		// Updating borderWidth works when borderColor is active, and clearing borderColor removes both.
		const thicker = withImageStyle(styled, { borderWidth: 64 });
		assert.equal(thicker.borderWidth, 64);
		assert.equal(imageBorderWidth(thicker), 64);
		const noBorder = withImageStyle(thicker, { borderColor: null });
		assert.equal("borderColor" in noBorder, false);
		assert.equal("borderWidth" in noBorder, false);

		// Resetting all fields restores the exact legacy shape without stray keys.
		const cleared = withImageStyle(styled, {
			cornerRadius: 0,
			borderColor: null,
			shadow: null,
		});
		assert.equal("cornerRadius" in cleared, false);
		assert.equal("borderColor" in cleared, false);
		assert.equal("borderWidth" in cleared, false);
		assert.equal("shadow" in cleared, false);
		assert.deepEqual(cleared, base);
	});

	test("stickers and masked cutouts ignore cornerRadius/border while supporting shadow", () => {
		const sticker = createStickerLayer(landscape(), "a", 512, 512, false);
		assert.equal(canFrameImage(sticker), false);
		const shadowedSticker = withImageStyle(sticker, {
			cornerRadius: 40,
			borderColor: "#FFFFFF",
			borderWidth: 10,
			shadow: crispShadow("#18191A"),
		});
		assert.equal("cornerRadius" in shadowedSticker, false);
		assert.equal("borderColor" in shadowedSticker, false);
		assert.equal("borderWidth" in shadowedSticker, false);
		assert.deepEqual(shadowedSticker.shadow, crispShadow("#18191A"));
		assert.equal(hasImageStyle(shadowedSticker), true);

		const framed = withImageStyle(photo(), {
			cornerRadius: 80,
			borderColor: "#FF3B30",
			borderWidth: 16,
		});
		const cut = withMask(framed, "file:///mask.png");
		assert.equal(canFrameImage(cut), false);
		assert.equal(imageCornerRadius(cut), 0);
		assert.equal(imageBorderWidth(cut), 0);
		assert.equal(hasImageStyle(cut), false);
		const shadowedCut = withImageStyle(cut, { shadow: softShadow() });
		assert.deepEqual(shadowedCut.shadow, softShadow());
		assert.equal(hasImageStyle(shadowedCut), true);
	});

	test("isImageLayer accepts legacy and framed/shadowed images and rejects malformed fields", () => {
		const base = photo();
		assert.equal(isImageLayer(base), true);
		const framed = withImageStyle(base, {
			cornerRadius: 32,
			borderColor: "#FFFFFF",
			borderWidth: 12,
			shadow: softShadow("#18191A"),
		});
		assert.equal(isImageLayer(framed), true);
		assert.equal(
			isImageLayer({ ...base, borderColor: null, shadow: null }),
			true,
		);

		for (const bad of [
			{ cornerRadius: -1 },
			{ cornerRadius: Number.NaN },
			{ cornerRadius: "16" },
			{ borderColor: "" },
			{ borderColor: 123 },
			{ borderWidth: 0 },
			{ borderWidth: -4 },
			{ borderWidth: Number.POSITIVE_INFINITY },
			{ shadow: "soft" },
			{ shadow: { color: "#000000", blur: -1, offsetX: 0, offsetY: 0 } },
			{ chrome: "macos" },
			{ chrome: { style: "windows", theme: "light" } },
			{ chrome: { style: "macos", theme: "midnight" } },
			{ chrome: { style: "macos", theme: "light", title: 42 } },
			{ chrome: { style: "macos", theme: "light", title: null } },
			{
				chrome: {
					style: "macos",
					theme: "light",
					title: "a".repeat(MAX_IMAGE_CHROME_TITLE_LENGTH + 1),
				},
			},
		]) {
			assert.equal(isImageLayer({ ...base, ...bad }), false);
		}
	});
});

describe("the thinnest border", () => {
	const bordered = () =>
		withImageStyle(createImageLayer(landscape(), "x", 16, 16, true), {
			borderColor: "#000000",
			borderWidth: 0.004,
		});

	test("stores the smallest width in place of one that rounds to nothing", () => {
		const layer = bordered();
		assert.equal(layer.borderWidth, 0.01);
		assert.equal(isImageLayer(layer), true);
	});

	test("returns the same layer when the stored width doesn't change", () => {
		const layer = bordered();
		assert.equal(withImageStyle(layer, { borderWidth: 0.004 }), layer);
		assert.equal(withImageStyle(layer, { borderWidth: 0.01 }), layer);
	});

	test("is still removed by a width of zero or less", () => {
		for (const borderWidth of [0, -1]) {
			const removed = withImageStyle(bordered(), { borderWidth });
			assert.equal("borderColor" in removed, false);
			assert.equal("borderWidth" in removed, false);
		}
	});
});

describe("image frame chrome", () => {
	const photo = () => landscape().layers[0] as ImageLayer;
	const macosLight: ImageFrameChrome = { style: "macos", theme: "light" };
	const withChrome = (
		layer: ImageLayer,
		chrome: ImageFrameChrome,
	): ImageLayer => ({ ...layer, chrome });

	test("imageChromeHeight is zero without chrome or when not frameable, and scales 28–64 with width", () => {
		const base = photo();
		assert.equal(imageChromeHeight(base), 0);
		assert.equal(imageChromeHeight(withChrome(base, macosLight)), 64);

		const sticker = withChrome(
			createStickerLayer(landscape(), "a", 512, 512, false),
			macosLight,
		);
		assert.equal(imageChromeHeight(sticker), 0);

		const cut = withChrome(withMask(base, "file:///mask.png"), macosLight);
		assert.equal(imageChromeHeight(cut), 0);

		const heightAt = (width: number) =>
			imageChromeHeight(withChrome({ ...base, width }, macosLight));
		assert.equal(heightAt(400), 28);
		assert.equal(heightAt(800), 34);
		assert.equal(heightAt(1200), 50);
		assert.equal(heightAt(3000), 64);
	});

	test("imageFrameBounds adds the header height only when chrome is active", () => {
		const base = photo();
		assert.deepEqual(imageFrameBounds(base), {
			width: 4000,
			height: 3000,
			headerHeight: 0,
		});
		const chromed = withImageStyle(base, { chrome: macosLight });
		const { headerHeight } = imageFrameBounds(chromed);
		assert.equal(headerHeight, 64);
		assert.deepEqual(imageFrameBounds(chromed), {
			width: 4000,
			height: 3000 + headerHeight,
			headerHeight,
		});
	});

	test("hasImageStyle is true when only chrome is set", () => {
		const chromed = withImageStyle(photo(), {
			chrome: macosLight,
			cornerRadius: 0,
		});
		assert.equal("cornerRadius" in chromed, false);
		assert.equal(hasImageStyle(chromed), true);
	});

	test("withImageStyle adds chrome, auto-applies a subtle corner radius on first enable, and respects explicit values", () => {
		const base = photo();
		const chromed = withImageStyle(base, { chrome: macosLight });
		assert.deepEqual(chromed.chrome, { style: "macos", theme: "light" });
		assert.equal(chromed.cornerRadius, 24);

		const explicitZero = withImageStyle(base, {
			chrome: macosLight,
			cornerRadius: 0,
		});
		assert.deepEqual(explicitZero.chrome, { style: "macos", theme: "light" });
		assert.equal("cornerRadius" in explicitZero, false);

		const explicitRadius = withImageStyle(base, {
			chrome: macosLight,
			cornerRadius: 40,
		});
		assert.equal(explicitRadius.cornerRadius, 40);

		const alreadyRounded = withImageStyle(
			withImageStyle(base, { cornerRadius: 12 }),
			{ chrome: macosLight },
		);
		assert.equal(alreadyRounded.cornerRadius, 12);
	});

	test("withImageStyle normalizes the title, trims it, and omits an empty one", () => {
		const base = photo();
		const spaced = withImageStyle(base, {
			chrome: {
				style: "browser",
				theme: "dark",
				title: "  Hello \n  world  ",
			},
		});
		assert.deepEqual(spaced.chrome, {
			style: "browser",
			theme: "dark",
			title: "Hello world",
		});

		const long = withImageStyle(base, {
			chrome: {
				style: "browser",
				theme: "light",
				title: "a".repeat(MAX_IMAGE_CHROME_TITLE_LENGTH + 20),
			},
		});
		assert.equal(long.chrome?.title, "a".repeat(MAX_IMAGE_CHROME_TITLE_LENGTH));

		const blank = withImageStyle(base, {
			chrome: { style: "macos", theme: "light", title: "   " },
		});
		assert.deepEqual(blank.chrome, { style: "macos", theme: "light" });
		assert.equal("title" in (blank.chrome ?? {}), false);
	});

	test("withImageStyle ignores chrome on stickers and masked cutouts and clears it with null", () => {
		const sticker = createStickerLayer(landscape(), "a", 512, 512, false);
		const styledSticker = withImageStyle(sticker, { chrome: macosLight });
		assert.equal("chrome" in styledSticker, false);
		assert.equal(hasImageStyle(styledSticker), false);

		const cut = withMask(photo(), "file:///mask.png");
		const styledCut = withImageStyle(cut, { chrome: macosLight });
		assert.equal("chrome" in styledCut, false);
		assert.equal(hasImageStyle(styledCut), false);

		const chromed = withImageStyle(photo(), { chrome: macosLight });
		const cleared = withImageStyle(chromed, { chrome: null });
		assert.equal("chrome" in cleared, false);
		assert.equal(cleared.cornerRadius, 24);
		const plain = photo();
		assert.equal(withImageStyle(plain, { chrome: null }), plain);
	});

	test("withImageStyle returns the same layer for an unchanged chrome", () => {
		const base = photo();
		const chromed = withImageStyle(base, {
			chrome: { style: "browser", theme: "light", title: "  Docs  " },
		});
		assert.equal(
			withImageStyle(chromed, {
				chrome: { style: "browser", theme: "light", title: "Docs" },
			}),
			chromed,
		);
		const cleared = withImageStyle(chromed, { chrome: null });
		assert.equal(withImageStyle(cleared, { chrome: null }), cleared);
		const unc = photo();
		assert.equal(withImageStyle(unc, { chrome: null }), unc);
	});

	test("isImageLayer accepts legacy images and valid chrome configurations", () => {
		const base = photo();
		assert.equal(isImageLayer(base), true);
		const valid: unknown[] = [
			{ style: "macos", theme: "light" },
			{ style: "macos", theme: "dark", title: "Notes" },
			{ style: "browser", theme: "light", title: "" },
			{ style: "browser", theme: "dark" },
		];
		for (const chrome of valid) {
			assert.equal(isImageLayer({ ...base, chrome }), true);
		}
		assert.equal(isImageLayer({ ...base, chrome: null }), true);
	});
});

describe("a window bar's scale", () => {
	const photo = createImageLayer(
		{ width: 1000, height: 800 },
		"file:///a.jpg",
		600,
		450,
		true,
	);
	const scaled: ImageLayer = {
		...photo,
		chrome: { style: "macos", theme: "light", scale: 0.3 },
	};

	test("leaves the height of a bar without one as it was", () => {
		for (let width = 1; width <= 8000; width += 0.5) {
			const height = imageChromeHeight({
				...photo,
				width,
				chrome: { style: "macos", theme: "light" },
			});
			assert.equal(
				height,
				Math.round(Math.min(Math.max(width * 0.042, 28), 64)),
			);
		}
	});

	test("works the height out in the bar's own units", () => {
		// 600 / 0.3 is 2000 of the bar's units, where it's at its tallest.
		assert.equal(imageChromeHeight(scaled), 64 * 0.3);
	});

	test("survives a change of window, and a new window starts without one", () => {
		const browser = withImageStyle(scaled, {
			chrome: {
				...(scaled.chrome as ImageFrameChrome),
				style: "browser",
				title: "Docs",
			},
		});
		assert.equal(browser.chrome?.scale, 0.3);
		const removed = withImageStyle(browser, { chrome: null });
		const added = withImageStyle(removed, {
			chrome: { style: "macos", theme: "light" },
		});
		assert.equal(added.chrome?.scale, undefined);
		assert.equal(imageChromeHeight(added), 28);
	});

	test("is kept when only it changes", () => {
		const changed = withImageStyle(scaled, {
			chrome: { style: "macos", theme: "light", scale: 0.5 },
		});
		assert.equal(changed.chrome?.scale, 0.5);
	});

	test("is stored only as a finite number above 0", () => {
		assert.ok(isImageLayer(scaled));
		assert.ok(
			isImageLayer({
				...scaled,
				chrome: { ...scaled.chrome, scale: 0.004 },
			}),
		);
		for (const scale of [0, -1, Number.NaN, Infinity, "2", null]) {
			assert.equal(
				isImageLayer({ ...scaled, chrome: { ...scaled.chrome, scale } }),
				false,
				String(scale),
			);
		}
	});
});

describe("image shape masks", () => {
	const photo = () => landscape().layers[0] as ImageLayer;
	const macosLight: ImageFrameChrome = { style: "macos", theme: "light" };

	test("isImageLayer accepts valid masks and null, and rejects malformed ones", () => {
		const base = photo();
		for (const shapeMask of [
			"circle",
			"pill",
			"squircle",
			"diamond",
			"hexagon",
			"star",
			null,
		]) {
			assert.equal(isImageLayer({ ...base, shapeMask }), true);
		}
		for (const shapeMask of ["triangle", "Circle", 1, {}, []]) {
			assert.equal(isImageLayer({ ...base, shapeMask }), false);
		}
	});

	test("imageShapeMask gates on frameability and masks only valid values", () => {
		const masked = withImageStyle(photo(), { shapeMask: "circle" });
		assert.equal(imageShapeMask(masked), "circle");
		assert.equal(imageShapeMask(photo()), null);

		const sticker = createStickerLayer(landscape(), "a", 512, 512, false);
		const styledSticker = withImageStyle(sticker, { shapeMask: "circle" });
		assert.equal(imageShapeMask(styledSticker), null);
		assert.equal("shapeMask" in styledSticker, false);
		assert.equal(imageShapeMask({ ...sticker, shapeMask: "circle" }), null);

		const cut = withMask(photo(), "file:///mask.png");
		const styledCut = withImageStyle(cut, { shapeMask: "circle" });
		assert.equal(imageShapeMask(styledCut), null);
		assert.equal("shapeMask" in styledCut, false);
		assert.equal(imageShapeMask({ ...cut, shapeMask: "star" }), null);
	});

	test("a shape mask hides chrome, and choosing chrome removes it", () => {
		const chromed = withImageStyle(photo(), { chrome: macosLight });
		assert.ok(chromed.chrome);
		const masked = withImageStyle(chromed, { shapeMask: "star" });
		assert.equal(masked.shapeMask, "star");
		assert.deepEqual(masked.chrome, macosLight);

		const chromedAgain = withImageStyle(masked, { chrome: macosLight });
		assert.ok(chromedAgain.chrome);
		assert.equal("shapeMask" in chromedAgain, false);

		const explicitClear = withImageStyle(chromed, {
			shapeMask: "circle",
			chrome: null,
		});
		assert.equal(explicitClear.shapeMask, "circle");
		assert.equal("chrome" in explicitClear, false);
	});

	test("mask owns the silhouette while keeping cornerRadius on disk non-destructively", () => {
		const rounded = withImageStyle(photo(), { cornerRadius: 64 });
		const masked = withImageStyle(rounded, {
			shapeMask: "circle",
			cornerRadius: 0,
		});
		assert.equal("cornerRadius" in masked, false);
		assert.equal(imageCornerRadius(masked), 0);
		assert.equal(imageCornerRadius({ ...rounded, shapeMask: "circle" }), 0);
		assert.deepEqual(imageFrameBounds(masked), {
			width: 4000,
			height: 3000,
			headerHeight: 0,
		});
		assert.equal(
			imageChromeHeight({
				...photo(),
				chrome: macosLight,
				shapeMask: "circle",
			}),
			0,
		);
	});

	test("hasImageStyle is true for shapeMask alone and clearing omits the key", () => {
		const base = photo();
		const masked = withImageStyle(base, { shapeMask: "diamond" });
		assert.equal(hasImageStyle(masked), true);
		assert.equal(withImageStyle(masked, { shapeMask: "diamond" }), masked);

		const cleared = withImageStyle(masked, { shapeMask: null });
		assert.equal("shapeMask" in cleared, false);
		assert.deepEqual(cleared, base);
		assert.equal(withImageStyle(base, { shapeMask: null }), base);
	});
});

describe("image crops", () => {
	const photo = () => landscape().layers[0] as ImageLayer;
	const crop = { x: 0.25, y: 0.25, width: 0.25, height: 0.25 };

	test("isImageLayer accepts valid and full crops and rejects an invalid one", () => {
		const base = photo();
		assert.equal(isImageLayer({ ...base, crop }), true);
		assert.equal(
			isImageLayer({ ...base, crop: { x: 0, y: 0, width: 1, height: 1 } }),
			true,
		);
		for (const bad of [
			{ ...crop, x: -0.1 },
			{ ...crop, width: 0 },
			{ ...crop, x: 0.9, width: 0.2 },
			{ ...crop, y: Number.NaN },
			"crop",
		]) {
			assert.equal(isImageLayer({ ...base, crop: bad }), false);
		}
	});

	test("canCropImage rejects stickers, cutouts, and locked layers", () => {
		const base = photo();
		assert.equal(canCropImage(base), false);
		assert.equal(canCropImage({ ...base, locked: false }), true);
		assert.equal(
			canCropImage({ ...base, locked: false, sticker: true }),
			false,
		);
		assert.equal(
			canCropImage({ ...base, locked: false, mask: "file:///m.png" }),
			false,
		);
	});

	test("withImageCrop clears the key on null or full without adding crop: undefined", () => {
		const base = photo();
		const cropped = withImageCrop(base, crop, "frame");
		assert.deepEqual(cropped.crop, crop);
		const cleared = withImageCrop(cropped, null, "frame");
		assert.equal("crop" in cleared, false);
		const clearedFull = withImageCrop(
			cropped,
			{
				x: 0,
				y: 0,
				width: 1,
				height: 1,
			},
			"frame",
		);
		assert.equal("crop" in clearedFull, false);
		assert.equal(withImageCrop(cropped, { ...crop }, "frame"), cropped);
	});

	test("withImageCrop frame keeps the transform and ignores stickers", () => {
		const base = photo();
		const cropped = withImageCrop(base, crop, "frame");
		assert.deepEqual(cropped.transform, base.transform);
		const sticker = createStickerLayer(landscape(), "a", 512, 512, false);
		assert.equal(withImageCrop(sticker, crop, "frame"), sticker);
	});

	test("withImageCrop pixels keeps every image pixel at its document position", () => {
		const base: ImageLayer = {
			...photo(),
			locked: false,
			flipped: true,
			flippedY: true,
			transform: { x: 900, y: 700, scaleX: 0.7, scaleY: 0.7, rotation: 0.4 },
		};
		const cropped = withImageCrop(
			base,
			{ x: 0.1, y: 0.2, width: 0.5, height: 0.4 },
			"pixels",
		);
		assert.ok(cropped.crop);
		const pixel = { x: 1234, y: 567 };
		const before = toDocumentSpace(
			base.transform,
			imagePixelToLocal(base, pixel),
		);
		const after = toDocumentSpace(
			cropped.transform,
			imagePixelToLocal(cropped, pixel),
		);
		assert.ok(Math.abs(before.x - after.x) < 1e-6);
		assert.ok(Math.abs(before.y - after.y) < 1e-6);
		assert.equal(cropped.transform.scaleX, base.transform.scaleX);
		assert.equal(cropped.transform.rotation, base.transform.rotation);
	});

	test("framing helpers size from the visible frame on cropped layers", () => {
		const base = photo();
		const cropped = withImageCrop(base, crop, "frame");
		assert.deepEqual(imageFrameBounds(cropped), {
			width: 1000,
			height: 750,
			headerHeight: 0,
		});
		assert.equal(imageShadowScale(cropped), 750 * 0.2);
		assert.equal(imageShadowScale(base), MAX_IMAGE_SHADOW_SCALE);

		const rounded = withImageStyle(cropped, { cornerRadius: 99999 });
		assert.equal(imageCornerRadius(rounded), 375);
		const bordered = withImageStyle(cropped, {
			borderColor: "#FFFFFF",
			borderWidth: 99999,
		});
		assert.equal(imageBorderWidth(bordered), 375);

		const chromed = withImageStyle(cropped, {
			chrome: { style: "macos", theme: "light" },
		});
		assert.equal(imageChromeHeight(chromed), Math.round(1000 * 0.042));
		assert.deepEqual(imageFrameBounds(chromed), {
			width: 1000,
			height: 750 + imageChromeHeight(chromed),
			headerHeight: imageChromeHeight(chromed),
		});

		assert.deepEqual(imageFrameBounds(base), {
			width: 4000,
			height: 3000,
			headerHeight: 0,
		});
		assert.equal(imageChromeHeight(base), 0);
	});
});

describe("a window bar above the photo", () => {
	const framed = (extra: Partial<ImageLayer> = {}): ImageLayer => ({
		...createImageLayer(
			{ width: 1280, height: 800 },
			"file:///a.png",
			1280,
			800,
			true,
		),
		transform: { x: 640, y: 400, scaleX: 1, scaleY: 1, rotation: 0 },
		chrome: { style: "macos", theme: "light" },
		...extra,
	});
	const crop = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };

	test("puts the photo's middle half the bar below the layer's", () => {
		assert.equal(imageChromeHeight(framed()), 54);
		assert.deepEqual(imagePixelToLocal(framed(), { x: 640, y: 400 }), {
			x: 0,
			y: 27,
		});
		assert.deepEqual(imageLocalToPixel(framed(), { x: 0, y: 27 }), {
			x: 640,
			y: 400,
		});
		assert.deepEqual(
			imagePixelToLocal(framed({ flippedY: true }), { x: 640, y: 0 }),
			{ x: 0, y: 427 },
		);
		assert.deepEqual(
			imagePixelToLocal(framed({ flipped: true }), { x: 0, y: 0 }),
			{ x: 640, y: -373 },
		);
		assert.deepEqual(imagePixelToLocal(framed({ crop }), { x: 640, y: 400 }), {
			x: 0,
			y: 14,
		});
	});

	test("converts there and back as the photo is drawn", () => {
		for (const extra of [
			{},
			{ flipped: true },
			{ flippedY: true },
			{ crop },
			{ crop, flipped: true, flippedY: true },
		]) {
			const layer = framed(extra);
			const pixel = { x: 500, y: 320 };
			const local = imagePixelToLocal(layer, pixel);
			assertNear(
				toDocumentSpace(layer.transform, local),
				drawnAt(layer, pixel),
			);
			assertNear(imageLocalToPixel(layer, local), pixel);
		}
	});

	test("keeps pixels still when a narrower crop shrinks the bar", () => {
		const pixel = { x: 100, y: 100 };
		for (const flips of [{}, { flipped: true }, { flippedY: true }]) {
			const full: ImageLayer = {
				...framed(flips),
				width: 2000,
				height: 1000,
				transform: { x: 1000, y: 600, scaleX: 2, scaleY: 2, rotation: 0.3 },
			};
			const cropped = withImageCrop(
				full,
				{ x: 0, y: 0, width: 0.25, height: 0.5 },
				"pixels",
			);
			assert.equal(imageChromeHeight(full), 64);
			assert.equal(imageChromeHeight(cropped), 28);
			assertNear(drawnAt(cropped, pixel), drawnAt(full, pixel));
		}
		const cropped = withImageCrop(
			{
				...framed(),
				width: 2000,
				height: 1000,
				transform: { x: 1000, y: 600, scaleX: 1, scaleY: 1, rotation: 0 },
			},
			{ x: 0, y: 0, width: 0.25, height: 0.5 },
			"pixels",
		);
		assertNear(cropped.transform, { x: 250, y: 368 });
	});
});

describe("imageChromeBarBox", () => {
	const card = { x: -270, y: -164, width: 540, height: 328 };

	test("spans the card's top without a border", () => {
		assert.deepEqual(imageChromeBarBox(card, 28, 0), {
			x: -270,
			y: -164,
			width: 540,
			height: 28,
		});
	});

	test("sits inside a border on every side, at its full height", () => {
		assert.deepEqual(imageChromeBarBox(card, 28, 60), {
			x: -210,
			y: -104,
			width: 420,
			height: 28,
		});
	});

	test("stays inside the widest border, or is left out", () => {
		for (const [width, height] of [
			[1600, 900],
			[800, 800],
			[900, 1600],
		]) {
			for (const crop of [null, { x: 0.2, y: 0.1, width: 0.3, height: 0.05 }]) {
				const photo = createImageLayer(landscape(), "x", width, height, true);
				const layer = withImageStyle(withImageCrop(photo, crop, "frame"), {
					chrome: { style: "browser", theme: "dark", title: "" },
					borderColor: "#000000",
					borderWidth: 10_000,
				});
				const bounds = imageFrameBounds(layer);
				const border = imageBorderWidth(layer);
				const box = imageChromeBarBox(
					{ x: 0, y: 0, width: bounds.width, height: bounds.height },
					bounds.headerHeight,
					border,
				);
				const visible = imageVisibleSize(layer);
				assert.equal(box === null, visible.width <= visible.height);
				if (!box) continue;
				assert.ok(box.width > 0);
				assert.equal(box.height, bounds.headerHeight);
				assert.ok(box.y + box.height <= bounds.height - border);
			}
		}
	});
});

describe("a window remembered under a shape mask", () => {
	const photo = () =>
		createDocumentFromImage("a", 1600, 1200, false).layers[0] as ImageLayer;
	const window: ImageFrameChrome = {
		style: "browser",
		theme: "dark",
		title: "example.com",
	};
	const windowed = () => withImageStyle(photo(), { chrome: window });
	const masked = () => withImageStyle(windowed(), { shapeMask: "circle" });

	test("choosing a mask keeps the window, undrawn", () => {
		const layer = masked();
		assert.equal(layer.shapeMask, "circle");
		assert.deepEqual(layer.chrome, window);
		assert.equal(imageChromeHeight(layer), 0);
		const other = withImageStyle(layer, { shapeMask: "star" });
		assert.deepEqual(other.chrome, window);
	});

	test("choosing a window removes the mask", () => {
		const layer = withImageStyle(masked(), {
			chrome: { style: "macos", theme: "dark" },
		});
		assert.equal("shapeMask" in layer, false);
		assert.deepEqual(layer.chrome, { style: "macos", theme: "dark" });
		const same = withImageStyle(masked(), { chrome: window });
		assert.equal("shapeMask" in same, false);
		assert.deepEqual(same.chrome, window);
	});

	test("removing the mask brings the window back at the radius it had", () => {
		const before = windowed();
		const layer = withImageStyle(masked(), { shapeMask: null });
		assert.equal("shapeMask" in layer, false);
		assert.deepEqual(layer.chrome, window);
		assert.equal(layer.cornerRadius, before.cornerRadius);
		assert.deepEqual(imageFrameBounds(layer), imageFrameBounds(before));
		const square = withImageStyle(before, { cornerRadius: 0 });
		const again = withImageStyle(
			withImageStyle(square, { shapeMask: "circle" }),
			{ shapeMask: null },
		);
		assert.equal("cornerRadius" in again, false);
	});

	test("an edit that names both keeps the mask and stores the window", () => {
		const layer = withImageStyle(photo(), {
			chrome: window,
			shapeMask: "circle",
		});
		assert.equal(layer.shapeMask, "circle");
		assert.deepEqual(layer.chrome, window);
		assert.equal("cornerRadius" in layer, false);
		const renamed = withImageStyle(masked(), {
			chrome: { ...window, title: "tuck.tools" },
			shapeMask: "circle",
		});
		assert.equal(renamed.shapeMask, "circle");
		assert.equal(renamed.chrome?.title, "tuck.tools");
	});

	test("an edit that clears both clears both", () => {
		const layer = withImageStyle(masked(), {
			chrome: null,
			shapeMask: null,
		});
		assert.equal("chrome" in layer, false);
		assert.equal("shapeMask" in layer, false);
	});

	test("other style edits keep both", () => {
		const layer = withImageStyle(masked(), { borderColor: "#000000" });
		assert.equal(layer.shapeMask, "circle");
		assert.deepEqual(layer.chrome, window);
	});

	test("has the bounds of a masked photo without one", () => {
		const bare = withImageStyle(photo(), { shapeMask: "circle" });
		assert.deepEqual(imageFrameBounds(masked()), imageFrameBounds(bare));
		assert.equal(maxImageCornerRadius(masked()), maxImageCornerRadius(bare));
		assert.deepEqual(
			imageLocalToPixel(masked(), { x: 3, y: 4 }),
			imageLocalToPixel(bare, { x: 3, y: 4 }),
		);
		assert.equal(isImageLayer(masked()), true);
	});
});
