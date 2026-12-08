import {
	ColorChannel,
	type SkImageFilter,
	Skia,
	TileMode,
} from "react-native-skia";
import { type Point, type Transform, toLayerSpace } from "../document/geometry";
import type { RedactionEffect } from "../layers/redaction/redaction";

const BLUR_REACH = 3;
const PIXEL_BLUR = 1 / 3;
const PIXEL_SAMPLES = [1 / 2, 11 / 16];

export type FilterEffect = Exclude<RedactionEffect, { type: "solid" }>;

// Skia maps filter sigmas through the canvas transform, so dividing by scale keeps document-pixel strength.
function layerBlur(radius: number, scale: number): number {
	"worklet";
	return radius / scale;
}

// Gray ramps stay neutral on Display P3 canvases (red/green bleed across channels); alpha 0.5 displaces nothing.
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
	const ramp = (from: Point, to: Point) =>
		Skia.ImageFilter.MakeShader(
			Skia.Shader.MakeLinearGradient(
				from,
				to,
				[Skia.Color([1, 1, 1, 0.5]), Skia.Color([end, end, end, 0.5])],
				null,
				TileMode.Repeat,
			),
		);
	const across = Skia.ImageFilter.MakeDisplacementMap(
		ColorChannel.R,
		ColorChannel.A,
		width * reach,
		ramp({ x: origin.x, y: 0 }, { x: origin.x + width, y: 0 }),
		input,
	);
	return Skia.ImageFilter.MakeDisplacementMap(
		ColorChannel.A,
		ColorChannel.R,
		height * reach,
		ramp({ x: 0, y: origin.y }, { x: 0, y: origin.y + height }),
		across,
	);
}

// Skia's web build lacks runtime/matrix filters, so pixelation blurs then samples via two displacement passes
// (the second evens out squares split by 8-bit ramp quantization), aligned to the document origin.
function pixelateFilter(size: number, transform: Transform): SkImageFilter {
	"worklet";
	const width = size / transform.scaleX;
	const height = size / transform.scaleY;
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

export function redactionFilter(
	effect: FilterEffect,
	transform: Transform,
): SkImageFilter {
	"worklet";
	if (effect.type === "blur") {
		const sigma = layerBlur(effect.radius, transform.scaleX);
		return Skia.ImageFilter.MakeBlur(sigma, sigma, TileMode.Clamp, null);
	}
	return pixelateFilter(effect.size, transform);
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
