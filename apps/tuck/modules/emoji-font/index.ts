import { requireOptionalNativeModule } from "expo";

type EmojiFontModule = { loadEmojiFont(): Promise<Uint8Array | null> };

// Android only; iOS uses CoreText directly and web loads sliced fallback fonts.
const native = requireOptionalNativeModule<EmojiFontModule>("EmojiFont");

export function loadAndroidEmojiFont(): Promise<Uint8Array | null> {
	return native?.loadEmojiFont() ?? Promise.resolve(null);
}
