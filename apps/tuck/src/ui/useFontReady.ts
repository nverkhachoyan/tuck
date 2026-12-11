import * as Font from "expo-font";
import { useEffect, useState } from "react";
import { Platform } from "react-native";

const POLL_MS = 200;

/**
 * Whether `family` has loaded. Key text on it: iOS and Android never redraw
 * text set in a font that loads later, while web swaps it in by CSS.
 * `expo-font` has no load event, so this checks until it's there.
 */
export function useFontReady(family: string) {
	const [ready, setReady] = useState(
		() => Platform.OS === "web" || Font.isLoaded(family),
	);
	useEffect(() => {
		if (ready) return;
		const timer = setInterval(() => {
			if (Font.isLoaded(family)) setReady(true);
		}, POLL_MS);
		return () => clearInterval(timer);
	}, [ready, family]);
	return ready;
}
