import {
	type ComponentProps,
	type ReactNode,
	useLayoutEffect,
	useMemo,
} from "react";
import { Platform } from "react-native";
import {
	BlurMask,
	Group,
	ImageFilter,
	Mask,
	Morphology,
	Paint,
	Path,
	Rect,
	RoundedRect,
	rect,
	rrect,
	type SkImage,
	ColorMatrix as SkiaColorMatrix,
	Image as SkiaImage,
} from "react-native-skia";
import { shortSide } from "../../document/geometry";
import { makeDropShadowFilterRaw } from "../../render/shadowFilter";
import { holdUntilDrawn } from "../../render/skiaMemory";
import { pathFor } from "../../render/strokePaths";
import {
	hasLayerShadow,
	type LayerShadow,
	shadowOpacity,
	shadowReach,
} from "../shadow";
import { adjustmentMatrix, type ColorMatrix } from "./adjustments";
import {
	type CutStroke,
	canFrameImage,
	type ImageLayer,
	imageBorderWidth,
	imageCornerRadius,
	imageShadowScale,
} from "./image";

const MIRRORED_X = [{ scaleX: -1 }];
const MIRRORED_Y = [{ scaleY: -1 }];
const MIRRORED_BOTH = [{ scaleX: -1 }, { scaleY: -1 }];
const SELECTION_WASH = 0.35;
const SELECTION_EDGE = 0.003;

function imageFlipTransform(layer: Pick<ImageLayer, "flipped" | "flippedY">) {
	if (layer.flipped && layer.flippedY) return MIRRORED_BOTH;
	if (layer.flipped) return MIRRORED_X;
	if (layer.flippedY) return MIRRORED_Y;
	return undefined;
}

// With a `selectionColor`, the cut hides nothing: the whole image shows, with what
// the cut keeps washed and outlined in that color.
export function ImageLayerView({
	layer,
	image,
	mask,
	fillImages,
	matrix,
	liveMask,
	selectionColor,
}: {
	layer: ImageLayer;
	image: SkImage;
	mask?: SkImage;
	// The layer's fills' images, by file.
	fillImages?: ReadonlyMap<string, SkImage>;
	matrix?: { value: ColorMatrix };
	liveMask?: ReactNode;
	selectionColor?: string;
}) {
	const { adjustments, maskStrokes } = layer;
	const opacity = layer.opacity ?? 1;
	const saved = useMemo(
		() => adjustments && adjustmentMatrix(adjustments),
		[adjustments],
	);
	if (!selectionColor && opacity <= 0) return null;
	const filter = matrix ?? saved;
	const box = imageBox(layer);
	const color = filter && <SkiaColorMatrix matrix={filter} />;
	const cut = Boolean(mask || maskStrokes || liveMask);
	const frameable = !selectionColor && !cut && canFrameImage(layer);
	const radius = frameable ? imageCornerRadius(layer) : 0;
	const borderWidth = frameable ? imageBorderWidth(layer) : 0;
	const borderColor = borderWidth > 0 ? (layer.borderColor ?? null) : null;
	const shadow =
		!selectionColor && hasLayerShadow(layer.shadow) ? layer.shadow : null;
	// Shadowed images and faded multi-part images (fills or inset border) isolate
	// into a single saved layer so opacity applies once without double-darkening.
	const isolateOpacity =
		!selectionColor &&
		(shadow !== null ||
			(opacity < 1 && (Boolean(layer.fills) || borderColor !== null)));
	const content = !layer.fills ? (
		<SkiaImage
			image={image}
			{...box}
			fit="fill"
			opacity={isolateOpacity ? undefined : layer.opacity}
		>
			{color}
		</SkiaImage>
	) : isolateOpacity || layer.opacity === undefined || layer.opacity === 1 ? (
		<FilledImage
			layer={layer}
			image={image}
			fillImages={fillImages}
			color={color}
		/>
	) : (
		// Faded one by one, the fills would let what they cover show through.
		<Group clip={box}>
			<Group layer={<Paint opacity={layer.opacity} />}>
				<FilledImage
					layer={layer}
					image={image}
					fillImages={fillImages}
					color={color}
				/>
			</Group>
		</Group>
	);
	const cutMask = cut && (
		<CutMask layer={layer} mask={mask}>
			{liveMask}
		</CutMask>
	);
	const flipTransform = imageFlipTransform(layer);
	if (selectionColor) {
		return (
			<Group transform={flipTransform}>
				{content}
				{cutMask && (
					<Selection layer={layer} cutMask={cutMask} color={selectionColor}>
						{content}
					</Selection>
				)}
			</Group>
		);
	}
	const masked = cutMask ? (
		// The mask covers the image exactly, so nothing needs clipping to it,
		// which would draw the image twice.
		<Mask mode="luminance" clip={false} mask={cutMask}>
			{content}
		</Mask>
	) : (
		content
	);
	const mirrored = flipTransform ? (
		<Group transform={flipTransform}>{masked}</Group>
	) : (
		masked
	);
	const framed =
		radius > 0 ? (
			<Group
				clip={rrect(rect(box.x, box.y, box.width, box.height), radius, radius)}
			>
				{mirrored}
				{borderColor && (
					<InsetImageBorder
						box={box}
						radius={radius}
						width={borderWidth}
						color={borderColor}
					/>
				)}
			</Group>
		) : borderColor ? (
			<>
				{mirrored}
				<InsetImageBorder
					box={box}
					radius={0}
					width={borderWidth}
					color={borderColor}
				/>
			</>
		) : (
			mirrored
		);
	if (shadow) {
		return (
			<ShadowedImageGroup
				box={box}
				shadow={shadow}
				scale={imageShadowScale(layer)}
				opacity={opacity}
			>
				{framed}
			</ShadowedImageGroup>
		);
	}
	if (isolateOpacity) {
		return (
			<Group clip={box}>
				<Group layer={<Paint opacity={opacity} />}>{framed}</Group>
			</Group>
		);
	}
	return framed;
}

