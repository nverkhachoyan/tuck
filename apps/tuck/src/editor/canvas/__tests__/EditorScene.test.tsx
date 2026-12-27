/// <reference types="node" />
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
	beforeAll,
	beforeEach,
	describe,
	expect,
	jest,
	test,
} from "@jest/globals";
import { renderHook } from "@testing-library/react-native";
import { type ReactElement, useEffect, useState } from "react";
import { PixelRatio } from "react-native";
import * as reanimated from "react-native-reanimated";
import {
	AlphaType,
	ColorType,
	Group,
	Skia,
	type SkTypefaceFontProvider,
} from "react-native-skia";
import { SkiaSGRoot } from "react-native-skia/lib/module/sksg/Reconciler";
import {
	createBlankDocument,
	type EditorDocument,
} from "../../document/document";
import type { Size } from "../../document/geometry";
import { groupBounds } from "../../document/geometry";
import { identityTransform } from "../../layers/base";
import { createImageLayer, type ImageLayer } from "../../layers/image/image";
import { LayerContent } from "../../layers/LayerContent";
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
import { createSpotlightLayer } from "../../layers/spotlight/spotlight";
import { createTextLayer } from "../../layers/text/text";
import { useDecodedFills, useDecodedImage } from "../../render/useDecodedImage";
import { dimmedLayerIds } from "../dimmedLayers";
import { EditorScene, type SceneDraft } from "../EditorScene";
import { layerBounds } from "../selection/layerBounds";
import { resizeMode } from "../selection/layerTargets";
import {
	holdGroup,
	type LiveTransform,
	SELECTION_GROUP_ID,
	useLiveTransform,
} from "../selection/liveTransform";

let mockProvider: SkTypefaceFontProvider;

jest.mock("../../render/useDecodedImage");
jest.mock("../../render/fonts", () => ({
	...jest.requireActual<object>("../../render/fonts"),
	getFontProvider: () => mockProvider,
}));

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

beforeAll(() => {
	const typeface = Skia.Typeface.MakeFromData(
		Skia.Data.fromBytes(
			new Uint8Array(
				readFileSync(
					resolve(__dirname, "../../../../assets/fonts/Inter-Regular.ttf"),
				),
			),
		),
	);
	assert.ok(typeface);
	mockProvider = Skia.TypefaceFontProvider.Make();
	mockProvider.registerFont(typeface, "Inter-Regular");
});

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

async function paint(root: SkiaSGRoot, element: ReactElement) {
	await root.render(element);
	// The mappers that place each layer start in effects, which React runs
	// before it renders again.
	await root.render(element);
	const surface = Skia.Surface.MakeOffscreen(WIDTH, HEIGHT);
	assert.ok(surface);
	root.drawOnCanvas(surface.getCanvas());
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
		return [pixels[i], pixels[i + 1], pixels[i + 2]] as const;
	};
}

function createRoot() {
	// Skia's own reconciler renders outside any `act`.
	Object.assign(global, { IS_REACT_ACT_ENVIRONMENT: false });
	return new SkiaSGRoot(Skia as never);
}

async function draw(element: ReactElement) {
	const root = createRoot();
	const pixel = await paint(root, element);
	root.unmount();
	return pixel;
}

function scene(
	layers: Layer[],
	live: LiveTransform,
	{
		draft = null,
		dimmedIds = new Set<string>(),
		selected,
		selectedLayerId,
		groupMembers = [],
		groups,
		size = canvas,
		offset = 0,
		zoom = 1,
	}: {
		draft?: SceneDraft | null;
		dimmedIds?: ReadonlySet<string>;
		selected?: Layer;
		selectedLayerId?: string | null;
		groupMembers?: readonly Layer[];
		groups?: EditorDocument["groups"];
		size?: Size;
		offset?: number;
		zoom?: number;
	} = {},
) {
	const document: EditorDocument = {
		...canvas,
		width: size.width,
		height: size.height,
		layers,
		groups,
	};
	return (
		<Group
			transform={[
				{ translateX: offset },
				{ translateY: offset },
				{ scale: zoom },
			]}
		>
			<EditorScene
				document={document}
				selectedLayerId={selectedLayerId ?? selected?.id ?? null}
				selectedLayers={selected ? [selected] : []}
				draft={draft}
				viewScale={sharedValue(zoom)}
				settledScale={1}
				live={live}
				stroke={null}
				outlinedLayer={null}
				groupMembers={groupMembers}
				marquee={
					{ active: sharedValue(false), replaces: sharedValue(false) } as never
				}
				adjusting={null}
				cuttingOutId={null}
				dimmedIds={dimmedIds}
				regions={[]}
				onImageError={() => {}}
			/>
		</Group>
	);
}

