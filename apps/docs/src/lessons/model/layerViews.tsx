import {
	gradientEndpoints,
	isLinearGradientBackground,
} from "@src/editor/document/background.ts";
import type { EditorDocument } from "@src/editor/document/document.ts";
import {
	type Box,
	type Transform,
	toDocumentSpace,
	toLayerSpace,
	transformMatrix,
} from "@src/editor/document/geometry.ts";
import { layerBlendMode } from "@src/editor/layers/base.ts";
import type { Stroke } from "@src/editor/layers/drawing/drawing.ts";
import { adjustmentMatrix } from "@src/editor/layers/image/adjustments.ts";
import {
	canFrameImage,
	type ImageFrameChrome,
	type ImageLayer,
	imageBorderWidth,
	imageChromeBarBox,
	imageCornerRadius,
	imageFrameBounds,
	imageShadowScale,
	imageShapeMask,
} from "@src/editor/layers/image/image.ts";
import {
	imageContentOffset,
	imageCrop,
	imageVisibleSize,
} from "@src/editor/layers/image/imageCrop.ts";
import { imageShapeMaskOps } from "@src/editor/layers/image/shapeMask.ts";
import type { Layer } from "@src/editor/layers/layer.ts";
import {
	type LoupeLayer,
	loupeConnectorEndpoints,
	loupeCornerRadius,
	loupeReticleRadius,
	loupeSceneLayers,
	loupeShadowScale,
	loupeShowsConnector,
	loupeSource,
} from "@src/editor/layers/loupe/loupe.ts";
import {
	hasLayerShadow,
	shadowOpacity,
	shadowReach,
} from "@src/editor/layers/shadow.ts";
import { lineFrame } from "@src/editor/layers/shape/elbowRoute.ts";
import {
	arrowHead,
	lineShaftOps,
	lineTipPaths,
} from "@src/editor/layers/shape/lineGeometry.ts";
import {
	roughClipMargin,
	roughShapeFillOps,
	roughShapeStrokeOps,
	roughStrokeWidth,
} from "@src/editor/layers/shape/roughPath.ts";
import {
	badgeTextColor,
	calloutTail,
	clampedCornerRadius,
	isLegacyStraightLine,
	isLine,
	isPolygonShape,
	type ShapeFillMode,
	type ShapeLayer,
	type ShapeStrokeStyle,
	shapeBadgeText,
	shapeFillColor,
	shapeFillMode,
	shapeHasLabel,
	shapeLabelAlign,
	shapeLabelColor,
	shapeLabelFont,
	shapeLabelFontSize,
	shapeRoughSeed,
	shapeShadowScale,
	shapeStrokeStyle,
	supportsCornerRadius,
	TINT_FILL_OPACITY,
} from "@src/editor/layers/shape/shape.ts";
import {
	calloutPathOps,
	calloutVisualBounds,
	lineLabelPillPadding,
	outlineThickness,
	type PathOp,
	roundedPolygonOps,
	shapeBox,
	shapeLabelBox,
	shapeLabelTurn,
	shapeVertices,
	shapeVisualBox,
	strokeDashIntervals,
} from "@src/editor/layers/shape/shapeGeometry.ts";
import {
	type SpotlightLayer,
	spotlightBorderWidth,
	spotlightCornerRadius,
} from "@src/editor/layers/spotlight/spotlight.ts";
import { drawingBox } from "@src/editor/layers/strokes.ts";
import {
	formatDisplayText,
	TEXT_BOX_PADDING,
	type TextFont,
	type TextFontWeight,
	type TextLayer,
	textBackgroundOpacity,
	textBackgroundRadius,
	textBackgroundStyle,
	textCaseOf,
	textFontFamily,
	textLetterSpacing,
	textLineHeight,
	textOutlineWidth,
	textWidthMode,
} from "@src/editor/layers/text/text.ts";
import { type ReactNode, useId } from "react";
import { antonLoaded } from "../../ui/fonts.ts";
import { Photo } from "../../ui/Photo.tsx";

function svgMatrix(transform: Transform): string {
	const { a, b, c, d, tx, ty } = transformMatrix(transform);
	return `matrix(${a} ${b} ${c} ${d} ${tx} ${ty})`;
}

const SVG_FONT_FALLBACKS: Record<TextFont, string> = {
	classic: "sans-serif",
	modern: "system-ui, sans-serif",
	serif: "Georgia, serif",
	marker: "cursive, sans-serif",
	typewriter: "ui-monospace, monospace",
	sans: "system-ui, sans-serif",
	rounded: "system-ui, sans-serif",
	mono: "ui-monospace, monospace",
};

function svgFontFamily(font: TextFont, weight?: TextFontWeight): string {
	return `${textFontFamily(font, weight)}, ${SVG_FONT_FALLBACKS[font]}`;
}

// The app lays text out with Skia (`textLayerLayout.ts`), which needs CanvasKit.
// This measures with a 2D canvas instead: close, but not to the pixel.
const LINE_HEIGHT = 1.2;
let layouts = new WeakMap<TextLayer, TextLayout>();
antonLoaded.then(() => {
	layouts = new WeakMap();
});

type TextLayoutLine = { text: string; width: number };
type TextLayout = {
	lines: TextLayoutLine[];
	width: number;
	height: number;
	lineHeight: number;
};

let measuring: CanvasRenderingContext2D | null = null;

function layoutText(layer: TextLayer): TextLayout {
	const cached = layouts.get(layer);
	if (cached) return cached;
	const displayText = formatDisplayText(layer.text, textCaseOf(layer));
	const lineHeight = layer.fontSize * (textLineHeight(layer) ?? LINE_HEIGHT);
	const trackingPx = textLetterSpacing(layer) * layer.fontSize;
	measuring ??= document.createElement("canvas").getContext("2d");
	const context = measuring;
	if (!context) {
		return {
			lines: [{ text: displayText, width: 0 }],
			width: textWidthMode(layer) === "fixed" ? layer.maxWidth : 0,
			height: lineHeight,
			lineHeight,
		};
	}
	context.font = `${layer.fontSize}px ${svgFontFamily(layer.font, layer.fontWeight)}`;
	const measure = (text: string) => {
		if (text.length === 0) return 0;
		const glyphCount = Array.from(text).length;
		const tracking = glyphCount > 1 ? (glyphCount - 1) * trackingPx : 0;
		return Math.max(0, context.measureText(text).width + tracking);
	};

	const rawLines: string[] = [];
	for (const paragraph of displayText.split("\n")) {
		let line = "";
		for (const word of paragraph.split(" ")) {
			const next = line ? `${line} ${word}` : word;
			if (line && measure(next) > layer.maxWidth) {
				rawLines.push(line);
				line = word;
			} else {
				line = next;
			}
		}
		rawLines.push(line);
	}
	const lines = rawLines.map((text) => ({ text, width: measure(text) }));
	const longest = Math.max(0, ...lines.map((line) => line.width));
	const width =
		textWidthMode(layer) === "fixed"
			? layer.maxWidth
			: Math.min(Math.ceil(longest), layer.maxWidth);
	const layout = {
		lines,
		width,
		height: lines.length * lineHeight,
		lineHeight,
	};
	layouts.set(layer, layout);
	return layout;
}

