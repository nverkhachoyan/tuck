import {
	type ComponentProps,
	type ReactNode,
	useLayoutEffect,
	useMemo,
	useSyncExternalStore,
} from "react";
import { Platform } from "react-native";
import {
	BlurMask,
	Circle,
	ClipOp,
	Group,
	ImageFilter,
	Mask,
	Morphology,
	Paint,
	Path,
	Picture,
	Rect,
	RoundedRect,
	rect,
	rrect,
	type SkImage,
	Skia,
	ColorMatrix as SkiaColorMatrix,
	Image as SkiaImage,
	type SkPicture,
	TextAlign as SkTextAlign,
} from "react-native-skia";
import { shortSide } from "../../document/geometry";
import { splitEmojiRuns } from "../../render/emojiRuns";
import {
	fallbackFonts,
	fallbackFontsVersion,
	onFallbackFonts,
} from "../../render/fallbackFonts";
import { getFontProvider } from "../../render/fonts";
import { makeDropShadowFilterRaw } from "../../render/shadowFilter";
import { opsToSkPath } from "../../render/shapePaths";
import { holdUntilDrawn } from "../../render/skiaMemory";
import { pathFor } from "../../render/strokePaths";
import { layerBlendMode, type NonNormalBlendMode } from "../base";
import {
	hasLayerShadow,
	type LayerShadow,
	shadowOpacity,
	shadowReach,
} from "../shadow";
import { textFontFamily } from "../text/text";
import { adjustmentMatrix, type ColorMatrix } from "./adjustments";
import {
	type CutStroke,
	canFrameImage,
	type ImageFrameChrome,
	type ImageLayer,
	imageBorderWidth,
	imageCornerRadius,
	imageFrameBounds,
	imageShadowScale,
	imageShapeMask,
} from "./image";
import { imageShapeMaskOps } from "./shapeMask";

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
	const blendMode = layerBlendMode(layer);
	const blend: NonNormalBlendMode | undefined =
		!selectionColor && blendMode !== "normal" ? blendMode : undefined;
	const saved = useMemo(
		() => adjustments && adjustmentMatrix(adjustments),
		[adjustments],
	);
	const cut = Boolean(mask || maskStrokes || liveMask);
	const frameable = !selectionColor && !cut && canFrameImage(layer);
	const shapeMask = frameable ? imageShapeMask(layer) : null;
	const maskPath = useMemo(
		() =>
			shapeMask
				? opsToSkPath(imageShapeMaskOps(shapeMask, layer.width, layer.height))
				: null,
		[shapeMask, layer.width, layer.height],
	);
	useLayoutEffect(
		() =>
			Platform.OS === "web" && maskPath ? holdUntilDrawn(maskPath) : undefined,
		[maskPath],
	);
	if (!selectionColor && opacity <= 0) return null;
	const filter = matrix ?? saved;
	const color = filter && <SkiaColorMatrix matrix={filter} />;
	const {
		width: cardWidth,
		height: cardHeight,
		headerHeight,
	} = frameable
		? imageFrameBounds(layer)
		: { width: layer.width, height: layer.height, headerHeight: 0 };
	const chrome = frameable && headerHeight > 0 ? (layer.chrome ?? null) : null;
	const cardBox = {
		x: -cardWidth / 2,
		y: -cardHeight / 2,
		width: cardWidth,
		height: cardHeight,
	};
	const contentBox = {
		x: -layer.width / 2,
		y: cardBox.y + headerHeight,
		width: layer.width,
		height: layer.height,
	};
	const radius = frameable ? imageCornerRadius(layer) : 0;
	const borderWidth = frameable ? imageBorderWidth(layer) : 0;
	const borderColor = borderWidth > 0 ? (layer.borderColor ?? null) : null;
	const shadow =
		!selectionColor && hasLayerShadow(layer.shadow) ? layer.shadow : null;
	const multiPart =
		Boolean(layer.fills) || borderColor !== null || chrome !== null;
	// Shadowed images, faded multi-part images, and blended multi-part/cut images
	// isolate into a single saved layer so opacity and blend apply once without seam bleed.
	const isolateLayer =
		!selectionColor &&
		(shadow !== null ||
			(opacity < 1 && multiPart) ||
			(blend !== undefined && (multiPart || cut)));
	const content = !layer.fills ? (
		<SkiaImage
			image={image}
			{...contentBox}
			fit="fill"
			opacity={isolateLayer ? undefined : layer.opacity}
			blendMode={isolateLayer ? undefined : blend}
		>
			{color}
		</SkiaImage>
	) : isolateLayer || layer.opacity === undefined || layer.opacity === 1 ? (
		<FilledImage
			layer={layer}
			image={image}
			box={contentBox}
			fillImages={fillImages}
			color={color}
		/>
	) : (
		// Faded one by one, the fills would let what they cover show through.
		<Group clip={contentBox}>
			<Group layer={<Paint opacity={layer.opacity} />}>
				<FilledImage
					layer={layer}
					image={image}
					box={contentBox}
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
		<Group
			transform={flipTransform}
			origin={headerHeight > 0 ? { x: 0, y: headerHeight / 2 } : undefined}
		>
			{masked}
		</Group>
	) : (
		masked
	);
	const cardContent = chrome ? (
		<>
			<ImageChromeBar
				chrome={chrome}
				box={cardBox}
				headerHeight={headerHeight}
			/>
			{mirrored}
		</>
	) : (
		mirrored
	);
	const framed = maskPath ? (
		<Group clip={maskPath}>
			{mirrored}
			{borderColor && (
				<Path
					path={maskPath}
					style="stroke"
					strokeWidth={borderWidth * 2}
					strokeJoin="round"
					color={borderColor}
				/>
			)}
		</Group>
	) : radius > 0 ? (
		<Group
			clip={rrect(
				rect(cardBox.x, cardBox.y, cardBox.width, cardBox.height),
				radius,
				radius,
			)}
		>
			{cardContent}
			{borderColor && (
				<InsetImageBorder
					box={cardBox}
					radius={radius}
					width={borderWidth}
					color={borderColor}
				/>
			)}
		</Group>
	) : borderColor ? (
		<>
			{cardContent}
			<InsetImageBorder
				box={cardBox}
				radius={0}
				width={borderWidth}
				color={borderColor}
			/>
		</>
	) : (
		cardContent
	);
	if (shadow) {
		return (
			<ShadowedImageGroup
				box={cardBox}
				shadow={shadow}
				scale={imageShadowScale(layer)}
				opacity={opacity}
				blendMode={blend}
			>
				{framed}
			</ShadowedImageGroup>
		);
	}
	if (isolateLayer) {
		return (
			<Group clip={cardBox}>
				<Group
					layer={
						<Paint
							opacity={opacity < 1 ? opacity : undefined}
							blendMode={blend}
						/>
					}
				>
					{framed}
				</Group>
			</Group>
		);
	}
	return framed;
}

