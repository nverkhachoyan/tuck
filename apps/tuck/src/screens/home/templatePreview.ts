import {
	type DocumentBackground,
	type EditorDocument,
	TEXT_BOX_PADDING,
} from "@/editor/core";

type Frame = { x: number; y: number; width: number; height: number };

type PreviewBox = Frame & {
	id: string;
	rotation: number;
	radius: number;
	color: string;
	border: { width: number; color: string } | null;
};

export type TemplatePreview = {
	canvas: Frame;
	background: DocumentBackground;
	boxes: PreviewBox[];
};

type Layer = EditorDocument["layers"][number];
type TextLayer = Extract<Layer, { type: "text" }>;

// A text layer stores no drawn size, and measuring one takes Skia, which Home
// doesn't load. In font sizes, from the bundled faces.
const LINE_HEIGHT = 1.22;
const REGULAR_ADVANCE = 0.48;
const HEAVY_ADVANCE = 0.55;
const UPPERCASE_ADVANCE = 0.65;

function textSize(layer: TextLayer): { width: number; height: number } {
	const heavy = layer.font === "modern" || layer.fontWeight === "bold";
	const advance =
		layer.textCase === "uppercase"
			? UPPERCASE_ADVANCE
			: heavy
				? HEAVY_ADVANCE
				: REGULAR_ADVANCE;
	const perCharacter = advance * layer.fontSize;
	const lines: number[] = [];
	for (const word of layer.text.split(" ")) {
		const width = word.length * perCharacter;
		const last = lines.at(-1);
		const joined = last === undefined ? width : last + perCharacter + width;
		if (last !== undefined && joined <= layer.maxWidth) {
			lines[lines.length - 1] = joined;
		} else {
			lines.push(width);
		}
	}
	return {
		width: Math.min(layer.maxWidth, Math.max(...lines)),
		height: lines.length * LINE_HEIGHT * layer.fontSize,
	};
}

// In document units, around the layer's center. Lines and arrows are too thin
// to read at this size.
function layerBox(layer: Layer) {
	if (layer.type === "text") {
		const boxed = layer.backgroundColor !== null;
		const size = textSize(layer);
		return {
			width: size.width + (boxed ? TEXT_BOX_PADDING.x * layer.fontSize * 2 : 0),
			height:
				size.height + (boxed ? TEXT_BOX_PADDING.y * layer.fontSize * 2 : 0),
			radius: (LINE_HEIGHT * layer.fontSize) / 2,
			color: layer.backgroundColor ?? layer.color,
			border: null,
		};
	}
	if (
		layer.type !== "shape" ||
		(layer.shape !== "rectangle" && layer.shape !== "badge")
	) {
		return null;
	}
	const half = Math.min(layer.width, layer.height) / 2;
	return {
		width: layer.width,
		height: layer.height,
		radius:
			layer.shape === "badge" ? half : Math.min(half, layer.cornerRadius ?? 0),
		color:
			layer.fillMode === "filled" ? (layer.fill ?? layer.color) : "transparent",
		border: { width: layer.strokeWidth, color: layer.color },
	};
}

/** What a starter template's card draws, in the preview's own points. */
export function templatePreview(
	document: EditorDocument,
	preview: { width: number; height: number },
): TemplatePreview {
	const scale = Math.min(
		preview.width / document.width,
		preview.height / document.height,
	);
	const canvas = {
		x: (preview.width - document.width * scale) / 2,
		y: (preview.height - document.height * scale) / 2,
		width: document.width * scale,
		height: document.height * scale,
	};
	const boxes = document.layers.flatMap((layer) => {
		const box = layerBox(layer);
		if (!box) return [];
		const { x, y, rotation, scaleX, scaleY } = layer.transform;
		const width = box.width * scaleX * scale;
		const height = box.height * scaleY * scale;
		return {
			id: layer.id,
			x: canvas.x + x * scale - width / 2,
			y: canvas.y + y * scale - height / 2,
			width,
			height,
			rotation,
			radius: box.radius * scaleX * scale,
			color: box.color,
			border: box.border && {
				width: box.border.width * scaleX * scale,
				color: box.border.color,
			},
		};
	});
	return { canvas, background: document.background, boxes };
}
