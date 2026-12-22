import { assertNever } from "../document/values";
import {
	layerBlendMode,
	type NonNormalBlendMode,
	supportsBlendMode,
} from "./base";
import {
	type DrawingLayer,
	markStyle,
	type PenEnds,
	type PenTip,
	penBrush,
	type Stroke,
	strokeEnds,
	strokeOpacity,
} from "./drawing/drawing";
import { type Adjustments, neutralAdjustments } from "./image/adjustments";
import {
	type ImageFrameChrome,
	imageShapeMask,
	withAdjustments,
	withImageStyle,
} from "./image/image";
import type { ImageShapeMask } from "./image/shapeMask";
import type { Layer } from "./layer";
import { restyleLoupe } from "./loupe/loupe";
import { effectsEqual, type RedactionEffect } from "./redaction/redaction";
import { type LayerShadow, shadowsEqual } from "./shadow";
import {
	DEFAULT_SHAPE_LABEL_ALIGN,
	DEFAULT_SHAPE_LABEL_FONT,
	isLine,
	type LineRouting,
	type LineTip,
	lineEndTip,
	lineRouting,
	lineStartTip,
	type ShapeEdit,
	type ShapeFillMode,
	type ShapeLabelStyle,
	type ShapeStrokeStyle,
	shapeFillMode,
	shapeStrokeStyle,
} from "./shape/shape";
import { restyleShape } from "./shape/shapeEdits";
import { restyleSpotlight } from "./spotlight/spotlight";
import { recenterDrawing } from "./strokes";
import {
	applyTextLayerEdit,
	type TextLayer,
	type TextLayerEdit,
	type TextLayerStyle,
	textLayerStylePatch,
} from "./text/text";

type CopiedDrawingMarkStyle = {
	color: string;
	// Stored in document pixels (`stroke.width * scaleX`) so visual thickness
	// transfers consistently between drawings with different scales.
	width: number;
	tip?: PenTip;
	ends: PenEnds;
	opacity: number;
};

export type CopiedLayerStyle =
	| {
			type: "text";
			style: TextLayerStyle;
			opacity?: number;
			blend?: NonNormalBlendMode;
	  }
	| {
			type: "shape";
			color: string;
			strokeWidth: number;
			strokeStyle: ShapeStrokeStyle;
			labelStyle: ShapeLabelStyle | null;
			shadow: LayerShadow | null;
			opacity?: number;
			blend?: NonNormalBlendMode;
			box?: {
				fill: string | null;
				fillMode: ShapeFillMode;
				cornerRadius: number;
			};
			line?: {
				startTip: LineTip;
				endTip: LineTip;
				routing: LineRouting;
			};
	  }
	| {
			type: "drawing";
			mark: CopiedDrawingMarkStyle | null;
			opacity?: number;
			blend?: NonNormalBlendMode;
	  }
	| {
			type: "redaction";
			effect: RedactionEffect;
	  }
	| {
			type: "image";
			adjustments: Adjustments | null;
			cornerRadius: number;
			borderColor: string | null;
			borderWidth?: number;
			shadow: LayerShadow | null;
			chrome: ImageFrameChrome | null;
			shapeMask: ImageShapeMask | null;
			opacity?: number;
			blend?: NonNormalBlendMode;
	  }
	| {
			type: "spotlight";
			dimColor: string;
			dimOpacity: number;
			cornerRadius: number;
			borderColor: string | null;
			borderWidth?: number;
			opacity?: number;
	  }
	| {
			type: "loupe";
			zoom: number;
			cornerRadius: number;
			connector: boolean;
			borderColor: string;
			borderWidth: number;
			shadow: LayerShadow | null;
			opacity?: number;
	  };

// The bar's scale belongs to the photo it's on, not to the window's style.
function chromeStyle(chrome: ImageFrameChrome): ImageFrameChrome {
	const { scale: _scale, ...style } = chrome;
	return style;
}

function withBarScale(
	style: ImageFrameChrome,
	current: ImageFrameChrome | null | undefined,
): ImageFrameChrome {
	return current?.scale === undefined
		? { ...style }
		: { ...style, scale: current.scale };
}

