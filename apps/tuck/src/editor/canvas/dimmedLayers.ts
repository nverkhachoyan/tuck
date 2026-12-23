import { assertNever } from "../document/values";
import type { Layer } from "../layers/layer";

export type Dimming =
	// The layer being erased in stands out among the other drawings and shapes.
	| { type: "eraser"; layerId: string }
	// The photo being framed shows through whatever is over it.
	| { type: "imageCrop"; layerId: string };

const NONE: ReadonlySet<string> = new Set();

// Which layers the canvas draws faded. Exports never do.
export function dimmedLayerIds(
	layers: readonly Layer[],
	dimming: Dimming | null,
): ReadonlySet<string> {
	if (!dimming) return NONE;
	const visible = (layer: Layer) => !layer.hidden;
	let dimmed: Layer[];
	switch (dimming.type) {
		case "eraser":
			dimmed = layers.filter(
				(layer) =>
					visible(layer) &&
					layer.id !== dimming.layerId &&
					(layer.type === "drawing" || layer.type === "shape"),
			);
			break;
		case "imageCrop": {
			const index = layers.findIndex((layer) => layer.id === dimming.layerId);
			if (index < 0) return NONE;
			// Never a redaction, which would let through what it hides.
			dimmed = layers
				.slice(index + 1)
				.filter((layer) => visible(layer) && layer.type !== "redaction");
			break;
		}
		default:
			return assertNever(dimming);
	}
	return new Set(dimmed.map((layer) => layer.id));
}