const CHROME_PALETTE = {
	light: {
		bar: "#F2F2F7",
		divider: "#D1D1D6",
		text: "#3A3A3C",
		pill: "#FFFFFF",
		pillBorder: "#D1D1D6",
	},
	dark: {
		bar: "#2C2C2E",
		divider: "#48484A",
		text: "#E5E5EA",
		pill: "#1C1C1E",
		pillBorder: "#48484A",
	},
} as const;

const TRAFFIC_LIGHTS = ["#FF5F57", "#FEBC2E", "#28C840"] as const;

function ImageChromeBar({
	chrome,
	box,
	headerHeight,
}: {
	chrome: ImageFrameChrome;
	box: { x: number; y: number; width: number; height: number };
	headerHeight: number;
}) {
	const palette = CHROME_PALETTE[chrome.theme];
	const centerY = box.y + headerHeight / 2;
	const hairline = Math.max(1, headerHeight * 0.035);
	const lightR = Math.max(2.5, Math.min(headerHeight * 0.12, 6));
	const lightGap = lightR * 2.7;
	const lightsStart = box.x + Math.max(headerHeight * 0.45, lightR * 3);
	const lightsEnd = lightsStart + lightGap * 2 + lightR;
	const textMargin = Math.max(lightR * 2, 8);
	const centeredHalfWidth = Math.max(
		0,
		Math.min(box.width / 2 - textMargin, -lightsEnd - textMargin),
	);
	const pillHeight = Math.max(4, headerHeight * 0.5);
	const pillWidth =
		chrome.style === "browser"
			? Math.min(box.width * 0.46, centeredHalfWidth * 2)
			: 0;
	const pillStroke = Math.max(1, headerHeight * 0.03);
	const textMaxWidth =
		chrome.style === "browser"
			? Math.max(0, pillWidth - pillHeight * 0.6)
			: centeredHalfWidth * 2;
	const fontSize = Math.max(8, Math.round(headerHeight * 0.4 * 10) / 10);

	return (
		<>
			<Rect
				x={box.x}
				y={box.y}
				width={box.width}
				height={headerHeight}
				color={palette.bar}
			/>
			{TRAFFIC_LIGHTS.map((color, index) => (
				<Circle
					key={color}
					cx={lightsStart + index * lightGap}
					cy={centerY}
					r={lightR}
					color={color}
				/>
			))}
			{chrome.style === "browser" && pillWidth > 0 && (
				<>
					<RoundedRect
						x={-pillWidth / 2}
						y={centerY - pillHeight / 2}
						width={pillWidth}
						height={pillHeight}
						r={pillHeight / 2}
						color={palette.pill}
					/>
					<RoundedRect
						x={-pillWidth / 2}
						y={centerY - pillHeight / 2}
						width={pillWidth}
						height={pillHeight}
						r={pillHeight / 2}
						style="stroke"
						strokeWidth={pillStroke}
						color={palette.pillBorder}
					/>
				</>
			)}
			{chrome.title && textMaxWidth > 4 && (
				<ImageChromeTitle
					title={chrome.title}
					color={palette.text}
					fontSize={fontSize}
					maxWidth={textMaxWidth}
					barY={box.y}
					headerHeight={headerHeight}
				/>
			)}
			<Rect
				x={box.x}
				y={box.y + headerHeight - hairline}
				width={box.width}
				height={hairline}
				color={palette.divider}
			/>
		</>
	);
}

