export type DropClientPoint = {
	clientX: number;
	clientY: number;
};

/**
 * Hands over images pasted or dropped onto the page while `enabled`, as a
 * URI that's only good until the promise the callback returns settles. Only web
 * has a page to drop onto; see `usePhotoDrop.web.ts`. `dragging` is whether
 * files are being dragged over the page now.
 */
export function usePhotoDrop(_options: {
	enabled: boolean;
	onPhoto?: (uri: string) => void | Promise<void>;
	onPhotos?: (uris: string[], point?: DropClientPoint) => void | Promise<void>;
	onTuckFile?: (bytes: Uint8Array) => Promise<void>;
}): { dragging: boolean } {
	return { dragging: false };
}