/** Extracts only visual styling from `layer` (never content, geometry, or `name`). */
export function copyLayerStyle(layer: Layer): CopiedLayerStyle {
	switch (layer.type) {
		case "text":
			return {
				type: "text",
				style: textLayerStylePatch(layer),
				...(layer.opacity !== undefined ? { opacity: layer.opacity } : {}),
				...(layer.blend !== undefined ? { blend: layer.blend } : {}),
			};
		case "shape": {
			const common = {
				type: "shape" as const,
				color: layer.color,
				strokeWidth: layer.strokeWidth,
				strokeStyle: shapeStrokeStyle(layer),
				labelStyle: layer.labelStyle ? { ...layer.labelStyle } : null,
				shadow: layer.shadow ? { ...layer.shadow } : null,
				...(layer.opacity !== undefined ? { opacity: layer.opacity } : {}),
				...(layer.blend !== undefined ? { blend: layer.blend } : {}),
			};
			if (isLine(layer)) {
				return {
					...common,
					line: {
						startTip: lineStartTip(layer),
						endTip: lineEndTip(layer.shape, layer),
						routing: lineRouting(layer),
					},
				};
			}
			return {
				...common,
				box: {
					fill: layer.fill ?? null,
					fillMode: shapeFillMode(layer),
					cornerRadius: layer.cornerRadius ?? 0,
				},
			};
		}
		case "drawing": {
			const brush = markStyle(layer);
			const scale = Math.abs(layer.transform.scaleX) || 1;
			return {
				type: "drawing",
				mark: brush
					? {
							color: brush.color,
							width: brush.width * scale,
							...(brush.tip !== undefined ? { tip: brush.tip } : {}),
							ends: strokeEnds(brush),
							opacity: strokeOpacity(brush),
						}
					: null,
				...(layer.opacity !== undefined ? { opacity: layer.opacity } : {}),
				...(layer.blend !== undefined ? { blend: layer.blend } : {}),
			};
		}
		case "redaction":
			return {
				type: "redaction",
				effect: { ...layer.effect },
			};
		case "image":
			return {
				type: "image",
				adjustments: layer.adjustments ? { ...layer.adjustments } : null,
				cornerRadius: layer.cornerRadius ?? 0,
				borderColor: layer.borderColor ?? null,
				...(layer.borderWidth !== undefined
					? { borderWidth: layer.borderWidth }
					: {}),
				shadow: layer.shadow ? { ...layer.shadow } : null,
				chrome: layer.chrome ? chromeStyle(layer.chrome) : null,
				shapeMask: imageShapeMask(layer),
				...(layer.opacity !== undefined ? { opacity: layer.opacity } : {}),
				...(layer.blend !== undefined ? { blend: layer.blend } : {}),
			};
		case "spotlight":
			return {
				type: "spotlight",
				dimColor: layer.dimColor,
				dimOpacity: layer.dimOpacity,
				cornerRadius: layer.cornerRadius ?? 0,
				borderColor: layer.borderColor ?? null,
				...(layer.borderWidth !== undefined
					? { borderWidth: layer.borderWidth }
					: {}),
				...(layer.opacity !== undefined ? { opacity: layer.opacity } : {}),
			};
		case "loupe":
			return {
				type: "loupe",
				zoom: layer.zoom,
				cornerRadius: layer.cornerRadius ?? 0,
				connector: layer.connector ?? true,
				borderColor: layer.borderColor,
				borderWidth: layer.borderWidth,
				shadow: layer.shadow ? { ...layer.shadow } : null,
				...(layer.opacity !== undefined ? { opacity: layer.opacity } : {}),
			};
		default:
			return assertNever(layer);
	}
}

function withOpacity<T extends Layer>(
	layer: T,
	opacity: number | undefined,
): T {
	const clamped = opacity === undefined ? 1 : Math.min(1, Math.max(0, opacity));
	if ((layer.opacity ?? 1) === clamped) return layer;
	const { opacity: _, ...rest } = layer;
	return (clamped === 1 ? rest : { ...rest, opacity: clamped }) as T;
}

function withBlend<T extends Layer>(
	layer: T,
	blend: NonNormalBlendMode | undefined,
): T {
	if (!supportsBlendMode(layer.type)) return layer;
	if (layerBlendMode(layer) === (blend ?? "normal")) return layer;
	const { blend: _, ...rest } = layer;
	return (blend === undefined ? rest : { ...rest, blend }) as T;
}

function textStyleEqual(a: TextLayer, b: TextLayer): boolean {
	return (
		a.font === b.font &&
		a.fontWeight === b.fontWeight &&
		a.color === b.color &&
		a.outlineColor === b.outlineColor &&
		a.outlineWidth === b.outlineWidth &&
		a.backgroundColor === b.backgroundColor &&
		a.backgroundStyle === b.backgroundStyle &&
		a.backgroundRadius === b.backgroundRadius &&
		a.backgroundOpacity === b.backgroundOpacity &&
		a.align === b.align &&
		a.lineHeight === b.lineHeight &&
		a.letterSpacing === b.letterSpacing &&
		a.textCase === b.textCase &&
		shadowsEqual(a.shadow, b.shadow)
	);
}

function applyTextPatch(layer: TextLayer, patch: TextLayerEdit): TextLayer {
	const next = applyTextLayerEdit(layer, patch);
	return textStyleEqual(layer, next) ? layer : next;
}

