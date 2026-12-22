import { type ReactNode, useLayoutEffect, useMemo } from "react";
import { Platform } from "react-native";
import {
	Group,
	Mask,
	Morphology,
	Paint,
	Path,
	Rect,
	rect,
	rrect,
	type SkImage,
	ColorMatrix as SkiaColorMatrix,
	Image as SkiaImage,
} from "react-native-skia";
import { shortSide } from "../../document/geometry";
import { opsToSkPath } from "../../render/shapePaths";
import { holdUntilDrawn } from "../../render/skiaMemory";
import { layerBlendMode, type NonNormalBlendMode } from "../base";
import { hasLayerShadow } from "../shadow";
import { adjustmentMatrix, type ColorMatrix } from "./adjustments";
import { CHROME_PALETTE } from "./chromePalette";
import { ImageChromeBar } from "./ImageChromeBar";
import { InsetImageBorder, ShadowedImageGroup } from "./ImageFrameGroup";
import {
	CutMask,
	FilledImage,
	imageBox,
	imageFlipTransform,
	Tint,
} from "./ImagePixels";
import {
	canFrameImage,
	type ImageLayer,
	imageBorderWidth,
	imageChromeBarBox,
	imageCornerRadius,
	imageFrameBounds,
	imageShadowScale,
	imageShapeMask,
} from "./image";
import { imageContentOffset, imageCrop, imageVisibleSize } from "./imageCrop";
import { imageShapeMaskOps } from "./shapeMask";

const SELECTION_WASH = 0.35;
const SELECTION_EDGE = 0.003;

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
	const crop = frameable ? imageCrop(layer) : null;
	const shapeMask = frameable ? imageShapeMask(layer) : null;
	const { width: visibleWidth, height: visibleHeight } =
		imageVisibleSize(layer);
	const maskPath = useMemo(
		() =>
			shapeMask
				? opsToSkPath(imageShapeMaskOps(shapeMask, visibleWidth, visibleHeight))
				: null,
		[shapeMask, visibleWidth, visibleHeight],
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
	const frameBox = {
		x: cardBox.x,
		y: cardBox.y + headerHeight,
		width: cardWidth,
		height: cardHeight - headerHeight,
	};
	// The whole image: a crop clips it to `frameBox` rather than shrinking it.
	const contentBox = {
		x: -layer.width / 2,
		y: frameBox.y + (frameBox.height - layer.height) / 2,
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
	const offset = crop ? imageContentOffset(layer) : null;
	const shifted = offset ? (
		<Group transform={[{ translateX: offset.x }, { translateY: offset.y }]}>
			{masked}
		</Group>
	) : (
		masked
	);
	const flippedContent = flipTransform ? (
		<Group
			transform={flipTransform}
			origin={headerHeight > 0 ? { x: 0, y: headerHeight / 2 } : undefined}
		>
			{shifted}
		</Group>
	) : (
		shifted
	);
	// The frame, not the card, so the uncropped rest can't spill over the chrome header.
	const mirrored = crop ? (
		<Group clip={frameBox}>{flippedContent}</Group>
	) : (
		flippedContent
	);
	const barBox = chrome
		? imageChromeBarBox(cardBox, headerHeight, borderWidth)
		: null;
	const bar = chrome && barBox && (
		<ImageChromeBar chrome={chrome} box={barBox} headerHeight={headerHeight} />
	);
	let cardContent = mirrored;
	if (chrome && borderColor) {
		// Over the photo, whose top the inset bar covers as the border covers its
		// other sides.
		cardContent = (
			<>
				{mirrored}
				{barBox && (
					<>
						{/* Runs under the border, or the edges they share would let
						what's behind the layer through. */}
						<Rect
							x={cardBox.x}
							y={cardBox.y}
							width={cardWidth}
							height={headerHeight + borderWidth}
							color={CHROME_PALETTE[chrome.theme].bar}
						/>
						{/* The traffic lights can be wider than a narrow bar. */}
						<Group clip={barBox}>{bar}</Group>
					</>
				)}
			</>
		);
	} else if (chrome) {
		cardContent = (
			<>
				{bar}
				{mirrored}
			</>
		);
	}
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
