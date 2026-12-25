import type { ComponentProps, ReactNode } from "react";
import {
	BlurMask,
	Group,
	Mask,
	Path,
	Rect,
	type SkImage,
	Image as SkiaImage,
} from "react-native-skia";
import { pathFor } from "../../render/strokePaths";
import type { CutStroke, ImageLayer } from "./image";

const MIRRORED_X = [{ scaleX: -1 }];
const MIRRORED_Y = [{ scaleY: -1 }];
const MIRRORED_BOTH = [{ scaleX: -1 }, { scaleY: -1 }];

export function imageFlipTransform(
	layer: Pick<ImageLayer, "flipped" | "flippedY">,
) {
	if (layer.flipped && layer.flippedY) return MIRRORED_BOTH;
	if (layer.flipped) return MIRRORED_X;
	if (layer.flippedY) return MIRRORED_Y;
	return undefined;
}

export function FilledImage({
	layer,
	image,
	box: targetBox,
	fillImages,
	color,
	sampling,
}: {
	layer: ImageLayer;
	image: SkImage;
	box?: { x: number; y: number; width: number; height: number };
	fillImages?: ReadonlyMap<string, SkImage>;
	color?: ReactNode;
	sampling?: ComponentProps<typeof SkiaImage>["sampling"];
}) {
	const box = targetBox ?? imageBox(layer);
	return (
		<>
			<SkiaImage image={image} {...box} fit="fill" sampling={sampling}>
				{color}
			</SkiaImage>
			{layer.fills?.map(({ uri, x, y, width, height }) => {
				const fill = fillImages?.get(uri);
				return (
					fill && (
						<SkiaImage
							key={uri}
							image={fill}
							x={box.x + x}
							y={box.y + y}
							width={width}
							height={height}
							fit="fill"
							sampling={sampling}
						>
							{color}
						</SkiaImage>
					)
				);
			})}
		</>
	);
}

// `srcATop`, so a transparent image isn't tinted as a box.
export function Tint({
	layer,
	color,
	opacity,
}: {
	layer: ImageLayer;
	color: string;
	opacity?: number;
}) {
	return (
		<Rect
			{...imageBox(layer)}
			color={color}
			opacity={opacity}
			blendMode="srcATop"
		/>
	);
}

export function CutMask({
	layer,
	mask,
	sampling,
	children,
}: {
	layer: ImageLayer;
	mask?: SkImage;
	sampling?: ComponentProps<typeof SkiaImage>["sampling"];
	children?: ReactNode;
}) {
	const box = imageBox(layer);
	return (
		<Group>
			{mask ? (
				<SkiaImage image={mask} {...box} fit="fill" sampling={sampling} />
			) : (
				<Rect {...box} color="white" />
			)}
			{layer.maskStrokes?.map((stroke, index) => (
				<MaskStrokePath
					// biome-ignore lint/suspicious/noArrayIndexKey: strokes are only added or removed at the end
					key={index}
					path={pathFor(stroke)}
					stroke={stroke}
				/>
			))}
			{children}
		</Group>
	);
}

export function CutCoverage({
	layer,
	mask,
}: {
	layer: ImageLayer;
	mask?: SkImage;
}) {
	return (
		<Group transform={imageFlipTransform(layer)}>
			<Mask
				mode="luminance"
				clip={false}
				mask={<CutMask layer={layer} mask={mask} />}
			>
				<Rect {...imageBox(layer)} color="white" />
			</Mask>
		</Group>
	);
}

export function imageBox(layer: { width: number; height: number }) {
	return {
		x: -layer.width / 2,
		y: -layer.height / 2,
		width: layer.width,
		height: layer.height,
	};
}

// White/black are mask luminance values, not theme colors.
export function maskStrokeColor(stroke: Pick<CutStroke, "type">): string {
	return stroke.type === "pen" ? "white" : "black";
}

function MaskStrokePath({
	path,
	stroke,
}: {
	path: ComponentProps<typeof Path>["path"];
	stroke: Omit<CutStroke, "points">;
}) {
	return (
		<Path
			path={path}
			style="stroke"
			strokeCap="round"
			strokeJoin="round"
			strokeWidth={stroke.width}
			color={maskStrokeColor(stroke)}
		>
			{stroke.feather !== undefined && (
				<BlurMask blur={stroke.feather} style="normal" />
			)}
		</Path>
	);
}