function applyDrawingMarkStyle(
	layer: DrawingLayer,
	mark: CopiedDrawingMarkStyle,
): DrawingLayer {
	const targetScale = Math.abs(layer.transform.scaleX) || 1;
	const localWidth = mark.width / targetScale;
	let changed = false;
	const strokes = layer.strokes.map((stroke): Stroke => {
		if (stroke.type !== "pen") return stroke;
		const restyled = penBrush({
			color: mark.color,
			width: localWidth,
			tip: mark.tip,
			ends: mark.ends,
			opacity: mark.opacity,
		});
		if (
			restyled.color === stroke.color &&
			restyled.tip === stroke.tip &&
			restyled.width === stroke.width &&
			restyled.ends === stroke.ends &&
			restyled.opacity === stroke.opacity
		) {
			return stroke;
		}
		changed = true;
		return {
			...restyled,
			points: stroke.points,
			...(stroke.widths ? { widths: stroke.widths } : {}),
		};
	});
	if (!changed) return layer;
	return recenterDrawing({ ...layer, strokes });
}

function applyDrawingColor(layer: DrawingLayer, color: string): DrawingLayer {
	let changed = false;
	const strokes = layer.strokes.map((stroke): Stroke => {
		if (stroke.type !== "pen" || stroke.color === color) return stroke;
		changed = true;
		return { ...stroke, color };
	});
	return changed ? { ...layer, strokes } : layer;
}

type SharedStyleAttributes = {
	color?: string;
	// Defined only when the source layer type supports shadows; `null` clears shadow.
	shadow?: LayerShadow | null;
	hasOpacity: boolean;
	opacity?: number;
	hasBlend: boolean;
	blend?: NonNormalBlendMode;
};

function sharedAttributes(style: CopiedLayerStyle): SharedStyleAttributes {
	switch (style.type) {
		case "text":
			return {
				color: style.style.color,
				shadow: style.style.shadow ? { ...style.style.shadow } : null,
				hasOpacity: true,
				opacity: style.opacity,
				hasBlend: true,
				blend: style.blend,
			};
		case "shape":
			return {
				color: style.color,
				shadow: style.shadow ? { ...style.shadow } : null,
				hasOpacity: true,
				opacity: style.opacity,
				hasBlend: true,
				blend: style.blend,
			};
		case "drawing":
			return {
				color: style.mark?.color,
				hasOpacity: true,
				opacity: style.opacity,
				hasBlend: true,
				blend: style.blend,
			};
		case "redaction":
			return {
				color: style.effect.type === "solid" ? style.effect.color : undefined,
				hasOpacity: false,
				hasBlend: false,
			};
		case "image":
			return {
				shadow: style.shadow ? { ...style.shadow } : null,
				hasOpacity: true,
				opacity: style.opacity,
				hasBlend: true,
				blend: style.blend,
			};
		case "spotlight":
			return {
				hasOpacity: true,
				opacity: style.opacity,
				hasBlend: false,
			};
		case "loupe":
			return {
				shadow: style.shadow ? { ...style.shadow } : null,
				hasOpacity: true,
				opacity: style.opacity,
				hasBlend: false,
			};
		default:
			return assertNever(style);
	}
}

/**
 * Applies `style` onto `layer`, transferring full type-specific styling when
 * types match and compatible shared attributes (`color`, `shadow`, `opacity`)
 * across different layer types. Returns `layer` itself when nothing changes.
 */
