const HEX = /^#([0-9a-f]{6})$/i;

// 8-bit RGB channels, 0 to 255 each.
export type Rgb = [number, number, number];

export function parseHex(hex: string): Rgb | null {
	const match = HEX.exec(hex);
	if (!match) return null;
	const channels = Number.parseInt(match[1], 16);
	return [(channels >> 16) & 255, (channels >> 8) & 255, channels & 255];
}

export function toHex(rgb: Rgb): string {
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

// Alpha-weighted average of unpremultiplied 8-bit RGBA pixels, or null when every pixel is transparent.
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

// Linearly blends two `#RRGGBB` colors by `amount` (0..1); returns `from` unchanged if either color is invalid.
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

// WCAG contrast ratio (1..21) between two `#RRGGBB` colors, or 1 if either is invalid.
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
