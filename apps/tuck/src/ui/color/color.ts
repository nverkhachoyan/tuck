const HEX = /^#([0-9a-f]{6})$/i;

// 8-bit RGB channels, 0 to 255 each.
export type Rgb = [number, number, number];

export function parseHex(hex: string): Rgb | null {
	const match = HEX.exec(hex);
	if (!match) return null;
	const channels = Number.parseInt(match[1], 16);
	return [(channels >> 16) & 255, (channels >> 8) & 255, channels & 255];
}

function toHex(rgb: Rgb): string {
	const channels = rgb.map((channel) =>
		Math.round(Math.min(255, Math.max(0, channel)))
			.toString(16)
			.padStart(2, "0"),
	);
	return `#${channels.join("")}`.toUpperCase();
}

export function isHexColor(value: unknown): value is string {
	return typeof value === "string" && HEX.test(value);
}

// Averages unpremultiplied 8-bit RGBA pixels, each counting as much as it's
// opaque. Null when they're all transparent.
export function averageColor(pixels: ArrayLike<number>): string | null {
	const sum: Rgb = [0, 0, 0];
	let weight = 0;
	for (let i = 0; i + 3 < pixels.length; i += 4) {
		const alpha = pixels[i + 3];
		sum[0] += pixels[i] * alpha;
		sum[1] += pixels[i + 1] * alpha;
		sum[2] += pixels[i + 2] * alpha;
		weight += alpha;
	}
	if (weight === 0) return null;
	return toHex(sum.map((channel) => channel / weight) as Rgb);
}

// `amount` of the way from `from` to `to`, or `from` as it is when either isn't
// `#RRGGBB`.
export function mixColors(from: string, to: string, amount: number): string {
	const start = parseHex(from);
	const end = parseHex(to);
	if (!start || !end) return from;
	return toHex(
		[0, 1, 2].map((i) => start[i] + (end[i] - start[i]) * amount) as Rgb,
	);
}

// WCAG sRGB-to-linear luminance transfer function.
function linear(channel: number): number {
	const value = channel / 255;
	return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

// WCAG's contrast ratio, from 1 to 21, or 1 when either isn't `#RRGGBB`.
export function contrastRatio(a: string, b: string): number {
	const first = parseHex(a);
	const second = parseHex(b);
	if (!first || !second) return 1;
	const [lighter, darker] = [first, second]
		.map(
			([r, g, bl]) =>
				0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(bl),
		)
		.sort((x, y) => y - x);
	return (lighter + 0.05) / (darker + 0.05);
}

// `hue` is in degrees (0 to 360); `saturation` and `value` are 0 to 1.
export type Hsv = { hue: number; saturation: number; value: number };

const TYPED_HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function parseTypedHex(text: string): string | null {
	const match = TYPED_HEX.exec(text.trim());
	if (!match) return null;
	const digits =
		match[1].length === 3
			? [...match[1]].map((digit) => digit + digit).join("")
			: match[1];
	return `#${digits.toUpperCase()}`;
}

export function hsvToHex({ hue, saturation, value }: Hsv): string {
	const h = (((hue % 360) + 360) % 360) / 60;
	const chroma = value * saturation;
	const x = chroma * (1 - Math.abs((h % 2) - 1));
	const [r, g, b]: Rgb =
		h < 1
			? [chroma, x, 0]
			: h < 2
				? [x, chroma, 0]
				: h < 3
					? [0, chroma, x]
					: h < 4
						? [0, x, chroma]
						: h < 5
							? [x, 0, chroma]
							: [chroma, 0, x];
	const m = value - chroma;
	return toHex([(r + m) * 255, (g + m) * 255, (b + m) * 255]);
}

// A gray has no hue, so it takes `fallbackHue`: dragging through white or black
// keeps the hue that was chosen.
export function hexToHsv(hex: string, fallbackHue = 0): Hsv | null {
	const rgb = parseHex(hex);
	if (!rgb) return null;
	const [r, g, b] = rgb.map((channel) => channel / 255);
	const max = Math.max(r, g, b);
	const chroma = max - Math.min(r, g, b);
	let hue = fallbackHue;
	if (chroma > 0) {
		if (max === r) hue = 60 * (((g - b) / chroma + 6) % 6);
		else if (max === g) hue = 60 * ((b - r) / chroma + 2);
		else hue = 60 * ((r - g) / chroma + 4);
	}
	return { hue, saturation: max === 0 ? 0 : chroma / max, value: max };
}

// Maps 1D tone (0 = white, 0.5 = pure hue, 1 = black) into HSV.
export function toneToHsv(hue: number, tone: number): Hsv {
	const t = Math.min(1, Math.max(0, tone));
	if (t <= 0.5) {
		return { hue, saturation: t * 2, value: 1 };
	}
	return { hue, saturation: 1, value: 1 - (t - 0.5) * 2 };
}

// Uses inverse HSL lightness (1 - L) so grays and saturated hues both round-trip
// with `toneToHsv`.
export function hsvToTone({ saturation, value }: Hsv): number {
	const tone = 1 - value * (1 - saturation / 2);
	return Math.min(1, Math.max(0, tone));
}

export function toneGradientCss(pureHex: string): string {
	return `linear-gradient(to right, #FFFFFF 0%, ${pureHex} 50%, #000000 100%)`;
}
