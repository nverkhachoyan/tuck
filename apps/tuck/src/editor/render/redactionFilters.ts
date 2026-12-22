import {
	BlendMode,
	ColorChannel,
	type SkImageFilter,
	Skia,
	TileMode,
} from "react-native-skia";
import { type Point, type Transform, toLayerSpace } from "../document/geometry";
import type { RedactionEffect } from "../layers/redaction/redaction";

// In sigmas: past three, a Gaussian's weights round to nothing.
const BLUR_REACH = 3;
// As a share of a square's side, which blurs to about the square's average.
const PIXEL_BLUR = 1 / 3;
// Where in its square each pass samples. `samplePixels` can't take under a half.
const PIXEL_SAMPLES = [1 / 2, 11 / 16];

// Alpha is raised until any trace of content is solid.
const SOLID = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 255, 0];
const SOLID_BLACK = [
	0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 255, 0,
];

export type FilterEffect = Exclude<RedactionEffect, { type: "solid" }>;

// Skia maps a sigma through the canvas's transform, so the layer's scale is
// divided out to leave `radius` in document pixels.
function layerBlur(radius: number, scale: number): number {
	"worklet";
	return radius / scale;
}

// The ramps are gray because red and green bleed into each other on a Display P3
// canvas. Their alpha, a constant half, moves nothing on the other axis. Frees `input`.
function samplePixels(
	input: SkImageFilter,
	share: number,
	width: number,
	height: number,
	origin: Point,
): SkImageFilter {
	"worklet";
	const reach = share * 2;
	const end = 1 - 1 / reach;
	const ramp = (from: Point, to: Point) => {
		const gradient = Skia.Shader.MakeLinearGradient(
			from,
			to,
			[Skia.Color([1, 1, 1, 0.5]), Skia.Color([end, end, end, 0.5])],
			null,
			TileMode.Repeat,
		);
		const filter = Skia.ImageFilter.MakeShader(gradient);
		gradient.dispose();
		return filter;
	};
	const rampX = ramp({ x: origin.x, y: 0 }, { x: origin.x + width, y: 0 });
	const rampY = ramp({ x: 0, y: origin.y }, { x: 0, y: origin.y + height });
	const across = Skia.ImageFilter.MakeDisplacementMap(
		ColorChannel.R,
		ColorChannel.A,
		width * reach,
		rampX,
		input,
	);
	const sampled = Skia.ImageFilter.MakeDisplacementMap(
		ColorChannel.A,
		ColorChannel.R,
		height * reach,
		rampY,
		across,
	);
	for (const part of [input, rampX, across, rampY]) part.dispose();
	return sampled;
}

// Built from filters Skia's web build has: a blur averages each square, and two
// passes sample it, the second evening squares the 8-bit ramps split.
function pixelateFilter(size: number, transform: Transform): SkImageFilter {
	"worklet";
	const width = size / transform.scaleX;
	const height = size / transform.scaleY;
	// The document's origin, so the squares hold still as the layer moves.
	const origin = toLayerSpace(transform, { x: 0, y: 0 });
	const sigma = size * PIXEL_BLUR;
	let filter = Skia.ImageFilter.MakeBlur(
		sigma / transform.scaleX,
		sigma / transform.scaleY,
		TileMode.Clamp,
		null,
	);
	for (const share of PIXEL_SAMPLES) {
		filter = samplePixels(filter, share, width, height, origin);
	}
	return filter;
}

// A backdrop filter is drawn over what it read, which would show through wherever
// the canvas isn't opaque. Black covers what filtered away to nothing. Frees `input`.
function coverBackdrop(input: SkImageFilter): SkImageFilter {
	"worklet";
	const solid = Skia.ColorFilter.MakeMatrix(SOLID);
	const black = Skia.ColorFilter.MakeMatrix(SOLID_BLACK);
	const filtered = Skia.ImageFilter.MakeColorFilter(solid, input);
	const cover = Skia.ImageFilter.MakeColorFilter(black, null);
	const covered = Skia.ImageFilter.MakeBlend(
		BlendMode.SrcOver,
		cover,
		filtered,
	);
	for (const part of [input, solid, black, filtered, cover]) part.dispose();
	return covered;
}

export function blurFilter(radius: number, scaleX: number): SkImageFilter {
	"worklet";
	const sigma = layerBlur(radius, scaleX);
	return coverBackdrop(
		Skia.ImageFilter.MakeBlur(sigma, sigma, TileMode.Clamp, null),
	);
}

export function redactionFilter(
	effect: FilterEffect,
	transform: Transform,
): SkImageFilter {
	"worklet";
	if (effect.type === "blur") {
		return blurFilter(effect.radius, transform.scaleX);
	}
	return coverBackdrop(pixelateFilter(effect.size, transform));
}

export function filterReach(
	effect: RedactionEffect,
	transform: Transform,
): number {
	"worklet";
	switch (effect.type) {
		case "solid":
			return 0;
		case "blur":
			return layerBlur(effect.radius, transform.scaleX) * BLUR_REACH;
		case "pixelate":
			return (
				(effect.size / Math.min(transform.scaleX, transform.scaleY)) *
				(1 + PIXEL_BLUR * BLUR_REACH)
			);
	}
}
