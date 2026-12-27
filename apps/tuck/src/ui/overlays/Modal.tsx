import { type ComponentProps, useEffect, useRef } from "react";
import {
	Modal as NativeModal,
	type NativeSyntheticEvent,
	StyleSheet,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

const openModals = new Set<() => void>();

/** Closes every visible modal through its own `onRequestClose` handler. */
export function dismissOpenModals(): void {
	for (const close of [...openModals]) close();
}

/**
 * React Native's `Modal`, with working gestures inside. Android draws a modal in
 * a window of its own, which the app's gesture root doesn't reach, so sliders
 * and swipes in it would do nothing.
 */
export function Modal({
	children,
	visible,
	onRequestClose,
	...props
}: ComponentProps<typeof NativeModal>) {
	const closeRef = useRef(onRequestClose);
	closeRef.current = onRequestClose;
	useEffect(() => {
		if (!visible) return;
		const close = () => closeRef.current?.({} as NativeSyntheticEvent<null>);
		openModals.add(close);
		return () => {
			openModals.delete(close);
		};
	}, [visible]);

	return (
		<NativeModal visible={visible} onRequestClose={onRequestClose} {...props}>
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
