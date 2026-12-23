/// <reference types="node" />
import assert from "node:assert/strict";
import { beforeEach, describe, jest, test } from "@jest/globals";
import { renderHook } from "@testing-library/react-native";
import type { ReactElement } from "react";
import * as reanimated from "react-native-reanimated";
import { AlphaType, ColorType, Group, Skia } from "react-native-skia";
import { SkiaSGRoot } from "react-native-skia/lib/module/sksg/Reconciler";
import {
	createBlankDocument,
	type EditorDocument,
} from "../../document/document";
import { identityTransform } from "../../layers/base";
import type { Layer } from "../../layers/layer";
import { createLoupeLayer } from "../../layers/loupe/loupe";
import {
	createRedactionBox,
	createRedactionStrokes,
	type RedactionEffect,
	type RedactionLayer,
	type RedactionMask,
} from "../../layers/redaction/redaction";
import { createShapeLayer } from "../../layers/shape/shape";
import { useDecodedImage } from "../../render/useDecodedImage";
import { EditorScene } from "../EditorScene";
import { layerBounds } from "../selection/layerBounds";
import {
	type LiveTransform,
	useLiveTransform,
} from "../selection/liveTransform";

jest.mock("../../render/useDecodedImage");

const WIDTH = 360;
const HEIGHT = 200;
const SECRET = { x: 60, y: 60 };
const LENS = { x: 250, y: 100 };
const canvas = createBlankDocument(WIDTH, HEIGHT, "#FFFFFF");
const secret = createShapeLayer(
	"rectangle",
	{ ...SECRET, width: 12, height: 12, rotation: 0 },
	{ color: "#FF0000", strokeWidth: 12 },
);
const loupe = createLoupeLayer(
	{ x: LENS.x - 50, y: LENS.y - 50, width: 100, height: 100 },
	{
		source: { x: SECRET.x - LENS.x, y: SECRET.y - LENS.y },
		// Its marker would cover the secret.
		connector: false,
	},
);

// Reanimated's own mock returns derived values Skia doesn't take for shared
// ones, and never runs a mapper.
function sharedValue<T>(value: T) {
	return { value, _isReanimatedSharedValue: true } as never;
}

beforeEach(() => {
	jest
		.spyOn(reanimated, "useDerivedValue")
		.mockImplementation((updater) => sharedValue(updater()));
	jest.spyOn(reanimated, "makeMutable").mockImplementation(sharedValue);
	jest.spyOn(reanimated, "startMapper").mockImplementation((mapper) => {
		mapper();
		return 0;
	});
});

function topHalfMask(size: number) {
	const pixels = new Uint8Array(size * size * 4);
	pixels.fill(255, 0, pixels.length / 2);
	const image = Skia.Image.MakeRaster(
		{
			width: size,
			height: size,
			colorType: ColorType.RGBA_8888,
			alphaType: AlphaType.Unpremul,
		},
		Skia.Data.fromBytes(pixels),
		size * 4,
	);
	assert.ok(image);
	return image;
}

async function draw(element: ReactElement) {
	// Skia's own reconciler renders outside any `act`.
	Object.assign(global, { IS_REACT_ACT_ENVIRONMENT: false });
	const root = new SkiaSGRoot(Skia as never);
	await root.render(element);
	// The mappers that place each layer start in effects.
	await new Promise((resolve) => setTimeout(resolve));
	const surface = Skia.Surface.MakeOffscreen(WIDTH, HEIGHT);
	assert.ok(surface);
	root.drawOnCanvas(surface.getCanvas());
	root.unmount();
	surface.flush();
	const pixels = await surface.makeImageSnapshot().readPixels(0, 0, {
		width: WIDTH,
		height: HEIGHT,
		colorType: ColorType.RGBA_8888,
		alphaType: AlphaType.Unpremul,
	});
	assert.ok(pixels);
	return ({ x, y }: { x: number; y: number }) => {
		const i = (y * WIDTH + x) * 4;
		return pixels[i] - pixels[i + 1] > 200;
	};
}

// Whether the secret's color shows at a point, with `dragged` moved to the secret's x and `y`.
async function drawDrag(layers: Layer[], dragged: Layer | null, y = SECRET.y) {
	const hook = await renderHook(() => useLiveTransform());
	const live: LiveTransform = hook.result.current;
	if (dragged) {
		const { halfWidth, halfHeight } = layerBounds(dragged);
		live.activeId.value = dragged.id;
		live.x.value = SECRET.x;
		live.y.value = y;
		live.halfWidth.value = halfWidth;
		live.halfHeight.value = halfHeight;
	}
	const document: EditorDocument = { ...canvas, layers };
	return draw(
		<Group>
			<EditorScene
				document={document}
				selectedLayerId={null}
				draft={null}
				viewScale={sharedValue(1)}
				settledScale={1}
				live={live}
				stroke={null}
				outlinedLayer={null}
				groupMembers={[]}
				marquee={
					{ active: sharedValue(false), replaces: sharedValue(false) } as never
				}
				adjusting={null}
				cuttingOutId={null}
				dimExcept={null}
				regions={[]}
				onImageError={() => {}}
			/>
		</Group>,
	);
}

const effects: RedactionEffect[] = [
	{ type: "solid", color: "#000000" },
	{ type: "blur", radius: 12 },
	{ type: "pixelate", size: 24 },
];
const AWAY = { x: 30, y: 130, width: 60, height: 60 };
const maskRedaction = (
	effect: RedactionEffect,
	flippedY = false,
): RedactionMask => ({
	type: "redaction",
	id: "mask",
	shape: "mask",
	mask: "mask",
	width: 80,
	height: 80,
	effect,
	flippedY,
	transform: { ...identityTransform, x: 120, y: 160 },
	hidden: false,
	locked: false,
});
const kinds: Record<
	RedactionLayer["shape"],
	(effect: RedactionEffect) => RedactionLayer
> = {
	box: (effect) => createRedactionBox(AWAY, effect),
	strokes: (effect) =>
		createRedactionStrokes(
			{ type: "pen", points: [40, 160, 80, 160], width: 60 },
			effect,
		),
	mask: (effect) => maskRedaction(effect),
};
const cases = Object.entries(kinds).flatMap(([shape, create]) =>
	effects.map((effect) => ({ shape, type: effect.type, create, effect })),
);

describe("a redaction dragged over what a loupe below it magnifies", () => {
	test.each(cases)(
		"hides it in the lens too: $type $shape",
		async ({ create, effect }) => {
			jest.mocked(useDecodedImage).mockReturnValue(topHalfMask(80));
			const redaction = create(effect);
			const layers = [secret, loupe, redaction];
			const resting = await drawDrag(layers, null);
			assert.ok(resting(SECRET));
			assert.ok(resting(LENS));
			// The mask covers its top half only.
			const y = redaction.shape === "mask" ? SECRET.y + 20 : SECRET.y;
			const dragged = await drawDrag(layers, redaction, y);
			assert.ok(!dragged(SECRET));
			assert.ok(!dragged(LENS));
		},
	);

	test.each(effects)(
		"hides it with a $type mask flipped vertically",
		async (effect) => {
			jest.mocked(useDecodedImage).mockReturnValue(topHalfMask(80));
			const redaction = maskRedaction(effect, true);
			const dragged = await drawDrag(
				[secret, loupe, redaction],
				redaction,
				SECRET.y - 20,
			);
			assert.ok(!dragged(SECRET));
			assert.ok(!dragged(LENS));
		},
	);
});
