import { type RefObject, useEffect } from "react";
import { Platform, type ViewInstance } from "react-native";

// Prevents canvas mousedown from blurring the hidden text input on web.
export function useKeepTextFocus(
	containerRef: RefObject<ViewInstance | null>,
	keepFocus: boolean,
) {
	useEffect(() => {
		if (Platform.OS !== "web" || !keepFocus) return;
		const node = containerRef.current as unknown as HTMLElement | null;
		const holdFocus = (event: MouseEvent) => event.preventDefault();
		node?.addEventListener("mousedown", holdFocus);
		return () => node?.removeEventListener("mousedown", holdFocus);
	}, [containerRef, keepFocus]);
}
