import { useEffect } from "react";
import { AccessibilityInfo, Platform, StyleSheet, View } from "react-native";
import { Text } from "../Text";

// React Native Web's `announceForAccessibility` is a no-op, so web renders a
// visually hidden polite live region instead.
//
// A new `id` reads the same message out again. `urgent` keeps VoiceOver from
// cutting it off at the next touch.
export function Announcement({
	message,
	id = 0,
	urgent = false,
}: {
	message: string | null;
	id?: number;
	urgent?: boolean;
}) {
	// biome-ignore lint/correctness/useExhaustiveDependencies: `id` repeats it.
	useEffect(() => {
		if (Platform.OS !== "web" && message) {
			AccessibilityInfo.announceForAccessibilityWithOptions(message, {
				priority: urgent ? "high" : "default",
			});
		}
	}, [message, id, urgent]);
	if (Platform.OS !== "web") return null;
	return (
		<View style={styles.hidden} accessibilityLiveRegion="polite">
			{/* A live region reads out only text that changed. */}
			<Text>{message && id % 2 === 1 ? `${message}\u00a0` : message}</Text>
		</View>
	);
}

const styles = StyleSheet.create({
	hidden: {
		position: "absolute",
		width: 1,
		height: 1,
		overflow: "hidden",
		opacity: 0,
		pointerEvents: "none",
	},
});
