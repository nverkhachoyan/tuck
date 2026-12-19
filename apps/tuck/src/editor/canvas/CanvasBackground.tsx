import { type DerivedValue, useDerivedValue } from "react-native-reanimated";
import {
	AlphaType,
	ColorType,
	FilterMode,
	ImageShader,
	LinearGradient,
	MipmapMode,
	Rect,
	type SkImage,
	Skia,
	type SkRect,
} from "react-native-skia";
import { parseHex } from "@/ui/color/color";
import { CHECKER_CELL, colors } from "@/ui/theme";
import {
	type DocumentBackground,
	gradientEndpoints,
	type LinearGradientBackground,
} from "../document/background";

const CHECKER_SAMPLING = {
	filter: FilterMode.Nearest,
	mipmap: MipmapMode.None,
} as const;

// Built lazily on first draw so module load does not touch Skia before
// CanvasKit is ready on web; the palette never changes while running.
let checkerTile: SkImage | null = null;

function getCheckerTile(): SkImage {
	if (checkerTile) return checkerTile;
	const light = parseHex(colors.checkerLight) ?? [237, 238, 240];
	const dark = parseHex(colors.checkerDark) ?? [211, 213, 217];
	const pixels = new Uint8Array([
		light[0],
		light[1],
		light[2],
		255,
		dark[0],
		dark[1],
		dark[2],
		255,
		dark[0],
		dark[1],
		dark[2],
		255,
		light[0],
		light[1],
		light[2],
		255,
	]);
	const image = Skia.Image.MakeRaster(
		{
			width: 2,
			height: 2,
			colorType: ColorType.RGBA_8888,
			alphaType: AlphaType.Opaque,
		},
		Skia.Data.fromBytes(pixels),
		8,
	);
	if (!image) throw new Error("Couldn't create checkerboard tile.");
	checkerTile = image;
	return image;
}

// `cell` is in the same units as `bounds`.
function Checkerboard({ bounds, cell }: { bounds: SkRect; cell: number }) {
	const tile = getCheckerTile();
	const period = cell * 2;
	return (
		<Rect rect={bounds}>
			<ImageShader
				image={tile}
				tx="repeat"
				ty="repeat"
				fit="fill"
				x={bounds.x}
				y={bounds.y}
				width={period}
				height={period}
				sampling={CHECKER_SAMPLING}
			/>
		</Rect>
	);
}

export function CanvasBackground({
	bounds,
	background,
	viewScale,
}: {
	bounds: SkRect;
	background: DocumentBackground;
	// Screen pixels per unit of `bounds`.
	viewScale: number;
}) {
	if (background === null) {
		return <Checkerboard bounds={bounds} cell={CHECKER_CELL / viewScale} />;
	}
	if (typeof background === "string") {
		return <Rect rect={bounds} color={background} />;
	}
	const { start, end } = gradientEndpoints(
		background.angle,
		bounds.width,
		bounds.height,
	);
	return (
		<Rect rect={bounds}>
			<LinearGradient
				start={{ x: bounds.x + start.x, y: bounds.y + start.y }}
				end={{ x: bounds.x + end.x, y: bounds.y + end.y }}
				colors={[...background.colors]}
			/>
		</Rect>
	);
}

/**
 * Animated linear gradient evaluated directly over `bounds` (e.g. Crop's live
 * box `DerivedValue<SkRect>`), keeping the crop stage identical to the live
 * editor canvas and offscreen export.
 */
export function AnimatedGradientBackground<R extends SkRect>({
	bounds,
	background,
}: {
	bounds: DerivedValue<R>;
	background: LinearGradientBackground;
}) {
	const angle = background.angle;
	const start = useDerivedValue(() => {
		const { x, y, width, height } = bounds.value;
		const endpoints = gradientEndpoints(angle, width, height);
		return { x: x + endpoints.start.x, y: y + endpoints.start.y };
	}, [bounds, angle]);
	const end = useDerivedValue(() => {
		const { x, y, width, height } = bounds.value;
		const endpoints = gradientEndpoints(angle, width, height);
		return { x: x + endpoints.end.x, y: y + endpoints.end.y };
	}, [bounds, angle]);
	return (
		<Rect rect={bounds}>
			<LinearGradient start={start} end={end} colors={[...background.colors]} />
		</Rect>
	);
}