export function applyLayerStyle(layer: Layer, style: CopiedLayerStyle): Layer {
	if (layer.type === style.type) {
		switch (layer.type) {
			case "text": {
				const s = style as Extract<CopiedLayerStyle, { type: "text" }>;
				const styled = applyTextPatch(layer, textLayerStylePatch(s.style));
				return withBlend(withOpacity(styled, s.opacity), s.blend);
			}
			case "shape": {
				const s = style as Extract<CopiedLayerStyle, { type: "shape" }>;
				const edit: ShapeEdit = {
					color: s.color,
					strokeWidth: s.strokeWidth,
					strokeStyle: s.strokeStyle,
					shadow: s.shadow ? { ...s.shadow } : null,
					labelStyle: s.labelStyle
						? {
								font: s.labelStyle.font ?? DEFAULT_SHAPE_LABEL_FONT,
								align: s.labelStyle.align ?? DEFAULT_SHAPE_LABEL_ALIGN,
								color: s.labelStyle.color ?? null,
								fontSize: s.labelStyle.fontSize ?? null,
							}
						: null,
					...(!isLine(layer) && s.box
						? {
								fillMode: s.box.fillMode,
								fill: s.box.fill,
								cornerRadius: s.box.cornerRadius,
							}
						: {}),
					...(isLine(layer) && s.line
						? {
								startTip: s.line.startTip,
								endTip: s.line.endTip,
								routing: s.line.routing,
							}
						: {}),
				};
				return withBlend(
					withOpacity(restyleShape(layer, edit), s.opacity),
					s.blend,
				);
			}
			case "drawing": {
				const s = style as Extract<CopiedLayerStyle, { type: "drawing" }>;
				const styled = s.mark ? applyDrawingMarkStyle(layer, s.mark) : layer;
				return withBlend(withOpacity(styled, s.opacity), s.blend);
			}
			case "redaction": {
				const s = style as Extract<CopiedLayerStyle, { type: "redaction" }>;
				if (effectsEqual(layer.effect, s.effect)) return layer;
				return { ...layer, effect: { ...s.effect } };
			}
			case "image": {
				const s = style as Extract<CopiedLayerStyle, { type: "image" }>;
				const adjusted = withAdjustments(
					layer,
					s.adjustments ?? neutralAdjustments,
				);
				const framed = withImageStyle(adjusted, {
					cornerRadius: s.cornerRadius,
					borderColor: s.borderColor,
					...(s.borderWidth !== undefined
						? { borderWidth: s.borderWidth }
						: {}),
					shadow: s.shadow ? { ...s.shadow } : null,
					chrome: s.chrome ? withBarScale(s.chrome, layer.chrome) : null,
					shapeMask: s.shapeMask,
				});
				return withBlend(withOpacity(framed, s.opacity), s.blend);
			}
			case "spotlight": {
				const s = style as Extract<CopiedLayerStyle, { type: "spotlight" }>;
				const styled = restyleSpotlight(layer, {
					dimColor: s.dimColor,
					dimOpacity: s.dimOpacity,
					cornerRadius: s.cornerRadius,
					borderColor: s.borderColor,
					borderWidth: s.borderWidth,
				});
				return withOpacity(styled, s.opacity);
			}
			case "loupe": {
				const s = style as Extract<CopiedLayerStyle, { type: "loupe" }>;
				const styled = restyleLoupe(layer, {
					zoom: s.zoom,
					cornerRadius: s.cornerRadius,
					connector: s.connector,
					borderColor: s.borderColor,
					borderWidth: s.borderWidth,
					shadow: s.shadow ? { ...s.shadow } : null,
				});
				return withOpacity(styled, s.opacity);
			}
			default:
				return assertNever(layer);
		}
	}

	const shared = sharedAttributes(style);
	switch (layer.type) {
		case "text": {
			const patch: TextLayerEdit = {};
			if (shared.color !== undefined) patch.color = shared.color;
			if (shared.shadow !== undefined) patch.shadow = shared.shadow;
			const styled =
				Object.keys(patch).length > 0 ? applyTextPatch(layer, patch) : layer;
			const faded = shared.hasOpacity
				? withOpacity(styled, shared.opacity)
				: styled;
			return shared.hasBlend ? withBlend(faded, shared.blend) : faded;
		}
		case "shape": {
			const edit: ShapeEdit = {};
			if (shared.color !== undefined) edit.color = shared.color;
			if (shared.shadow !== undefined) edit.shadow = shared.shadow;
			const styled =
				Object.keys(edit).length > 0 ? restyleShape(layer, edit) : layer;
			const faded = shared.hasOpacity
				? withOpacity(styled, shared.opacity)
				: styled;
			return shared.hasBlend ? withBlend(faded, shared.blend) : faded;
		}
		case "drawing": {
			const styled =
				shared.color !== undefined
					? applyDrawingColor(layer, shared.color)
					: layer;
			const faded = shared.hasOpacity
				? withOpacity(styled, shared.opacity)
				: styled;
			return shared.hasBlend ? withBlend(faded, shared.blend) : faded;
		}
		case "redaction":
			if (
				layer.effect.type === "solid" &&
				shared.color !== undefined &&
				layer.effect.color !== shared.color
			) {
				return { ...layer, effect: { type: "solid", color: shared.color } };
			}
			return layer;
		case "image": {
			const styled =
				shared.shadow !== undefined
					? withImageStyle(layer, { shadow: shared.shadow })
					: layer;
			const faded = shared.hasOpacity
				? withOpacity(styled, shared.opacity)
				: styled;
			return shared.hasBlend ? withBlend(faded, shared.blend) : faded;
		}
		case "spotlight":
			return shared.hasOpacity ? withOpacity(layer, shared.opacity) : layer;
		case "loupe": {
			const styled =
				shared.shadow !== undefined
					? restyleLoupe(layer, { shadow: shared.shadow })
					: layer;
			return shared.hasOpacity ? withOpacity(styled, shared.opacity) : styled;
		}
		default:
			return assertNever(layer);
	}
}
