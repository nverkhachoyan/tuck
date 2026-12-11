import { Platform } from "react-native";
import type { SkParagraph, SkPath } from "react-native-skia";

type CanvasKitObject = { isDeleted: () => boolean; delete: () => void };

const registry =
	Platform.OS === "web"
		? new FinalizationRegistry<CanvasKitObject>((ref) => {
				if (!ref.isDeleted()) ref.delete();
			})
		: null;

// CanvasKit doesn't finalize a path or a paragraph itself. The registry holds its
// `ref`: holding the wrapper would keep it from ever being collected.
export function freeWhenCollected<T extends SkPath | SkParagraph>(
	object: T,
): T {
	registry?.register(
		object,
		(object as unknown as { ref: CanvasKitObject }).ref,
	);
	return object;
}
