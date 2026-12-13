import type { ComponentProps } from "react";
import { Text as NativeText } from "react-native";

// iOS's largest text size before the accessibility sizes, 1.35 times the default.
// Bars, rows, and buttons have fixed sizes that fit text up to here and no larger.
export const MAX_TEXT_SCALE = 1.35;

/**
 * Text for the app's controls: the editor, Home, and Export. Pages made for
 * reading use React Native's own, which grows to any size.
 */
export function Text(props: ComponentProps<typeof NativeText>) {
	return <NativeText maxFontSizeMultiplier={MAX_TEXT_SCALE} {...props} />;
}
