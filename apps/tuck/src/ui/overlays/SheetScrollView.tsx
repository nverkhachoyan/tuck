import { useContext, useRef } from "react";
import {
	ScrollView,
	type ScrollViewInstance,
	type ScrollViewProps,
	View,
	type ViewInstance,
} from "react-native";
import { useScrollFocusedIntoView } from "../useKeyboardOverlap";
import { SheetKeyboardContext } from "./BottomSheet";

/** Scrolls a `BottomSheet`'s content, keeping the focused field above the keyboard. */
export function SheetScrollView({
	contentContainerStyle,
	children,
	...props
}: Omit<ScrollViewProps, "onScroll" | "onLayout">) {
	const scrollRef = useRef<ScrollViewInstance>(null);
	const contentRef = useRef<ViewInstance>(null);
	const scrollFocus = useScrollFocusedIntoView(
		scrollRef,
		contentRef,
		useContext(SheetKeyboardContext),
	);
	return (
		<ScrollView
			keyboardShouldPersistTaps="handled"
			showsVerticalScrollIndicator={false}
			{...props}
			ref={scrollRef}
			onScroll={scrollFocus.onScroll}
			scrollEventThrottle={16}
			onLayout={scrollFocus.onLayout}
		>
			<View ref={contentRef} style={contentContainerStyle}>
				{children}
			</View>
		</ScrollView>
	);
}