function recordChromeTitlePicture(
	title: string,
	color: string,
	fontSize: number,
	maxWidth: number,
	barY: number,
	headerHeight: number,
): SkPicture | null {
	let fontProvider: ReturnType<typeof getFontProvider>;
	try {
		fontProvider = getFontProvider();
	} catch {
		return null;
	}
	const builder = Skia.ParagraphBuilder.Make(
		{ textAlign: SkTextAlign.Center, maxLines: 1, ellipsis: "…" },
		fontProvider,
	);
	const { families, emojiFamily } = fallbackFonts({
		text: title,
		font: "sans",
	});
	const baseFamily = textFontFamily("sans");
	const baseStyle = {
		color: Skia.Color(color),
		fontFamilies: [baseFamily, ...families],
		fontSize,
	};
	if (emojiFamily) {
		const emojiStyle = {
			...baseStyle,
			fontFamilies: [emojiFamily, baseFamily, ...families],
		};
		for (const run of splitEmojiRuns(title)) {
			builder.pushStyle(run.emoji ? emojiStyle : baseStyle);
			builder.addText(run.text);
			builder.pop();
		}
	} else {
		builder.pushStyle(baseStyle);
		builder.addText(title);
	}
	const paragraph = builder.build();
	builder.dispose?.();
	const recorder = Skia.PictureRecorder();
	try {
		paragraph.layout(maxWidth);
		const height = Math.max(fontSize, paragraph.getHeight());
		const originX = -maxWidth / 2;
		const originY = barY + (headerHeight - height) / 2;
		const bounds = Skia.XYWHRect(originX, barY, maxWidth, headerHeight);
		const canvas = recorder.beginRecording(bounds);
		canvas.save();
		canvas.clipRect(bounds, ClipOp.Intersect, true);
		paragraph.paint(canvas, originX, originY);
		canvas.restore();
		return recorder.finishRecordingAsPicture();
	} finally {
		paragraph.dispose();
		recorder.dispose();
	}
}

function ImageChromeTitle({
	title,
	color,
	fontSize,
	maxWidth,
	barY,
	headerHeight,
}: {
	title: string;
	color: string;
	fontSize: number;
	maxWidth: number;
	barY: number;
	headerHeight: number;
}) {
	const fallbackVersion = useSyncExternalStore(
		onFallbackFonts,
		fallbackFontsVersion,
		fallbackFontsVersion,
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: fallbackVersion triggers re-record when fallback fonts load.
	const picture = useMemo(
		() =>
			recordChromeTitlePicture(
				title,
				color,
				fontSize,
				maxWidth,
				barY,
				headerHeight,
			),
		[title, color, fontSize, maxWidth, barY, headerHeight, fallbackVersion],
	);
	useLayoutEffect(
		() =>
			Platform.OS === "web" && picture ? holdUntilDrawn(picture) : undefined,
		[picture],
	);
	return picture ? <Picture picture={picture} /> : null;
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
	blendMode,
	children,
}: {
	box: { x: number; y: number; width: number; height: number };
	shadow: LayerShadow;
	scale: number;
	opacity: number;
	blendMode?: NonNormalBlendMode;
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
					<Paint
						opacity={opacity < 1 ? opacity : undefined}
						blendMode={blendMode}
					>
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
