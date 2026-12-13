import { useEffect, useRef, useState } from "react";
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
 * couldn't be. `onError` must be stable.
 */
export function useDecodedImage(
	uri: string | null,
	onError: (error: unknown) => void,
	cache: ImageCache = decodedImages,
): SkImage | null | undefined {
	const [shown, setShown] = useState<Shown | undefined>(() =>
		uri === null ? { uri, image: null } : undefined,
	);
	// The hold on `shown`'s image, let go of only as `shown` moves on, so
	// it's never an image the cache may have freed.
	const held = useRef<HeldImage | null>(null);

	useEffect(() => {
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
		let pending = true;
		const hold = cache.acquire(uri);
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
		() => (fills ? undefined : NO_IMAGES),
	);
	const held = useRef<HeldImage[]>([]);

	useEffect(() => {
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
		let pending = true;
		const holds = fills.map(({ uri }) => decodedImages.acquire(uri));
		const release = () => {
			pending = false;
			for (const hold of holds) hold.release();
		};
		Promise.all(holds.map(({ decoded }) => decoded)).then(
			(images) => {
				if (!pending) return;
				pending = false;
				show(new Map(fills.map(({ uri }, i) => [uri, images[i]])), holds);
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
