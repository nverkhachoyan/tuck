import { useEffectEvent, useLayoutEffect, useState } from "react";
import type { ImageLayer } from "../layers/image/image";
import { type Layer, layerFiles } from "../layers/layer";
import { decodedImages } from "../render/decodedImages";
import { canvasPhotos } from "../render/photoCaches";

/**
 * Whether every file the visible layers draw has decoded, or failed to, so that views
 * mounting now draw all they ever will in their first frame. Stays true from then on.
 * `uriOf` gives the file a photo is drawn from.
 */
export function useLayerFilesDecoded(
	layers: readonly Layer[],
	uriOf: (layer: ImageLayer) => string,
	enabled: boolean,
): boolean {
	const [decoded, setDecoded] = useState(false);
	const waiting = enabled && !decoded;
	const files = waiting
		? layers.flatMap((layer) =>
				layer.hidden
					? []
					: layerFiles(layer).map((uri) =>
							layer.type === "image" && uri === layer.uri
								? { uri: uriOf(layer), cache: canvasPhotos }
								: { uri, cache: decodedImages },
						),
			)
		: [];
	const ready = waiting && files.every(({ uri, cache }) => cache.peek(uri));
	if (ready) setDecoded(true);

	const acquireAll = useEffectEvent(() =>
		files.map(({ uri, cache }) => cache.acquire(uri)),
	);
	const key = files.map(({ uri }) => uri).join("\n");
	// biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for the files.
	useLayoutEffect(() => {
		if (!waiting) return;
		let pending = true;
		const holds = acquireAll();
		Promise.allSettled(holds.map((hold) => hold.decoded)).then(() => {
			if (pending) setDecoded(true);
		});
		return () => {
			pending = false;
			for (const hold of holds) hold.release();
		};
	}, [waiting, key]);

	return decoded || ready;
}