// Matches the editor's `layerBounds` in each layer's own space, centered on
// its origin.
export function layerBox(layer: Layer): Box {
	switch (layer.type) {
		case "text": {
			const { width, height } = layoutText(layer);
			return { halfWidth: width / 2, halfHeight: height / 2 };
		}
		case "image": {
			const { width, height } = imageFrameBounds(layer);
			return { halfWidth: width / 2, halfHeight: height / 2 };
		}
		case "drawing":
			return drawingBox(layer);
		case "redaction":
			return layer.shape === "strokes"
				? drawingBox(layer)
				: { halfWidth: layer.width / 2, halfHeight: layer.height / 2 };
		case "shape":
			return shapeBox(layer);
		case "spotlight":
		case "loupe":
			return { halfWidth: layer.width / 2, halfHeight: layer.height / 2 };
	}
}

export function boxSource(layer: Layer): string {
	switch (layer.type) {
		case "text":
			return "laying out its text at its font size, wrapped at maxWidth (approximated here)";
		case "image":
			return "its width and height, in pixels";
		case "drawing":
			return "drawingBox(layer), around what its pens drew";
		case "redaction":
			return layer.shape === "strokes"
				? "drawingBox(layer), around its strokes"
				: "its width and height";
		case "shape":
			return isLine(layer)
				? "shapeBox(layer): its length, and how far the line reaches"
				: "shapeBox(layer): its width and height";
		case "spotlight":
			return "its focus cutout width and height";
		case "loupe":
			return "its magnifier lens width and height";
	}
}

export function strokePath(points: number[]): string {
	if (points.length < 2) return "";
	const [x, y, ...rest] = points;
	let path = `M${x},${y}`;
	for (let i = 0; i < rest.length; i += 2)
		path += ` L${rest[i]},${rest[i + 1]}`;
	// A dot is a line from its point to itself.
	return rest.length === 0 ? `${path} L${x},${y}` : path;
}

function StrokeView({ stroke }: { stroke: Stroke }) {
	if (stroke.type !== "pen") return null;
	return (
		<path
			d={strokePath(stroke.points)}
			fill="none"
			stroke={stroke.color}
			strokeWidth={stroke.width}
			strokeLinecap="round"
			strokeLinejoin="round"
		/>
	);
}

// An eraser clears earlier strokes but not later ones, so each eraser masks
// everything drawn before it.
export function StrokesView({ strokes }: { strokes: Stroke[] }) {
	const prefix = useId();
	let content: ReactNode = null;
	strokes.forEach((stroke, index) => {
		const key = `${prefix}-${index}`;
		if (stroke.type === "pen") {
			content = (
				<>
					{content}
					<StrokeView key={key} stroke={stroke} />
				</>
			);
			return;
		}
		content = (
			<g key={key} mask={`url(#${key})`}>
				<mask
					id={key}
					maskUnits="userSpaceOnUse"
					x={-1e5}
					y={-1e5}
					width={2e5}
					height={2e5}
				>
					<rect x={-1e5} y={-1e5} width={2e5} height={2e5} fill="#fff" />
					<path
						d={strokePath(stroke.points)}
						fill="none"
						stroke="#000"
						strokeWidth={stroke.width}
						strokeLinecap="round"
						strokeLinejoin="round"
					/>
				</mask>
				{content}
			</g>
		);
	});
	return <g>{content}</g>;
}

function TextView({ layer }: { layer: TextLayer }) {
	const filterId = useId();
	const { lines, width, height, lineHeight } = layoutText(layer);
	const x =
		layer.align === "left"
			? -width / 2
			: layer.align === "right"
				? width / 2
				: 0;
	const anchor =
		layer.align === "left"
			? "start"
			: layer.align === "right"
				? "end"
				: "middle";
	const family = svgFontFamily(layer.font, layer.fontWeight);
	const trackingPx = textLetterSpacing(layer) * layer.fontSize;
	const outlineStrokeWidth = layer.fontSize * textOutlineWidth(layer);
	const shadow = layer.shadow ?? null;
	const reach = shadowReach(shadow, layer.fontSize);
	const filterPad = layer.fontSize * 2;

	let backgroundNode: ReactNode = null;
	if (layer.backgroundColor !== null) {
		const padX = TEXT_BOX_PADDING.x * layer.fontSize;
		const padY = TEXT_BOX_PADDING.y * layer.fontSize;
		const radius = textBackgroundRadius(layer) * layer.fontSize;
		const bgOpacity = textBackgroundOpacity(layer);
		if (textBackgroundStyle(layer) === "block") {
			backgroundNode = (
				<rect
					x={-width / 2 - padX}
					y={-height / 2 - padY}
					width={width + padX * 2}
					height={height + padY * 2}
					rx={radius > 0 ? radius : undefined}
					fill={layer.backgroundColor}
					fillOpacity={bgOpacity < 1 ? bgOpacity : undefined}
				/>
			);
		} else {
			backgroundNode = (
				<g opacity={bgOpacity < 1 ? bgOpacity : undefined}>
					{lines.map((line, index) => {
						if (line.width < 1) return null;
						const lineX =
							layer.align === "left"
								? -width / 2
								: layer.align === "right"
									? width / 2 - line.width
									: -line.width / 2;
						const centerY = -height / 2 + (index + 0.5) * lineHeight;
						return (
							<rect
								key={index}
								x={lineX - padX}
								y={centerY - layer.fontSize / 2 - padY}
								width={line.width + padX * 2}
								height={layer.fontSize + padY * 2}
								rx={radius > 0 ? radius : undefined}
								fill={layer.backgroundColor ?? undefined}
							/>
						);
					})}
				</g>
			);
		}
	}

	const text = (outline: boolean) => (
		<text
			x={x}
			textAnchor={anchor}
			fontFamily={family}
			fontSize={layer.fontSize}
			letterSpacing={trackingPx !== 0 ? trackingPx : undefined}
			fill={outline ? "none" : layer.color}
			stroke={outline ? (layer.outlineColor ?? undefined) : undefined}
			strokeWidth={outline ? outlineStrokeWidth : undefined}
			strokeLinejoin="round"
		>
			{lines.map((line, index) => (
				<tspan
					key={index}
					x={x}
					y={-height / 2 + (index + 0.5) * lineHeight}
					dominantBaseline="central"
				>
					{line.text}
				</tspan>
			))}
		</text>
	);
	return (
		<g opacity={layer.opacity}>
			{shadow && (
				<defs>
					<filter
						id={filterId}
						filterUnits="userSpaceOnUse"
						x={-width / 2 - filterPad - reach.left}
						y={-height / 2 - filterPad - reach.top}
						width={width + filterPad * 2 + reach.left + reach.right}
						height={height + filterPad * 2 + reach.top + reach.bottom}
						colorInterpolationFilters="sRGB"
					>
						<feDropShadow
							dx={shadow.offsetX * layer.fontSize}
							dy={shadow.offsetY * layer.fontSize}
							stdDeviation={shadow.blur * layer.fontSize}
							floodColor={shadow.color}
							floodOpacity={shadowOpacity(shadow)}
						/>
					</filter>
				</defs>
			)}
			<g filter={shadow ? `url(#${filterId})` : undefined}>
				{backgroundNode}
				{layer.outlineColor !== null && text(true)}
				{text(false)}
			</g>
		</g>
	);
}

