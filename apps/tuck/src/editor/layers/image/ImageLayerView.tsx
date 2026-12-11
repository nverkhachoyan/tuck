import { type ComponentProps, type ReactNode, useMemo } from "react";
import {
	BlurMask,
	Group,
	Mask,
	Morphology,
	Paint,
	Path,
	Rect,
	type SkImage,
	ColorMatrix as SkiaColorMatrix,
	Image as SkiaImage,
} from "react-native-skia";
import { pathFor } from "../../render/strokePaths";
import { adjustmentMatrix, type ColorMatrix } from "./adjustments";
import type { CutStroke, ImageLayer } from "./image";

const MIRRORED = [{ scaleX: -1 }];
const SELECTION_WASH = 0.35;
const SELECTION_EDGE = 0.003;

// With a `selectionColor`, the cut hides nothing: the whole image shows, with what
// the cut keeps washed and outlined in that color.
export function ImageLayerView({
	layer,
	image,
	mask,
	matrix,
	liveMask,
	selectionColor,
}: {
	layer: ImageLayer;
	image: SkImage;
	mask?: SkImage;
	matrix?: { value: ColorMatrix };
	liveMask?: ReactNode;
	selectionColor?: string;
}) {
	const { adjustments, maskStrokes } = layer;
	const saved = useMemo(
		() => adjustments && adjustmentMatrix(adjustments),
		[adjustments],
	);
	const filter = matrix ?? saved;
	const box = imageBox(layer);
	const content = (
		<SkiaImage image={image} {...box} fit="fill" opacity={layer.opacity}>
			{filter && <SkiaColorMatrix matrix={filter} />}
		</SkiaImage>
	);
	const cut = mask || maskStrokes || liveMask;
	const cutMask = cut && (
		<CutMask layer={layer} mask={mask}>
			{liveMask}
		</CutMask>
	);
	return (
		<Group transform={layer.flipped ? MIRRORED : undefined}>
			{selectionColor ? (
				<>
					{content}
					{cutMask && (
						<Selection layer={layer} cutMask={cutMask} color={selectionColor}>
							{content}
						</Selection>
					)}
				</>
			) : cutMask ? (
				// The mask covers the image exactly, so nothing needs clipping to it,
				// which would draw the image twice.
				<Mask mode="luminance" clip={false} mask={cutMask}>
					{content}
				</Mask>
			) : (
				content
			)}
		</Group>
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
	const edge = SELECTION_EDGE * Math.min(layer.width, layer.height);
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
	children,
}: {
	layer: ImageLayer;
	mask?: SkImage;
	children?: ReactNode;
}) {
	const box = imageBox(layer);
	return (
		<Group>
			{mask ? (
				<SkiaImage image={mask} {...box} fit="fill" />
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
		<Group transform={layer.flipped ? MIRRORED : undefined}>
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
