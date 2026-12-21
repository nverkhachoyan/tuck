/**
 * The editor's plain-TypeScript entry: what code outside the editor needs of
 * the document without loading React, React Native, or Skia.
 * - `projects/` checks new canvases and saves documents, and its tests build every layer type.
 * - The screens make an empty document and read whether one has edits or transparency.
 * - `photos/` and the screens size images with `Size`.
 */

export {
	backgroundLabel,
	type DocumentBackground,
	GRADIENT_PRESETS,
	gradientCss,
	isDocumentBackground,
	isLinearGradientBackground,
	normalizeDocumentBackground,
} from "./document/background";
export type { EditorDocument } from "./document/document";
export {
	createBlankDocument,
	createDocumentFromImage,
	hasEdits,
	hasTransparency,
	originalCompareDocument,
} from "./document/document";
export type { Size } from "./document/geometry";
export { documentFromSelection } from "./document/selectionDocument";
export {
	isFields,
	isPositive,
	MAX_CANVAS_PIXELS,
	MAX_CANVAS_SIDE,
	MIN_CANVAS_SIDE,
} from "./document/values";
export {
	isLayerBlendMode,
	isNonNormalBlendMode,
	LAYER_BLEND_LABELS,
	type LayerBlendMode,
	layerBlendMode,
	layerBlendModes,
	type NonNormalBlendMode,
	nonNormalBlendModes,
	supportsBlendMode,
} from "./layers/base";
export { createDrawingLayer } from "./layers/drawing/drawing";
export {
	createImageLayer,
	createStickerLayer,
	type ImageLayer,
	withAdjustments,
	withImageFiles,
	withImageStyle,
} from "./layers/image/image";
export { withMask } from "./layers/image/mask";
export { isLayer, layerFiles } from "./layers/layer";
export { createLoupeLayer } from "./layers/loupe/loupe";
export {
	createMaskedRedaction,
	createRedactionBox,
	createRedactionStrokes,
} from "./layers/redaction/redaction";
export {
	crispShadow,
	isLayerShadow,
	type LayerShadow,
	matchingShadowPreset,
	SHADOW_PRESETS,
	type ShadowPreset,
	type ShadowReach,
	shadowPresets,
	shadowReach,
	shadowsEqual,
	softShadow,
} from "./layers/shadow";
export { createShapeLayer } from "./layers/shape/shape";
export { createSpotlightLayer } from "./layers/spotlight/spotlight";
export type { MaskStroke } from "./layers/strokes";
export { createTextLayer } from "./layers/text/text";
