import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { SkImage } from "react-native-skia";
import type { ImageFill } from "../layers/image/image";
import { decodedImages } from "./decodedImages";
import type { HeldImage, ImageCache } from "./imageCache";

type Shown = { uri: string | null; image: SkImage | null };

/**
 * An image file decoded for drawing. While a new `uri` decodes, it's still
 * the image before (or null, if there was none), so changing the file
 * doesn't blank what's drawn. Null without a `uri`, and undefined until
 * there's an image to draw: before the first has decoded, or once one
 * couldn't be. One that's in the cache is there from the first render, so a
 * photo that moves to another view isn't blank for a frame. `onError` must be
 * stable.
 */
export function useDecodedImage(
	uri: string | null,
	onError: (error: unknown) => void,
	cache: ImageCache = decodedImages,
): SkImage | null | undefined {
	const [shown, setShown] = useState<Shown | undefined>(() => {
		if (uri === null) return { uri, image: null };
		const image = cache.peek(uri);
		return image && { uri, image };
	});
	// The hold on `shown`'s image, let go of only as `shown` moves on, so
	// it's never an image the cache may have freed.
	const held = useRef<HeldImage | null>(null);

	// Holds the image before the cache can free one that was only peeked at.
	useLayoutEffect(() => {
		const show = (next: Shown | undefined, hold: HeldImage | null) => {
			held.current?.release();
			held.current = hold;
			setShown((current) =>
				current?.uri === next?.uri && current?.image === next?.image
					? current
					: next,
			);
		};
		if (uri === null) {
			show({ uri, image: null }, null);
			return;
		}
		const hold = cache.acquire(uri);
		if (hold.image) {
			show({ uri, image: hold.image }, hold);
			return;
		}
		let pending = true;
		hold.decoded.then(
			(image) => {
				if (!pending) return;
				pending = false;
				show({ uri, image }, hold);
			},
			(error: unknown) => {
				if (!pending) return;
				pending = false;
				hold.release();
				show(undefined, null);
				onError(error);
			},
		);
		return () => {
			// Replaced before it decoded, it was never shown.
			if (!pending) return;
			pending = false;
			hold.release();
		};
	}, [uri, onError, cache]);

	useEffect(
		() => () => {
			held.current?.release();
			held.current = null;
			setShown(undefined);
		},
		[],
	);

	return uri === null ? null : shown?.image;
}

const NO_IMAGES: ReadonlyMap<string, SkImage> = new Map();

function imagesByFile(
	fills: readonly ImageFill[],
	images: readonly (SkImage | undefined)[],
): ReadonlyMap<string, SkImage> | undefined {
	const byFile = new Map<string, SkImage>();
	for (const [i, { uri }] of fills.entries()) {
		const image = images[i];
		if (!image) return undefined;
		byFile.set(uri, image);
	}
	return byFile;
}

/**
 * An image layer's fills' images, by file. While new ones decode, it's still
 * those before. Undefined until every fill has decoded, or once one couldn't
 * be. `onError` must be stable.
 */
export function useDecodedFills(
	fills: readonly ImageFill[] | undefined,
	onError: (error: unknown) => void,
): ReadonlyMap<string, SkImage> | undefined {
	const [shown, setShown] = useState<ReadonlyMap<string, SkImage> | undefined>(
		() =>
			fills
				? imagesByFile(
						fills,
						fills.map(({ uri }) => decodedImages.peek(uri)),
					)
				: NO_IMAGES,
	);
	const held = useRef<HeldImage[]>([]);

	useLayoutEffect(() => {
		const show = (
			next: ReadonlyMap<string, SkImage> | undefined,
			holds: HeldImage[],
		) => {
			for (const hold of held.current) hold.release();
			held.current = holds;
			setShown(next);
		};
		if (!fills) {
			show(NO_IMAGES, []);
			return;
		}
		const holds = fills.map(({ uri }) => decodedImages.acquire(uri));
		const ready = imagesByFile(
			fills,
			holds.map(({ image }) => image),
		);
		if (ready) {
			show(ready, holds);
			return;
		}
		let pending = true;
		const release = () => {
			pending = false;
			for (const hold of holds) hold.release();
		};
		Promise.all(holds.map(({ decoded }) => decoded)).then(
			(images) => {
				if (!pending) return;
				pending = false;
				show(imagesByFile(fills, images), holds);
			},
			(error: unknown) => {
				if (!pending) return;
				release();
				show(undefined, []);
				onError(error);
			},
		);
		return () => {
			if (pending) release();
		};
	}, [fills, onError]);

	useEffect(
		() => () => {
			for (const hold of held.current) hold.release();
			held.current = [];
			setShown(undefined);
		},
		[],
	);

	return shown;
}