function pathOpsToSvgD(ops: readonly PathOp[]): string {
	let d = "";
	for (const op of ops) {
		if (op.op === "move") {
			d += `${d ? " " : ""}M${op.x},${op.y}`;
		} else if (op.op === "line") {
			d += ` L${op.x},${op.y}`;
		} else if (op.op === "cubic") {
			d += ` C${op.cp1x},${op.cp1y} ${op.cp2x},${op.cp2y} ${op.x},${op.y}`;
		} else {
			d += " Z";
		}
	}
	return d;
}

function ShapeLabelSvg({ layer }: { layer: ShapeLayer }) {
	if (!shapeHasLabel(layer)) return null;
	const text = layer.label ?? "";
	const box = shapeLabelBox(layer);
	const fontSize = shapeLabelFontSize(layer);
	const color = shapeLabelColor(layer);
	const align = shapeLabelAlign(layer);
	const family = svgFontFamily(shapeLabelFont(layer));
	const lineHeight = fontSize * LINE_HEIGHT;
	const lines = text.split("\n");
	const totalH = lines.length * lineHeight;
	const line = isLine(layer);
	const cx = box.x + box.width / 2;
	const cy = box.y + box.height / 2;
	const anchor =
		align === "left" ? "start" : align === "right" ? "end" : "middle";
	const textX = line
		? cx
		: align === "left"
			? box.x
			: align === "right"
				? box.x + box.width
				: cx;
	const startY = cy - totalH / 2 + lineHeight / 2;

	let pill: ReactNode = null;
	if (line) {
		const longestChars = Math.max(1, ...lines.map((each) => each.length));
		const estW = Math.min(
			box.width,
			Math.max(fontSize, longestChars * fontSize * 0.6),
		);
		const pad = lineLabelPillPadding(fontSize);
		const pillW = estW + pad.x * 2;
		const pillH = totalH + pad.y * 2;
		const radius = Math.min(pillH / 2, pad.radius);
		pill = (
			<rect
				x={cx - pillW / 2}
				y={cy - pillH / 2}
				width={pillW}
				height={pillH}
				rx={radius}
				fill={layer.color}
			/>
		);
	}

	const turn = shapeLabelTurn(layer.shape, layer, lineFrame(layer));

	return (
		<g transform={`rotate(${(turn * 180) / Math.PI} ${cx} ${cy})`}>
			{pill}
			<text
				x={textX}
				y={startY}
				textAnchor={anchor}
				dominantBaseline="central"
				fill={color}
				fontFamily={family}
				fontSize={fontSize}
			>
				{lines.map((content, index) => (
					<tspan
						key={`${index}-${content}`}
						x={textX}
						dy={index === 0 ? 0 : lineHeight}
					>
						{content || " "}
					</tspan>
				))}
			</text>
		</g>
	);
}

function renderPathShape({
	fillD,
	midD,
	fillMode,
	fillColor,
	fillOpacity,
	color,
	thickness,
	strokeStyle,
	a,
	b,
	labelOverlay,
}: {
	fillD: string;
	midD: string;
	fillMode: ShapeFillMode;
	fillColor: string | null;
	fillOpacity: number;
	color: string;
	thickness: number;
	strokeStyle: ShapeStrokeStyle;
	a: number;
	b: number;
	labelOverlay: ReactNode;
}) {
	if (fillMode === "filled" && fillColor === color) {
		if (!labelOverlay) return <path d={fillD} fill={color} />;
		return (
			<g>
				<path d={fillD} fill={color} />
				{labelOverlay}
			</g>
		);
	}
	const dash = strokeDashIntervals(strokeStyle, thickness);
	const dashArray = dash ? `${dash[0]} ${dash[1]}` : undefined;
	const strokeNode = (
		<path
			d={midD}
			fill="none"
			stroke={color}
			strokeWidth={thickness}
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeDasharray={dashArray}
		/>
	);
	if ((fillColor === null || a <= 0 || b <= 0) && !labelOverlay) {
		return strokeNode;
	}
	return (
		<g>
			{fillColor !== null && a > 0 && b > 0 && (
				<path d={midD} fill={fillColor} fillOpacity={fillOpacity} />
			)}
			{strokeNode}
			{labelOverlay}
		</g>
	);
}

type BoxPrimitiveProps = {
	fill: string;
	fillOpacity?: number;
	stroke?: string;
	strokeWidth?: number;
	strokeLinecap?: "round" | undefined;
	strokeLinejoin?: "round" | undefined;
	strokeDasharray?: string | undefined;
};

function boxPrimitive(
	shape: "rectangle" | "badge" | "ellipse",
	halfWidth: number,
	halfHeight: number,
	radius: number,
	props: BoxPrimitiveProps,
) {
	if (shape === "rectangle" || shape === "badge") {
		return (
			<rect
				x={-halfWidth}
				y={-halfHeight}
				width={halfWidth * 2}
				height={halfHeight * 2}
				rx={radius > 0 ? radius : undefined}
				{...props}
			/>
		);
	}
	return <ellipse rx={halfWidth} ry={halfHeight} {...props} />;
}

