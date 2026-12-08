import { useEffect } from "react";
import {
	AccessibilityInfo,
	Platform,
	StyleSheet,
	Text,
	View,
} from "react-native";

// React Native Web's `announceForAccessibility` is a no-op, so web renders a
// visually hidden polite live region instead.
export function Announcement({ message }: { message: string | null }) {
	useEffect(() => {
		if (Platform.OS !== "web" && message) {
			AccessibilityInfo.announceForAccessibility(message);
		}
	}, [message]);
	if (Platform.OS !== "web") return null;
	return (
		<View style={styles.hidden} accessibilityLiveRegion="polite">
			<Text>{message ?? ""}</Text>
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
