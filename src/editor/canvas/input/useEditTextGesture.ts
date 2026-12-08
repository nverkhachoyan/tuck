import {
	type TextSelection,
	useCanvasTextGesture,
} from "@tuck/skia-text-input";
import { useCallback } from "react";
import { type Point, toLayerSpace } from "../../document/geometry";
import type { Layer } from "../../layers/layer";
import { HIT_PADDING_PX } from "../selection/hitTest";
import {
	type DocumentViewport,
	viewPointToDocument,
} from "../viewport/viewport";
import { TAP_SLOP_PX } from "./strokeIntent";

// `indexAt` takes a layer-space point, and gives null more than `padding` layer
// units off the text. A null `padding` gives the nearest index instead.
export type EditText = {
	layer: Layer;
	text: string;
	indexAt: (point: Point, padding: number | null) => number | null;
	onSelect: (selection: TextSelection) => void;
	onDone: () => void;
};

const ignore = () => {};

export function useEditTextGesture({
	edit,
	viewport,
	onCursor,
	enabled = true,
}: {
	edit: EditText | null;
	viewport: DocumentViewport;
	onCursor: (cursor: "default" | "text") => void;
	enabled?: boolean;
}) {
	const { scale } = viewport;
	const toIndex = useCallback(
		(screenX: number, screenY: number, clamp: boolean) => {
			if (!edit || scale === 0) return null;
			const { transform } = edit.layer;
			const point = viewPointToDocument(viewport, { x: screenX, y: screenY });
			const padding = HIT_PADDING_PX / (scale * transform.scaleX);
			return edit.indexAt(
				toLayerSpace(transform, point),
				clamp ? null : padding,
			);
		},
		[edit, scale, viewport],
	);
	return useCanvasTextGesture({
		text: edit?.text ?? "",
		toIndex,
		onSelect: edit?.onSelect ?? ignore,
		onDone: edit?.onDone ?? ignore,
		onCursor,
		tapSlop: TAP_SLOP_PX,
		enabled: enabled && Boolean(edit),
	});
}