async function liveTransform(): Promise<LiveTransform> {
	const hook = await renderHook(() => useLiveTransform());
	return hook.result.current;
}

// Whether the secret's color shows at a point, with `dragged` moved to the secret's x and `y`.
async function drawDrag(layers: Layer[], dragged: Layer | null, y = SECRET.y) {
	const live = await liveTransform();
	if (dragged) {
		const { halfWidth, halfHeight } = layerBounds(dragged);
		live.activeId.value = dragged.id;
		live.x.value = SECRET.x;
		live.y.value = y;
		live.halfWidth.value = halfWidth;
		live.halfHeight.value = halfHeight;
	}
	const pixel = await draw(scene(layers, live));
	return (point: { x: number; y: number }) => {
		const [r, g] = pixel(point);
		return r - g > 200;
	};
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

describe("dragging a copy of a group with a locked redaction", () => {
	test.each(cases)(
		"hides it in the preview too: $type $shape",
		async ({ create, effect }) => {
			jest.mocked(useDecodedImage).mockReturnValue(topHalfMask(80));
			const redaction = { ...create(effect), locked: true };
			// The mask covers its top half only.
			const y = redaction.shape === "mask" ? 140 : 160;
			const x = redaction.transform.x;
			const hidden = box(x, y, 12, "#FF0000");
			const groups = [
				{ id: "g", name: "Group 1", layerIds: [hidden.id, redaction.id] },
			];
			const live = await liveTransform();
			live.activeId.value = hidden.id;
			live.x.value = x + 150;
			live.y.value = y - 60;
			live.halfWidth.value = layerBounds(hidden).halfWidth;
			live.halfHeight.value = layerBounds(hidden).halfHeight;
			live.duplicating.value = true;
			// The animated reaction that shows the preview doesn't run in Node.
			const shown = jest
				.spyOn(reanimated, "useAnimatedReaction")
				.mockImplementation(((
					prepare: () => unknown,
					react: (now: unknown, before: unknown) => void,
				) => {
					useEffect(() => react(prepare(), null));
				}) as never);
			try {
				const isRed = async (groups: EditorDocument["groups"]) => {
					const root = createRoot();
					const element = scene([hidden, redaction], live, {
						selected: hidden,
						groups,
					});
					// The first render's effects show the preview and the second mounts it,
					// so that "paint" runs the preview's own.
					await root.render(element);
					await root.render(element);
					const pixel = await paint(root, element);
					root.unmount();
					return [
						{ x, y },
						{ x: x + 150, y: y - 60 },
					].map((point) => {
						const [r, g] = pixel(point);
						return r - g > 200;
					});
				};
				assert.deepEqual(await isRed([]), [false, true]);
				assert.deepEqual(await isRed(groups), [false, false]);
			} finally {
				shown.mockRestore();
			}
		},
	);

	test.each(cases)(
		"keeps both resting and moving group covered when locked redaction is in groupMembers: $type $shape",
		async ({ create, effect }) => {
			jest.mocked(useDecodedImage).mockReturnValue(topHalfMask(80));
			const redaction = { ...create(effect), locked: true };
			const y = redaction.shape === "mask" ? 140 : 160;
			const x = redaction.transform.x;
			const hidden = box(x, y, 12, "#FF0000");
			const groups = [
				{ id: "g", name: "Group 1", layerIds: [hidden.id, redaction.id] },
			];
			const members = [hidden, redaction].map((layer) => ({
				transform: layer.transform,
				box: layerBounds(layer),
				resizeMode: resizeMode(layer),
				effect: layer.type === "redaction" ? layer.effect : undefined,
			}));
			const bounds = groupBounds(members);
			assert.ok(bounds);
			const live = await liveTransform();
			holdGroup(live, {
				ids: [hidden.id, redaction.id],
				selectedIds: [hidden.id],
				members,
				state: { ...bounds, resizeMode: "none" },
			});
			live.x.value += 150;
			live.y.value -= 60;
			live.duplicating.value = true;
			const shown = jest
				.spyOn(reanimated, "useAnimatedReaction")
				.mockImplementation(((
					prepare: () => unknown,
					react: (now: unknown, before: unknown) => void,
				) => {
					useEffect(() => react(prepare(), null));
				}) as never);
			try {
				const root = createRoot();
				const element = scene([hidden, redaction], live, {
					selected: hidden,
					selectedLayerId: SELECTION_GROUP_ID,
					groupMembers: [hidden, redaction],
					groups,
				});
				await root.render(element);
				await root.render(element);
				const pixel = await paint(root, element);
				root.unmount();
				for (const point of [
					{ x, y },
					{ x: x + 150, y: y - 60 },
				]) {
					const [r, g] = pixel(point);
					assert.ok(r - g <= 200, `uncovered at (${point.x}, ${point.y})`);
				}
			} finally {
				shown.mockRestore();
			}
		},
	);
});

function solidImage(color: string, width = 4, height = 4) {
	const surface = Skia.Surface.MakeOffscreen(width, height);
	assert.ok(surface);
	surface.getCanvas().drawColor(Skia.Color(color));
	surface.flush();
	return surface.makeImageSnapshot();
}

function stripedImage(size: number) {
	const surface = Skia.Surface.MakeOffscreen(size, size);
	assert.ok(surface);
	surface.getCanvas().drawColor(Skia.Color("#FFFFFF"));
	const black = Skia.Paint();
	black.setColor(Skia.Color("#000000"));
	for (let x = 0; x < size; x += 16) {
		surface.getCanvas().drawRect({ x, y: 0, width: 8, height: size }, black);
	}
	surface.flush();
	return surface.makeImageSnapshot();
}

// Lines that go on across the canvas's left and right edges.
function rowsImage(size: number, first: number) {
	const surface = Skia.Surface.MakeOffscreen(size, size);
	assert.ok(surface);
	surface.getCanvas().drawColor(Skia.Color("#FFFFFF"));
	const black = Skia.Paint();
	black.setColor(Skia.Color("#000000"));
	for (let y = first; y < size; y += 16) {
		surface.getCanvas().drawRect({ x: 0, y, width: size, height: 8 }, black);
	}
	surface.flush();
	return surface.makeImageSnapshot();
}

function photo(uri: string, x: number, y: number, width: number) {
	return {
		...createImageLayer(canvas, uri, width, width, true),
		transform: { ...identityTransform, x, y },
	};
}

const box = (x: number, y: number, size: number, color: string) =>
	createShapeLayer(
		"rectangle",
		{ x, y, width: size, height: size, rotation: 0 },
		{ color, strokeWidth: 2, fillMode: "filled" },
	);

// White, so what's faded over it keeps a third of its own color.
const cropped = photo("#FFFFFF", 180, 100, 360);

async function drawCrop(
	layers: Layer[],
	cropping: boolean,
	target: ImageLayer = cropped,
) {
	const draft: SceneDraft = {
		layer: target,
		isNew: false,
		render: () => <LayerContent layer={target} onImageError={() => {}} />,
	};
	return draw(
		scene(
			layers,
			await liveTransform(),
			cropping
				? {
						draft,
						dimmedIds: dimmedLayerIds(layers, {
							type: "imageCrop",
							layerId: target.id,
						}),
					}
				: {},
		),
	);
}

function near(actual: readonly number[], expected: readonly number[]) {
	assert.ok(
		actual.every((value, i) => Math.abs(value - expected[i]) <= 3),
		`${actual} is not ${expected}`,
	);
}

// What's a third as strong as `color` over white.
const faded = (color: readonly number[]) =>
	color.map((value) => Math.round(255 - (255 - value) * 0.33));

describe("cropping a photo", () => {
	const mounted = jest.fn();
	beforeEach(() => {
		const images = new Map<string, ReturnType<typeof solidImage>>();
		mounted.mockClear();
		jest.mocked(useDecodedImage).mockImplementation((uri) => {
			// Once for each time what draws it mounts.
			useState(() => uri !== null && mounted(uri));
			if (uri === null) return null;
			const image =
				images.get(uri) ??
				(uri === "stripes" ? stripedImage(360) : solidImage(uri));
			images.set(uri, image);
			return image;
		});
		const fills = new Map();
		jest.mocked(useDecodedFills).mockReturnValue(fills);
	});

	const RED = [255, 0, 0] as const;
	const text = {
		...createTextLayer(canvas, "M", {
			color: "#FF0000",
			backgroundColor: "#FF0000",
		}),
		transform: { ...identityTransform, x: 60, y: 60 },
	};
	const shape = box(160, 60, 40, "#FF0000");
	const above = photo("#000000", 260, 60, 40);

	test("fades a text, a shape and a photo above it", async () => {
		const layers = [cropped, text, shape, above];
		const at = [text.transform, shape.transform, above.transform];
		const resting = await drawCrop(layers, false);
		near(resting(at[0]), RED);
		near(resting(at[1]), RED);
		near(resting(at[2]), [0, 0, 0]);
		const cropping = await drawCrop(layers, true);
		near(cropping(at[0]), faded(RED));
		near(cropping(at[1]), faded(RED));
		near(cropping(at[2]), faded([0, 0, 0]));
	});

	test("leaves the layers below it as they are", async () => {
		const below = photo("#000000", 100, 100, 40);
		const small = photo("#FFFFFF", 260, 100, 40);
		const layers = [below, small];
		const pixel = await draw(
			scene(layers, await liveTransform(), {
				dimmedIds: dimmedLayerIds(layers, {
					type: "imageCrop",
					layerId: small.id,
				}),
			}),
		);
		near(pixel(below.transform), [0, 0, 0]);
	});

	test("keeps a faded photo's own opacity and blend mode", async () => {
		const see = { ...above, opacity: 0.5 };
		near(
			(await drawCrop([cropped, see], true))(above.transform),
			[213, 213, 213],
		);
		const green = photo("#00FF00", 100, 100, 60);
		const yellow: ImageLayer = {
			...photo("#FFFF00", 100, 100, 40),
			blend: "multiply",
		};
		// Over the faded green: drawn normally, its red would be 199.
		const pixel = await drawCrop([cropped, green, yellow], true);
		near(pixel(yellow.transform), [171, 255, 115]);
	});

	test("fades a spotlight's darkening", async () => {
		const spotlight = createSpotlightLayer(
			{ x: 100, y: 50, width: 60, height: 60 },
			{ dimColor: "#000000", dimOpacity: 0.6, borderWidth: 0 },
		);
		const outside = { x: 300, y: 170 };
		const layers = [cropped, spotlight];
		near((await drawCrop(layers, false))(outside), [102, 102, 102]);
		near((await drawCrop(layers, true))(outside), faded([102, 102, 102]));
	});

	test.each(effects)(
		"draws a $type redaction above it as before",
		async (effect) => {
			const striped = photo("stripes", 180, 100, 360);
			const layers = [striped, createRedactionBox(AWAY, effect)];
			const resting = await drawCrop(layers, false, striped);
			const cropping = await drawCrop(layers, true, striped);
			for (let x = AWAY.x + 2; x < AWAY.x + AWAY.width; x += 3) {
				for (let y = AWAY.y + 2; y < AWAY.y + AWAY.height; y += 8) {
					near(cropping({ x, y }), resting({ x, y }));
				}
			}
		},
	);

	test.each(effects)(
		"shows none of a faded layer through a solid redaction, nor a $type one more of it",
		async (effect) => {
			const under = photo("#000000", 70, 130, 40);
			const layers = [cropped, under, createRedactionBox(AWAY, effect)];
			const resting = await drawCrop(layers, false);
			const cropping = await drawCrop(layers, true);
			for (let x = AWAY.x + 2; x < AWAY.x + AWAY.width; x += 8) {
				for (let y = AWAY.y + 2; y < AWAY.y + AWAY.height; y += 8) {
					if (effect.type === "solid") {
						near(cropping({ x, y }), resting({ x, y }));
					} else {
						assert.ok(cropping({ x, y })[0] >= resting({ x, y })[0] - 3);
					}
				}
			}
		},
	);

	const source = box(SECRET.x, SECRET.y, 12, "#FF0000");

	test("fades a loupe above it once, lens and all", async () => {
		const pixel = await drawCrop([cropped, source, loupe], true);
		near(pixel(SECRET), faded(RED));
		near(pixel(LENS), faded(RED));
	});

	const covers = effects.flatMap((effect) =>
		["under", "over"].map((place) => ({ type: effect.type, effect, place })),
	);

	test.each(covers)(
		"shows in a faded loupe what it showed, faded: $type redaction $place it",
		async ({ effect, place }) => {
			const redaction = createRedactionBox(
				{ x: SECRET.x - 30, y: SECRET.y - 30, width: 60, height: 60 },
				effect,
			);
			const layers =
				place === "under"
					? [cropped, source, redaction, loupe]
					: [cropped, source, loupe, redaction];
			const resting = await drawCrop(layers, false);
			const cropping = await drawCrop(layers, true);
			for (let dx = -12; dx <= 12; dx += 3) {
				for (let dy = -12; dy <= 12; dy += 3) {
					const at = { x: LENS.x + dx, y: LENS.y + dy };
					near(cropping(at), faded(resting(at)));
				}
			}
		},
	);

	test("doesn't remount a layer when the crop opens or closes", async () => {
		const layers = [cropped, above, createRedactionBox(AWAY, effects[0])];
		const live = await liveTransform();
		const root = createRoot();
		await paint(root, scene(layers, live));
		mounted.mockClear();
		const dimmedIds = dimmedLayerIds(layers, {
			type: "imageCrop",
			layerId: cropped.id,
		});
		const dimmed = await paint(root, scene(layers, live, { dimmedIds }));
		near(dimmed(above.transform), faded([0, 0, 0]));
		const shown = await paint(root, scene(layers, live));
		near(shown(above.transform), [0, 0, 0]);
		expect(mounted).not.toHaveBeenCalled();
		root.unmount();
	});
});

describe("a redaction across the canvas's edge", () => {
	const SIZE = { width: 200, height: 120 };
	const striped = {
		...photo("stripes", SIZE.width / 2, 60, 360),
		locked: true,
	};
	const inverted = { ...striped, uri: "inverted" };
	// Drawn as nothing, yet of a kind that shows beside the canvas.
	const unseen = { ...box(100, 60, 4, "#808080"), opacity: 0 };
	const RIGHT_AND_LEFT = [0, SIZE.width];

	beforeEach(() => {
		// The surface's, where a point is a pixel.
		jest.spyOn(PixelRatio, "get").mockReturnValue(1);
		const images = {
			stripes: rowsImage(360, 0),
			inverted: rowsImage(360, 8),
			mask: topHalfMask(80),
		};
		jest
			.mocked(useDecodedImage)
			.mockImplementation((uri) => images[uri as keyof typeof images] ?? null);
		jest.mocked(useDecodedFills).mockReturnValue(new Map());
	});

	// Where the canvas ends inside a pixel, which it then fills only in part.
	const views = [
		{ offset: 40, zoom: 1 },
		{ offset: 40.25, zoom: 1 },
		{ offset: 40.5, zoom: 1 },
		{ offset: 40.75, zoom: 0.73 },
		{ offset: 40.5, zoom: 1.37 },
	];
	const viewed = cases.flatMap((one) =>
		views.map((view) => ({ ...one, ...view })),
	);

	test.each(viewed)(
		"covers as much on the canvas and draws nothing beside it: $type $shape, at $offset, zoomed by $zoom",
		async ({ create, effect, offset, zoom }) => {
			const live = await liveTransform();
			const redactions = RIGHT_AND_LEFT.map((x) => {
				const redaction = create(effect);
				return {
					...redaction,
					id: `${redaction.id}-${x}`,
					transform: { ...redaction.transform, x, y: 60 },
				};
			});
			const view = { size: SIZE, offset, zoom };
			const paint = (...layers: Layer[]) => draw(scene(layers, live, view));
			const plain = await paint(striped);
			const cut = await paint(striped, ...redactions);
			const cutInverted = await paint(inverted, ...redactions);
			const whole = await paint(striped, unseen, ...redactions);
			const wholeInverted = await paint(inverted, unseen, ...redactions);
			const start = Math.floor(offset);
			// How far a pixel lies outside those the canvas fills, even in part.
			const past = (at: number, size: number) =>
				Math.max(start - at, at + 1 - Math.ceil(offset + size * zoom));
			let covered = 0;
			let beside = 0;
			for (let y = 0; y < HEIGHT; y++) {
				// Rows that every kind covers whole, clear of its own soft edges.
				const inside = Math.abs((y - offset) / zoom - 49) < 7;
				for (let x = 0; x < WIDTH; x++) {
					const across = past(x, SIZE.width);
					if (inside && across <= 0 && across > -10) {
						// How much of the photo shows through.
						const now = cut({ x, y })[0] - cutInverted({ x, y })[0];
						const before = whole({ x, y })[0] - wholeInverted({ x, y })[0];
						assert.ok(Math.abs(now) <= Math.abs(before) + 3, `${now} at ${x}`);
						covered++;
					} else if (Math.max(across, past(y, SIZE.height)) > 2) {
						near(cut({ x, y }), plain({ x, y }));
						if (whole({ x, y })[0] !== plain({ x, y })[0]) beside++;
					}
				}
			}
			assert.ok(covered > 150);
			assert.ok(beside > 200);
		},
	);
});
