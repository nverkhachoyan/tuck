import type { ComponentProps } from "react";
import { Modal as NativeModal, StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

/**
 * React Native's `Modal`, with working gestures inside. Android draws a modal in
 * a window of its own, which the app's gesture root doesn't reach, so sliders
 * and swipes in it would do nothing.
 */
export function Modal({
	children,
	...props
}: ComponentProps<typeof NativeModal>) {
	return (
		<NativeModal {...props}>
			<GestureHandlerRootView style={styles.root}>
				{children}
			</GestureHandlerRootView>
		</NativeModal>
	);
}

const styles = StyleSheet.create({
	root: {
		flex: 1,
	},
});
