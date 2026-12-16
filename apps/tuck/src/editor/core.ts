/**
 * The editor's plain-TypeScript entry: what code outside the editor needs of
 * the document without loading React, React Native, or Skia.
 * - `projects/` checks new canvases and saves documents, and its tests build every layer type.
 * - The screens make an empty document and read whether one has edits or transparency.
 * - `photos/` and the screens size images with `Size`.
 */
export {
	MAX_CANVAS_PIXELS,
	MAX_CANVAS_SIDE,
	MIN_CANVAS_SIDE,
} from "./document/canvasSize";
export type { EditorDocument } from "./document/document";
export {
	createBlankDocument,
	createDocumentFromImage,
	hasEdits,
	hasTransparency,
} from "./document/document";
export type { Size } from "./document/geometry";
export { isColorOrNull, isFields, isPositive } from "./document/values";
export { createDrawingLayer } from "./layers/drawing/drawing";
export {
	createImageLayer,
	createStickerLayer,
	type ImageLayer,
	withAdjustments,
	withImageFiles,
} from "./layers/image/image";
export { withMask } from "./layers/image/mask";
export { isLayer, layerFiles } from "./layers/layer";
export {
	createMaskedRedaction,
	createRedactionBox,
	createRedactionStrokes,
} from "./layers/redaction/redaction";
export { createShapeLayer } from "./layers/shape/shape";
export type { MaskStroke } from "./layers/strokes";
export { createTextLayer } from "./layers/text/text";
