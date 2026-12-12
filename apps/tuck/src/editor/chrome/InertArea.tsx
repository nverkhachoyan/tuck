import { type ReactNode, useEffect, useRef } from "react";
import {
	Platform,
	StyleSheet,
	View,
	type ViewInstance,
	type ViewStyle,
} from "react-native";

/** Dims what's inside while `inert`, when it can't be pressed or reached. */
export function InertArea({
	inert,
	style,
	children,
}: {
	inert: boolean;
	style?: ViewStyle;
	children: ReactNode;
}) {
	const ref = useRef<ViewInstance>(null);
	// React Native Web doesn't pass `inert` through.
	useEffect(() => {
		if (Platform.OS !== "web") return;
		const element = ref.current as unknown as HTMLElement | null;
		element?.toggleAttribute("inert", inert);
	}, [inert]);
	return (
		<View
			ref={ref}
			style={[style, inert && styles.inert]}
			accessibilityElementsHidden={inert}
			importantForAccessibility={inert ? "no-hide-descendants" : "auto"}
		>
			{children}
		</View>
	);
}

const styles = StyleSheet.create({
	inert: {
		opacity: 0.4,
		pointerEvents: "none",
	},
});
