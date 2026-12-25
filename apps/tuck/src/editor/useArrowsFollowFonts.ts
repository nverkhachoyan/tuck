import { useEffect } from "react";
import { layerBounds } from "./canvas/selection/layerBounds";
import type { EditorDocument } from "./document/document";
import { onFallbackFonts } from "./render/fallbackFonts";
import { useStore } from "./store";

const measureTexts = (document: EditorDocument) =>
	new Map(
		document.layers
			.filter((layer) => layer.type === "text" && !layer.hidden)
			.map((layer) => [layer, layerBounds(layer)]),
	);

/** Keeps arrows on texts that were edited before all their fonts had loaded. */
export function useArrowsFollowFonts(document: EditorDocument) {
	const { followRemeasuredLayers } = useStore((state) => state.actions);
	useEffect(() => {
		let measured = measureTexts(document);
		return onFallbackFonts(() => {
			followRemeasuredLayers(measured, layerBounds);
			measured = measureTexts(document);
		});
	}, [document, followRemeasuredLayers]);
}