function ShapeBody({ layer }: { layer: ShapeLayer }) {
	const { color, strokeWidth } = layer;
	const box = shapeBox(layer);
	const strokeStyle = shapeStrokeStyle(layer);
	const roughSeed = shapeRoughSeed(layer);
	const shapeLabelNode = shapeHasLabel(layer) ? (
		<ShapeLabelSvg layer={layer} />
	) : null;

	if (isLine(layer)) {
		const half = layer.length / 2;
		const reach = strokeWidth / 2;
		if (strokeStyle === "rough") {
			const d = pathOpsToSvgD(
				roughShapeStrokeOps(
					layer.shape,
					half,
					box.halfHeight,
					strokeWidth,
					0,
					roughSeed,
					layer,
					lineFrame(layer),
				),
			);
			const roughStroke = (
				<path
					d={d}
					fill="none"
					stroke={color}
					strokeWidth={roughStrokeWidth(strokeWidth)}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			);
			if (!shapeLabelNode) return roughStroke;
			return (
				<g>
					{roughStroke}
					{shapeLabelNode}
				</g>
			);
		}
		if (strokeStyle === "solid" && isLegacyStraightLine(layer.shape, layer)) {
			let end = half;
			let head = null;
			if (layer.shape === "arrow") {
				const { length, halfWidth } = arrowHead(strokeWidth, layer.length);
				const base = half - length;
				head = (
					<polygon
						points={`${half},0 ${base},${halfWidth} ${base},${-halfWidth}`}
						fill={color}
					/>
				);
				end = base + length / 2;
			}
			return (
				<g>
					<rect
						x={-half}
						y={-reach}
						width={Math.max(end + half, strokeWidth)}
						height={reach * 2}
						rx={reach}
						fill={color}
					/>
					{head}
					{shapeLabelNode}
				</g>
			);
		}
		const dash = strokeDashIntervals(strokeStyle, strokeWidth);
		const dashArray = dash ? `${dash[0]} ${dash[1]}` : undefined;
		const shaftD = pathOpsToSvgD(
			lineShaftOps(
				layer.shape,
				half,
				strokeWidth,
				strokeStyle,
				layer,
				lineFrame(layer),
			),
		);
		const tips = lineTipPaths(
			layer.shape,
			half,
			strokeWidth,
			layer,
			lineFrame(layer),
		);
		const filledTipsD = pathOpsToSvgD(tips.filled);
		const strokedTipsD = pathOpsToSvgD(tips.stroked);
		return (
			<g>
				{shaftD !== "" && (
					<path
						d={shaftD}
						fill="none"
						stroke={color}
						strokeWidth={strokeWidth}
						strokeLinecap="round"
						strokeLinejoin="round"
						strokeDasharray={dashArray}
					/>
				)}
				{filledTipsD !== "" && <path d={filledTipsD} fill={color} />}
				{strokedTipsD !== "" && (
					<path
						d={strokedTipsD}
						fill="none"
						stroke={color}
						strokeWidth={strokeWidth}
						strokeLinecap="round"
						strokeLinejoin="round"
					/>
				)}
				{shapeLabelNode}
			</g>
		);
	}
	// A ring whose outer edge is the box's, with optional interior fill and corner radius.
	const fillMode = shapeFillMode(layer);
	const fillColor = shapeFillColor(layer);
	const cornerRadius = supportsCornerRadius(layer.shape)
		? clampedCornerRadius(
				box.halfWidth,
				box.halfHeight,
				layer.cornerRadius ?? 0,
			)
		: 0;
	const thickness = outlineThickness(box, strokeWidth);
	const a = box.halfWidth - thickness / 2;
	const b = box.halfHeight - thickness / 2;
	const midRadius = Math.max(0, cornerRadius - thickness / 2);
	const fillOpacity = fillMode === "tinted" ? TINT_FILL_OPACITY : 1;

	const badgeLabelNode =
		layer.shape === "badge" ? (
			<text
				x={0}
				y={0}
				textAnchor="middle"
				dominantBaseline="central"
				fill={badgeTextColor(fillMode, color, fillColor)}
				fontFamily="Archivo Narrow, system-ui, sans-serif"
				fontWeight={600}
				fontSize={Math.max(
					8,
					Math.round(
						Math.min(box.halfWidth, box.halfHeight) *
							(shapeBadgeText(layer).length > 2 ? 0.85 : 1.15),
					),
				)}
			>
				{shapeBadgeText(layer)}
			</text>
		) : null;

	const labelOverlay = badgeLabelNode ?? shapeLabelNode;

	if (strokeStyle === "rough") {
		const inset = Math.min(strokeWidth, box.halfWidth, box.halfHeight);
		const strokeCoversAll = box.halfWidth <= inset || box.halfHeight <= inset;
		const fillD =
			fillColor !== null && !strokeCoversAll
				? pathOpsToSvgD(
						roughShapeFillOps(
							layer.shape,
							box.halfWidth,
							box.halfHeight,
							cornerRadius,
							inset / 2,
							strokeWidth,
							roughSeed,
							layer,
						),
					)
				: null;
		const strokeD = pathOpsToSvgD(
			roughShapeStrokeOps(
				layer.shape,
				box.halfWidth,
				box.halfHeight,
				strokeWidth,
				cornerRadius,
				roughSeed,
				layer,
				lineFrame(layer),
			),
		);
		return (
			<g>
				{fillD && fillColor && (
					<path d={fillD} fill={fillColor} fillOpacity={fillOpacity} />
				)}
				<path
					d={strokeD}
					fill="none"
					stroke={color}
					strokeWidth={roughStrokeWidth(thickness)}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				{labelOverlay}
			</g>
		);
	}

	if (layer.shape === "callout") {
		const tail = calloutTail(box.halfWidth, box.halfHeight, layer);
		const fillD = pathOpsToSvgD(
			calloutPathOps(box.halfWidth, box.halfHeight, cornerRadius, tail),
		);
		const ca = Math.max(0.25, a);
		const cb = Math.max(0.25, b);
		const midD = pathOpsToSvgD(calloutPathOps(ca, cb, midRadius, tail));
		return renderPathShape({
			fillD,
			midD,
			fillMode,
			fillColor,
			fillOpacity,
			color,
			thickness,
			strokeStyle,
			a,
			b,
			labelOverlay,
		});
	}

	if (isPolygonShape(layer.shape)) {
		const fillD = pathOpsToSvgD(
			roundedPolygonOps(
				shapeVertices(layer.shape, box.halfWidth, box.halfHeight, layer),
				cornerRadius,
			),
		);
		const pa = Math.max(0.25, a);
		const pb = Math.max(0.25, b);
		const midD = pathOpsToSvgD(
			roundedPolygonOps(shapeVertices(layer.shape, pa, pb, layer), midRadius),
		);
		return renderPathShape({
			fillD,
			midD,
			fillMode,
			fillColor,
			fillOpacity,
			color,
			thickness,
			strokeStyle,
			a,
			b,
			labelOverlay,
		});
	}

	const effectiveRadius =
		layer.shape === "badge"
			? Math.min(box.halfWidth, box.halfHeight)
			: cornerRadius;
	const effectiveMidRadius =
		layer.shape === "badge" ? Math.min(a, b) : midRadius;

	if (fillMode === "filled" && fillColor === color) {
		const body = boxPrimitive(
			layer.shape,
			box.halfWidth,
			box.halfHeight,
			effectiveRadius,
			{ fill: color },
		);
		if (!labelOverlay) return body;
		return (
			<g>
				{body}
				{labelOverlay}
			</g>
		);
	}

	const dash = strokeDashIntervals(strokeStyle, thickness);
	const dashArray = dash ? `${dash[0]} ${dash[1]}` : undefined;
	const fillNode =
		fillColor !== null && a > 0 && b > 0
			? boxPrimitive(layer.shape, a, b, effectiveMidRadius, {
					fill: fillColor,
					fillOpacity,
				})
			: null;

	const strokeNode = boxPrimitive(layer.shape, a, b, effectiveMidRadius, {
		fill: "none",
		stroke: color,
		strokeWidth: thickness,
		strokeLinecap: dashArray ? "round" : undefined,
		strokeLinejoin: dashArray ? "round" : undefined,
		strokeDasharray: dashArray,
	});

	if (!fillNode && !labelOverlay) return strokeNode;
	return (
		<g>
			{fillNode}
			{strokeNode}
			{labelOverlay}
		</g>
	);
}

