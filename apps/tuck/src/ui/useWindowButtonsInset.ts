import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * How far a header moves right to clear the buttons iPadOS puts at the top
 * left of a resized window, which the regular insets leave out. Otherwise 0.
 */
export function useWindowButtonsInset(): number {
	const insets = useSafeAreaInsets();
	const beside = useSafeAreaInsets({ cornerAdaptation: "horizontal" });
	const below = useSafeAreaInsets({ cornerAdaptation: "vertical" });
	// `beside.left` can also clear a rounded bottom corner, which a header
	// doesn't reach. Only something in a top corner raises `below.top`.
	return below.top > insets.top ? Math.max(0, beside.left - insets.left) : 0;
}
