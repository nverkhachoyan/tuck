import { findLayer } from "../document/document";
import type { Layer } from "../layers/layer";
import { useStore } from "../store";

/**
 * The layer as the document has it now. On native, two quick drags can end
 * before React renders the first, so an edit must be worked out from this and
 * not from the layer last rendered.
 */
export function newestLayer<T extends Layer["type"]>(
	id: string | undefined,
	type: T,
): Extract<Layer, { type: T }> | undefined {
	const { document } = useStore.getState();
	const layer = document && id !== undefined ? findLayer(document, id) : null;
	return layer?.type === type
		? (layer as Extract<Layer, { type: T }>)
		: undefined;
}