function ShapeView({ layer }: { layer: ShapeLayer }) {
	const filterId = useId();
	const shadow = hasLayerShadow(layer.shadow) ? layer.shadow : null;
	if (!shadow) {
		return layer.opacity !== undefined ? (
			<g opacity={layer.opacity}>
				<ShapeBody layer={layer} />
			</g>
		) : (
			<ShapeBody layer={layer} />
		);
	}
	const scale = shapeShadowScale(layer);
	const reach = shadowReach(shadow, scale);
	const box = shapeBox(layer);
	// A line's label pill can reach well past the line itself.
	const region = isLine(layer) ? shapeVisualBox(layer) : box;
	const baseClip =
		!isLine(layer) && layer.shape === "callout"
			? calloutVisualBounds(
					box.halfWidth,
					box.halfHeight,
					layer.strokeWidth,
					calloutTail(box.halfWidth, box.halfHeight, layer),
				)
			: {
					minX: -region.halfWidth,
					minY: -region.halfHeight,
					maxX: region.halfWidth,
					maxY: region.halfHeight,
				};
	const strokePad =
		shapeStrokeStyle(layer) === "rough"
			? roughClipMargin(
					layer.shape,
					box.halfWidth,
					box.halfHeight,
					layer.strokeWidth,
				)
			: 4;
	const pad = shapeHasLabel(layer)
		? Math.max(strokePad, shapeLabelFontSize(layer) * 2)
		: strokePad;
	return (
		<g opacity={layer.opacity}>
			<defs>
				<filter
					id={filterId}
					filterUnits="userSpaceOnUse"
					x={baseClip.minX - pad - reach.left}
					y={baseClip.minY - pad - reach.top}
					width={
						baseClip.maxX - baseClip.minX + pad * 2 + reach.left + reach.right
					}
					height={
						baseClip.maxY - baseClip.minY + pad * 2 + reach.top + reach.bottom
					}
					colorInterpolationFilters="sRGB"
				>
					<feDropShadow
						dx={shadow.offsetX * scale}
						dy={shadow.offsetY * scale}
						stdDeviation={shadow.blur * scale}
						floodColor={shadow.color}
						floodOpacity={shadowOpacity(shadow)}
					/>
				</filter>
			</defs>
			<g filter={`url(#${filterId})`}>
				<ShapeBody layer={layer} />
			</g>
		</g>
	);
}