function InsetImageBorder({
	box,
	radius,
	width,
	color,
}: {
	box: { x: number; y: number; width: number; height: number };
	radius: number;
	width: number;
	color: string;
}) {
	if (radius > 0) {
		// Bleed 1 px past the outer rounded clip while keeping the inner edge at
		// exact `width` so anti-aliased corner pixels show pure border color.
		const bleed = 1;
		const strokeWidth = width + bleed;
		const inset = (width - bleed) / 2;
		const innerRadius = Math.max(0, radius - width);
		const midRadius = innerRadius > 0 ? innerRadius + strokeWidth / 2 : 0;
		return (
			<RoundedRect
				x={box.x + inset}
				y={box.y + inset}
				width={box.width - inset * 2}
				height={box.height - inset * 2}
				r={midRadius}
				style="stroke"
				strokeWidth={strokeWidth}
				color={color}
			/>
		);
	}
	const inset = width / 2;
	return (
		<Rect
			x={box.x + inset}
			y={box.y + inset}
			width={box.width - width}
			height={box.height - width}
			style="stroke"
			strokeWidth={width}
			color={color}
		/>
	);
}

function ShadowedImageGroup({
	box,
	shadow,
	scale,
	opacity,
	children,
}: {
	box: { x: number; y: number; width: number; height: number };
	shadow: LayerShadow;
	scale: number;
	opacity: number;
	children: ReactNode;
}) {
	const alpha = shadowOpacity(shadow);
	const filter = useMemo(
		() =>
			makeDropShadowFilterRaw(
				shadow.color,
				shadow.blur,
				shadow.offsetX,
				shadow.offsetY,
				alpha,
				scale,
			),
		[shadow.color, shadow.blur, shadow.offsetX, shadow.offsetY, alpha, scale],
	);
	useLayoutEffect(
		() => (Platform.OS === "web" ? holdUntilDrawn(filter) : undefined),
		[filter],
	);
	const reach = shadowReach(shadow, scale);
	const clip = rect(
		box.x - reach.left - 1,
		box.y - reach.top - 1,
		box.width + reach.left + reach.right + 2,
		box.height + reach.top + reach.bottom + 2,
	);
	return (
		<Group clip={clip}>
			<Group
				layer={
					<Paint opacity={opacity < 1 ? opacity : undefined}>
						<ImageFilter filter={filter} />
					</Paint>
				}
			>
				{children}
			</Group>
		</Group>
	);
}

export function FilledImage({
	layer,
	image,
	fillImages,
	color,
	sampling,
}: {
	layer: ImageLayer;
	image: SkImage;
	fillImages?: ReadonlyMap<string, SkImage>;
	color?: ReactNode;
	sampling?: ComponentProps<typeof SkiaImage>["sampling"];
}) {
	const box = imageBox(layer);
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

// The outline is where a dilated copy of the mask reaches past the mask:
// morphology, unlike a runtime shader, works on web.
function Selection({
	layer,
	cutMask,
	color,
	children,
}: {
	layer: ImageLayer;
	cutMask: ReactNode;
	color: string;
	children: ReactNode;
}) {
	const edge = SELECTION_EDGE * shortSide(layer);
	return (
		<>
			<Mask mode="luminance" clip={false} mask={cutMask}>
				<Group layer>
					{children}
					<Tint layer={layer} color={color} opacity={SELECTION_WASH} />
				</Group>
			</Mask>
			<Mask
				mode="luminance"
				clip={false}
				mask={
					<Group>
						<Group
							layer={
								<Paint>
									<Morphology operator="dilate" radius={edge} />
								</Paint>
							}
						>
							{cutMask}
						</Group>
						<Group layer={<Paint blendMode="difference" />}>{cutMask}</Group>
					</Group>
				}
			>
				<Rect {...imageBox(layer)} color={color} />
			</Mask>
		</>
	);
}

// `srcATop`, so a transparent image isn't tinted as a box.
function Tint({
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

function imageBox(layer: { width: number; height: number }) {
	return {
		x: -layer.width / 2,
		y: -layer.height / 2,
		width: layer.width,
		height: layer.height,
	};
}

// White/black are mask luminance values, not theme colors.
export function MaskStrokePath({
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
			color={stroke.type === "pen" ? "white" : "black"}
		>
			{stroke.feather !== undefined && (
				<BlurMask blur={stroke.feather} style="normal" />
			)}
		</Path>
	);
}
