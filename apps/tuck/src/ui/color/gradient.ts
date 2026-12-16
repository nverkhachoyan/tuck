import { Platform, type ViewStyle } from "react-native";
import { toneGradientCss } from "./color";

// React Native's experimental background image on native, and CSS's own on web,
// which its style types leave out.
export function gradientBackground(gradient: string): ViewStyle {
	return Platform.OS === "web"
		? ({ backgroundImage: gradient } as unknown as ViewStyle)
		: { experimental_backgroundImage: gradient };
}

// Fades from `hex` at `from` alpha rather than from `transparent`, which passes
// through gray.
export function fadeTo(direction: string, hex: string, from = 0): ViewStyle {
	const [r, g, b] = [1, 3, 5].map((at) =>
		Number.parseInt(hex.slice(at, at + 2), 16),
	);
	return gradientBackground(
		`linear-gradient(to ${direction}, rgba(${r}, ${g}, ${b}, ${from}), ${hex})`,
	);
}

export const HUE_GRADIENT =
	"linear-gradient(to right, #FF0000, #FFFF00, #00FF00, #00FFFF, #0000FF, #FF00FF, #FF0000)";

export function toneGradient(pureHex: string): ViewStyle {
	return gradientBackground(toneGradientCss(pureHex));
}