function Sticker({ width, height }: { width: number; height: number }) {
	const r = Math.min(width, height) / 2;
	const points = Array.from({ length: 10 }, (_, i) => {
		const angle = -Math.PI / 2 + (i * Math.PI) / 5;
		const reach = i % 2 === 0 ? r * 0.95 : r * 0.42;
		return `${reach * Math.cos(angle)},${reach * Math.sin(angle)}`;
	}).join(" ");
	return (
		<polygon
			points={points}
			fill="#FF7A45"
			stroke="#FFFFFF"
			strokeWidth={r * 0.08}
			strokeLinejoin="round"
		/>
	);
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

function ImageChromeBar({
	chrome,
	box,
	headerHeight,
}: {
	chrome: ImageFrameChrome;
	box: { x: number; y: number; width: number; height: number };
	headerHeight: number;
}) {
	const textClipId = useId();
	const palette = CHROME_PALETTE[chrome.theme];
	const { x: barX, y: barY, width } = box;
	const centerY = barY + headerHeight / 2;
	const hairline = Math.max(1, headerHeight * 0.035);
	const lightR = Math.max(2.5, Math.min(headerHeight * 0.12, 6));
	const lightGap = lightR * 2.7;
	const lightsStart = barX + Math.max(headerHeight * 0.45, lightR * 3);
	const lightsEnd = lightsStart + lightGap * 2 + lightR;
	const textMargin = Math.max(lightR * 2, 8);
	const centeredHalfWidth = Math.max(
		0,
		Math.min(width / 2 - textMargin, -lightsEnd - textMargin),
	);
	const pillHeight = Math.max(4, headerHeight * 0.5);
	const pillWidth =
		chrome.style === "browser"
			? Math.min(width * 0.46, centeredHalfWidth * 2)
			: 0;
	const textMaxWidth =
		chrome.style === "browser"
			? Math.max(0, pillWidth - pillHeight * 0.6)
			: centeredHalfWidth * 2;
	const title = chrome.title;
	const fontSize = Math.max(8, Math.round(headerHeight * 0.4 * 10) / 10);
	const estimatedWidth = title ? title.length * fontSize * 0.58 : 0;
	const fittedWidth =
		title && estimatedWidth > textMaxWidth && textMaxWidth > 0
			? textMaxWidth
			: undefined;

	return (
		<g>
			<rect
				x={barX}
				y={barY}
				width={width}
				height={headerHeight}
				fill={palette.bar}
			/>
			{["#FF5F57", "#FEBC2E", "#28C840"].map((fill, index) => (
				<circle
					key={fill}
					cx={lightsStart + index * lightGap}
					cy={centerY}
					r={lightR}
					fill={fill}
				/>
			))}
			{chrome.style === "browser" && pillWidth > 0 && (
				<rect
					x={-pillWidth / 2}
					y={centerY - pillHeight / 2}
					width={pillWidth}
					height={pillHeight}
					rx={pillHeight / 2}
					ry={pillHeight / 2}
					fill={palette.pill}
					stroke={palette.pillBorder}
					strokeWidth={Math.max(1, headerHeight * 0.03)}
				/>
			)}
			{title && textMaxWidth > 0 && (
				<>
					<defs>
						<clipPath id={textClipId}>
							<rect
								x={-textMaxWidth / 2}
								y={barY}
								width={textMaxWidth}
								height={headerHeight}
							/>
						</clipPath>
					</defs>
					<text
						x={0}
						y={centerY}
						textAnchor="middle"
						dominantBaseline="central"
						fill={palette.text}
						fontFamily="system-ui, sans-serif"
						fontSize={fontSize}
						fontWeight={500}
						textLength={fittedWidth}
						lengthAdjust={fittedWidth ? "spacingAndGlyphs" : undefined}
						clipPath={`url(#${textClipId})`}
					>
						{title}
					</text>
				</>
			)}
			<rect
				x={barX}
				y={barY + headerHeight - hairline}
				width={width}
				height={hairline}
				fill={palette.divider}
			/>
		</g>
	);
}

// SVG's `feColorMatrix` matches Skia's row layout (R, G, B, A with 0–1
// offsets in the last column).
function ImageView({ layer }: { layer: ImageLayer }) {
	const id = useId();
	const adjustId = `${id}-adjust`;
	const clipId = `${id}-clip`;
	const cropClipId = `${id}-crop`;
	const barClipId = `${id}-bar`;
	const shadowId = `${id}-shadow`;
	const { adjustments } = layer;
	const { width, height } = imageVisibleSize(layer);
	const { height: cardHeight, headerHeight } = imageFrameBounds(layer);
	const crop = imageCrop(layer);
	const offset = imageContentOffset(layer);
	const frameable = canFrameImage(layer);
	const chrome = frameable && headerHeight > 0 ? layer.chrome : undefined;
	const radius = frameable ? imageCornerRadius(layer) : 0;
	const shapeMask = frameable ? imageShapeMask(layer) : null;
	const maskD = shapeMask
		? pathOpsToSvgD(imageShapeMaskOps(shapeMask, width, height))
		: null;
	const borderWidth = frameable ? imageBorderWidth(layer) : 0;
	const borderColor = borderWidth > 0 ? (layer.borderColor ?? null) : null;
	const shadow = hasLayerShadow(layer.shadow) ? layer.shadow : null;
	const shadowScale = shadow ? imageShadowScale(layer) : 0;
	const reach = shadow ? shadowReach(shadow, shadowScale) : null;

	const photo = layer.sticker ? (
		<Sticker width={layer.width} height={layer.height} />
	) : (
		<Photo
			width={layer.width}
			height={layer.height}
			palette={layer.id === "photo" ? "day" : "dusk"}
		/>
	);

	const raw = (
		<g
			transform={
				headerHeight > 0 ? `translate(0 ${headerHeight / 2})` : undefined
			}
		>
			<g
				transform={layer.flipped ? "scale(-1 1)" : undefined}
				filter={adjustments ? `url(#${adjustId})` : undefined}
			>
				{crop ? (
					<g transform={`translate(${offset.x} ${offset.y})`}>{photo}</g>
				) : (
					photo
				)}
			</g>
		</g>
	);

	const clippedRaw = crop ? <g clipPath={`url(#${cropClipId})`}>{raw}</g> : raw;

	const borderInset = borderWidth / 2;
	const border = borderColor && (
		<rect
			x={-width / 2 + borderInset}
			y={-cardHeight / 2 + borderInset}
			width={width - borderWidth}
			height={cardHeight - borderWidth}
			rx={Math.max(0, radius - borderInset)}
			ry={Math.max(0, radius - borderInset)}
			fill="none"
			stroke={borderColor}
			strokeWidth={borderWidth}
		/>
	);

	const barScale = chrome?.scale ?? 1;
	const barBox = chrome
		? imageChromeBarBox(
				{ x: -width / 2, y: -cardHeight / 2, width, height: cardHeight },
				headerHeight,
				borderWidth,
			)
		: null;
	const bar = chrome && barBox && (
		<g transform={barScale === 1 ? undefined : `scale(${barScale})`}>
			<ImageChromeBar
				chrome={chrome}
				box={{
					x: barBox.x / barScale,
					y: barBox.y / barScale,
					width: barBox.width / barScale,
					height: barBox.height / barScale,
				}}
				headerHeight={headerHeight / barScale}
			/>
		</g>
	);
	const card =
		chrome && borderColor ? (
			<>
				{clippedRaw}
				{barBox && (
					<>
						<rect
							x={-width / 2}
							y={-cardHeight / 2}
							width={width}
							height={headerHeight + borderWidth}
							fill={CHROME_PALETTE[chrome.theme].bar}
						/>
						<clipPath id={barClipId}>
							<rect {...barBox} />
						</clipPath>
						<g clipPath={`url(#${barClipId})`}>{bar}</g>
					</>
				)}
			</>
		) : (
			<>
				{bar}
				{clippedRaw}
			</>
		);

	const framed =
		maskD !== null ? (
			<g clipPath={`url(#${clipId})`}>
				{clippedRaw}
				{borderColor && (
					<path
						d={maskD}
						fill="none"
						stroke={borderColor}
						strokeWidth={borderWidth * 2}
						strokeLinejoin="round"
					/>
				)}
			</g>
		) : radius > 0 ? (
			<g clipPath={`url(#${clipId})`}>
				{card}
				{border}
			</g>
		) : (
			<>
				{card}
				{border}
			</>
		);

	return (
		<g opacity={layer.opacity}>
			{(adjustments || radius > 0 || maskD !== null || crop || shadow) && (
				<defs>
					{adjustments && (
						<filter id={adjustId} colorInterpolationFilters="sRGB">
							<feColorMatrix
								type="matrix"
								values={adjustmentMatrix(adjustments).join(" ")}
							/>
						</filter>
					)}
					{maskD !== null ? (
						<clipPath id={clipId}>
							<path d={maskD} />
						</clipPath>
					) : radius > 0 ? (
						<clipPath id={clipId}>
							<rect
								x={-width / 2}
								y={-cardHeight / 2}
								width={width}
								height={cardHeight}
								rx={radius}
								ry={radius}
							/>
						</clipPath>
					) : null}
					{crop && (
						<clipPath id={cropClipId}>
							<rect
								x={-width / 2}
								y={-cardHeight / 2 + headerHeight}
								width={width}
								height={height}
							/>
						</clipPath>
					)}
					{shadow && reach && (
						<filter
							id={shadowId}
							filterUnits="userSpaceOnUse"
							x={-width / 2 - reach.left - 2}
							y={-cardHeight / 2 - reach.top - 2}
							width={width + reach.left + reach.right + 4}
							height={cardHeight + reach.top + reach.bottom + 4}
						>
							<feDropShadow
								dx={shadow.offsetX * shadowScale}
								dy={shadow.offsetY * shadowScale}
								stdDeviation={shadow.blur * shadowScale}
								floodColor={shadow.color}
								floodOpacity={shadowOpacity(shadow)}
							/>
						</filter>
					)}
				</defs>
			)}
			<g filter={shadow ? `url(#${shadowId})` : undefined}>{framed}</g>
		</g>
	);
}

// A layer's content in its own space. Redactions draw in `PlacedLayer`.
function LayerContent({ layer }: { layer: Layer }) {
	switch (layer.type) {
		case "image":
			return <ImageView layer={layer} />;
		case "text":
			return <TextView layer={layer} />;
		case "drawing":
			return <StrokesView strokes={layer.strokes} />;
		case "shape":
			return <ShapeView layer={layer} />;
		case "redaction":
		case "spotlight":
		case "loupe":
			return null;
	}
}

function spotlightCutoutSvgD(
	shape: SpotlightLayer["shape"],
	halfWidth: number,
	halfHeight: number,
	radius: number,
): string {
	if (shape === "ellipse") {
		return `M${-halfWidth},0 A${halfWidth},${halfHeight} 0 1,0 ${halfWidth},0 A${halfWidth},${halfHeight} 0 1,0 ${-halfWidth},0 Z`;
	}
	if (radius <= 0) {
		return `M${-halfWidth},${-halfHeight} H${halfWidth} V${halfHeight} H${-halfWidth} Z`;
	}
	const r = Math.min(radius, halfWidth, halfHeight);
	const left = -halfWidth;
	const right = halfWidth;
	const top = -halfHeight;
	const bottom = halfHeight;
	return [
		`M${left + r},${top}`,
		`H${right - r}`,
		`A${r},${r} 0 0,1 ${right},${top + r}`,
		`V${bottom - r}`,
		`A${r},${r} 0 0,1 ${right - r},${bottom}`,
		`H${left + r}`,
		`A${r},${r} 0 0,1 ${left},${bottom - r}`,
		`V${top + r}`,
		`A${r},${r} 0 0,1 ${left + r},${top}`,
		"Z",
	].join(" ");
}

function SpotlightView({
	layer,
	canvasWidth,
	canvasHeight,
}: {
	layer: SpotlightLayer;
	canvasWidth: number;
	canvasHeight: number;
}) {
	const opacity = layer.opacity ?? 1;
	if (opacity <= 0) return null;
	const pad = 2;
	const c0 = toLayerSpace(layer.transform, { x: -pad, y: -pad });
	const c1 = toLayerSpace(layer.transform, { x: canvasWidth + pad, y: -pad });
	const c2 = toLayerSpace(layer.transform, {
		x: canvasWidth + pad,
		y: canvasHeight + pad,
	});
	const c3 = toLayerSpace(layer.transform, {
		x: -pad,
		y: canvasHeight + pad,
	});
	const outerD = `M${c0.x},${c0.y} L${c1.x},${c1.y} L${c2.x},${c2.y} L${c3.x},${c3.y} Z`;
	const halfWidth = layer.width / 2;
	const halfHeight = layer.height / 2;
	const radius = spotlightCornerRadius(layer);
	const cutoutD = spotlightCutoutSvgD(
		layer.shape,
		halfWidth,
		halfHeight,
		radius,
	);
	const borderWidth = spotlightBorderWidth(layer);
	const borderColor = borderWidth > 0 ? (layer.borderColor ?? null) : null;

	return (
		<g transform={svgMatrix(layer.transform)}>
			<path
				d={`${outerD} ${cutoutD}`}
				fill={layer.dimColor}
				fillOpacity={layer.dimOpacity * opacity}
				fillRule="evenodd"
			/>
			{borderColor !== null &&
				(layer.shape === "ellipse" ? (
					<ellipse
						cx={0}
						cy={0}
						rx={halfWidth}
						ry={halfHeight}
						fill="none"
						stroke={borderColor}
						strokeWidth={borderWidth}
						strokeOpacity={opacity}
					/>
				) : (
					<rect
						x={-halfWidth}
						y={-halfHeight}
						width={layer.width}
						height={layer.height}
						rx={radius > 0 ? radius : undefined}
						fill="none"
						stroke={borderColor}
						strokeWidth={borderWidth}
						strokeOpacity={opacity}
					/>
				))}
		</g>
	);
}

function LoupeView({ layer, below }: { layer: LoupeLayer; below: ReactNode }) {
	const id = useId();
	const opacity = layer.opacity ?? 1;
	if (opacity <= 0) return null;
	const halfWidth = layer.width / 2;
	const halfHeight = layer.height / 2;
	const radius = loupeCornerRadius(layer);
	const source = loupeSource(layer);
	const showConnector = loupeShowsConnector(layer, source);
	const reticleR = loupeReticleRadius(halfWidth, halfHeight, layer.borderWidth);
	const connectorStroke = Math.max(1.5, layer.borderWidth * 0.55);
	const reticleStroke = Math.max(2, layer.borderWidth * 0.65);
	const endpoints = showConnector
		? loupeConnectorEndpoints(
				layer.shape,
				halfWidth,
				halfHeight,
				radius,
				layer.borderWidth,
				source,
				reticleR,
			)
		: null;
	const sourceDoc = toDocumentSpace(layer.transform, source);
	const deg = (-layer.transform.rotation * 180) / Math.PI;
	const sx =
		Math.abs(layer.transform.scaleX) > 1e-6 ? 1 / layer.transform.scaleX : 1;
	const sy =
		Math.abs(layer.transform.scaleY) > 1e-6 ? 1 / layer.transform.scaleY : 1;
	const subsceneTransform = `scale(${sx} ${sy}) rotate(${deg}) scale(${layer.zoom}) translate(${-sourceDoc.x} ${-sourceDoc.y})`;
	const clipId = `${id}-loupe-clip`;
	const shadow = hasLayerShadow(layer.shadow) ? layer.shadow : null;
	const shadowId = `${id}-loupe-shadow`;
	const shadowScale = loupeShadowScale(layer.width, layer.height);
	const lensShape =
		layer.shape === "circle" ? (
			<ellipse cx={0} cy={0} rx={halfWidth} ry={halfHeight} />
		) : (
			<rect
				x={-halfWidth}
				y={-halfHeight}
				width={layer.width}
				height={layer.height}
				rx={radius > 0 ? radius : undefined}
			/>
		);

	return (
		<g
			transform={svgMatrix(layer.transform)}
			opacity={opacity < 1 ? opacity : undefined}
			filter={shadow ? `url(#${shadowId})` : undefined}
		>
			<defs>
				<clipPath id={clipId}>{lensShape}</clipPath>
				{shadow && (
					<filter id={shadowId} x="-50%" y="-50%" width="200%" height="200%">
						<feDropShadow
							dx={shadow.offsetX * shadowScale}
							dy={shadow.offsetY * shadowScale}
							stdDeviation={Math.max(0, shadow.blur) * shadowScale}
							floodColor={shadow.color}
							floodOpacity={shadowOpacity(shadow)}
						/>
					</filter>
				)}
			</defs>
			{showConnector && endpoints && (
				<>
					<line
						x1={endpoints.from.x}
						y1={endpoints.from.y}
						x2={endpoints.to.x}
						y2={endpoints.to.y}
						stroke="rgba(0, 0, 0, 0.25)"
						strokeWidth={connectorStroke + 2}
						strokeLinecap="round"
					/>
					<line
						x1={endpoints.from.x}
						y1={endpoints.from.y}
						x2={endpoints.to.x}
						y2={endpoints.to.y}
						stroke={layer.borderColor}
						strokeWidth={connectorStroke}
						strokeLinecap="round"
					/>
				</>
			)}
			{showConnector && (
				<>
					<circle
						cx={source.x}
						cy={source.y}
						r={reticleR}
						fill="none"
						stroke="rgba(0, 0, 0, 0.28)"
						strokeWidth={reticleStroke + 2}
					/>
					<circle
						cx={source.x}
						cy={source.y}
						r={reticleR}
						fill="none"
						stroke={layer.borderColor}
						strokeWidth={reticleStroke}
					/>
					<circle
						cx={source.x}
						cy={source.y}
						r={Math.max(2, reticleStroke * 0.55)}
						fill={layer.borderColor}
					/>
				</>
			)}
			<g clipPath={`url(#${clipId})`}>
				<g transform={subsceneTransform}>{below}</g>
			</g>
			{layer.shape === "circle" ? (
				<ellipse
					cx={0}
					cy={0}
					rx={halfWidth}
					ry={halfHeight}
					fill="none"
					stroke={layer.borderColor}
					strokeWidth={layer.borderWidth}
				/>
			) : (
				<rect
					x={-halfWidth}
					y={-halfHeight}
					width={layer.width}
					height={layer.height}
					rx={radius > 0 ? radius : undefined}
					fill="none"
					stroke={layer.borderColor}
					strokeWidth={layer.borderWidth}
				/>
			)}
		</g>
	);
}

// `below` is everything under this layer, which a blur redaction blurs like
// the app's backdrop filter.
function PlacedLayer({
	layer,
	below,
	canvasWidth,
	canvasHeight,
}: {
	layer: Layer;
	below: ReactNode;
	canvasWidth: number;
	canvasHeight: number;
}) {
	if (layer.hidden) return null;
	if (layer.type === "redaction" && layer.shape === "box") {
		return <RedactionBoxView layer={layer} below={below} />;
	}
	if (layer.type === "spotlight") {
		return (
			<SpotlightView
				layer={layer}
				canvasWidth={canvasWidth}
				canvasHeight={canvasHeight}
			/>
		);
	}
	if (layer.type === "loupe") {
		return <LoupeView layer={layer} below={below} />;
	}
	const mode = layerBlendMode(layer);
	const cssBlend =
		mode === "normal" ? undefined : mode === "softLight" ? "soft-light" : mode;
	return (
		<g
			transform={svgMatrix(layer.transform)}
			style={cssBlend ? { mixBlendMode: cssBlend } : undefined}
		>
			<LayerContent layer={layer} />
		</g>
	);
}

function RedactionBoxView({
	layer,
	below,
}: {
	layer: Extract<Layer, { type: "redaction"; shape: "box" }>;
	below: ReactNode;
}) {
	// Unique per drawing: one page can show several copies of a document.
	const id = useId();
	const clip = `${id}-clip`;
	const blur = `${id}-blur`;
	const box = (
		<rect
			x={-layer.width / 2}
			y={-layer.height / 2}
			width={layer.width}
			height={layer.height}
			transform={svgMatrix(layer.transform)}
		/>
	);
	const { effect } = layer;
	if (effect.type === "solid") {
		return <g fill={effect.color}>{box}</g>;
	}
	return (
		<g>
			<defs>
				<clipPath id={clip}>{box}</clipPath>
				<filter
					id={blur}
					filterUnits="userSpaceOnUse"
					x={-2000}
					y={-2000}
					width={6000}
					height={6000}
				>
					<feGaussianBlur
						stdDeviation={effect.type === "blur" ? effect.radius : 0}
					/>
				</filter>
			</defs>
			<g clipPath={`url(#${clip})`}>
				<g filter={effect.type === "blur" ? `url(#${blur})` : undefined}>
					{below}
				</g>
			</g>
		</g>
	);
}

// Each layer draws over everything below it so blur redactions have a backdrop.
export function DocumentScene({ document }: { document: EditorDocument }) {
	const { width, height, background } = document;
	const id = useId();
	const gradient = isLinearGradientBackground(background) ? background : null;
	const endpoints = gradient
		? gradientEndpoints(gradient.angle, width, height)
		: null;
	const backgroundFill =
		background === null
			? `url(#${id}-checker)`
			: isLinearGradientBackground(background)
				? `url(#${id}-gradient)`
				: background;
	const drawLayers = (layers: readonly Layer[]): ReactNode => {
		let scene: ReactNode = (
			<rect width={width} height={height} fill={backgroundFill} />
		);
		layers.forEach((layer, index) => {
			scene = (
				<>
					{scene}
					<PlacedLayer
						layer={layer}
						below={
							layer.type === "loupe"
								? drawLayers(loupeSceneLayers(layers, index))
								: scene
						}
						canvasWidth={width}
						canvasHeight={height}
					/>
				</>
			);
		});
		return scene;
	};
	return (
		<>
			<defs>
				<pattern
					id={`${id}-checker`}
					width={48}
					height={48}
					patternUnits="userSpaceOnUse"
				>
					<rect width={48} height={48} fill="#EDEEF0" />
					<rect width={24} height={24} fill="#D3D5D9" />
					<rect x={24} y={24} width={24} height={24} fill="#D3D5D9" />
				</pattern>
				{gradient && endpoints && (
					<linearGradient
						id={`${id}-gradient`}
						gradientUnits="userSpaceOnUse"
						x1={endpoints.start.x}
						y1={endpoints.start.y}
						x2={endpoints.end.x}
						y2={endpoints.end.y}
					>
						{gradient.colors.map((stopColor, index) => (
							<stop
								key={`${stopColor}-${index}`}
								offset={`${(index / (gradient.colors.length - 1)) * 100}%`}
								stopColor={stopColor}
							/>
						))}
					</linearGradient>
				)}
				<clipPath id={`${id}-canvas`}>
					<rect width={width} height={height} />
				</clipPath>
			</defs>
			<rect className="canvas" width={width} height={height} />
			<g clipPath={`url(#${id}-canvas)`}>{drawLayers(document.layers)}</g>
		</>
	);
}

// Handles are sized for the screen rather than the layer. Locked layers get
// a dashed outline and no handles.
export function Selection({ layer }: { layer: Layer }) {
	const box = layerBox(layer);
	const corners = [
		{ x: -box.halfWidth, y: -box.halfHeight },
		{ x: box.halfWidth, y: -box.halfHeight },
		{ x: box.halfWidth, y: box.halfHeight },
		{ x: -box.halfWidth, y: box.halfHeight },
	].map((corner) => toDocumentSpace(layer.transform, corner));
	return (
		<g className={layer.locked ? "selection locked" : "selection"}>
			<polygon
				points={corners.map(({ x, y }) => `${x},${y}`).join(" ")}
				className="selection-outline"
			/>
			{!layer.locked &&
				corners.map(({ x, y }) => (
					<rect
						key={`${x},${y}`}
						x={x - 9}
						y={y - 9}
						width={18}
						height={18}
						rx={3}
						className="selection-handle"
					/>
				))}
			<circle
				cx={layer.transform.x}
				cy={layer.transform.y}
				r={7}
				className="selection-origin"
			/>
		</g>
	);
}
