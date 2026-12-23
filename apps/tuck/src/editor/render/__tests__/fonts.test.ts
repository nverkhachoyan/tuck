import { describe, expect, jest, test } from "@jest/globals";
import { createImageLayer, withImageStyle } from "../../layers/image/image";
import { loadFallbackFonts } from "../fallbackFonts";
import { loadLayerFonts } from "../fonts";

jest.mock("../fallbackFonts", () => ({
	loadFallbackFonts: jest.fn(async () => {}),
}));

describe("loadLayerFonts", () => {
	test("loads nothing for a window title hidden under a mask", async () => {
		const layer = withImageStyle(
			createImageLayer(
				{ width: 800, height: 600 },
				"file:///photo.jpg",
				800,
				600,
				true,
			),
			{
				chrome: { style: "browser", theme: "light", title: "例え.jp" },
				shapeMask: "circle",
			},
		);
		await loadLayerFonts([layer]);
		expect(loadFallbackFonts).not.toHaveBeenCalled();
	});
});
