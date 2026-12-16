import { Platform } from "react-native";
import type { SkParagraph, SkPath, SkPicture } from "react-native-skia";

type CanvasKitObject = { isDeleted: () => boolean; delete: () => void };

const registry =
	Platform.OS === "web"
		? new FinalizationRegistry<CanvasKitObject>((ref) => {
				if (!ref.isDeleted()) ref.delete();
			})
		: null;

// CanvasKit doesn't finalize a path, paragraph, or picture itself. The registry
// holds its `ref`: holding the wrapper would keep it from ever being collected.
export function freeWhenCollected<T extends SkPath | SkParagraph | SkPicture>(
	object: T,
): T {
	registry?.register(
		object,
		(object as unknown as { ref: CanvasKitObject }).ref,
	);
	return object;
}

/**
 * Runs `free` two animation frames from now. A Skia canvas draws a scene
 * recorded before its last React update until a frame later: on web its
 * redraw, and the stop of the animation mapper that replays the old
 * recording whenever a shared value changes, both wait for the next frame.
 * What the update let go of is in that recording, so freeing it any sooner
 * (a timer can fire before the frame) has Skia draw a deleted object.
 * While a page is hidden, frames wait, and so does freeing.
 */
export function afterSkiaDraws(free: () => void) {
	requestAnimationFrame(() => requestAnimationFrame(free));
}

type Disposable = { dispose: () => void };

// Only the latest release may free an object, and only if nothing holds it by
// then (docs/GOTCHAS.md, "A delayed free can belong to an earlier release").
const held = new Map<Disposable, { holders: number; release: number }>();
let releases = 0;

export function holdUntilDrawn(object: Disposable): () => void {
	const entry = held.get(object) ?? { holders: 0, release: 0 };
	entry.holders += 1;
	held.set(object, entry);
	return () => {
		entry.holders -= 1;
		const mine = ++releases;
		entry.release = mine;
		afterSkiaDraws(() => {
			if (entry.holders > 0 || entry.release !== mine) return;
			held.delete(object);
			object.dispose();
		});
	};
}
