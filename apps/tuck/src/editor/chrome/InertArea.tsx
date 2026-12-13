import { type ReactNode, useEffect, useRef } from "react";
import {
	Platform,
	StyleSheet,
	View,
	type ViewInstance,
	type ViewStyle,
} from "react-native";

export function InertArea({
	inert,
	dimmed = true,
	style,
	children,
}: {
	inert: boolean;
	dimmed?: boolean;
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
			style={[style, inert && styles.inert, inert && dimmed && styles.dimmed]}
			accessibilityElementsHidden={inert}
			importantForAccessibility={inert ? "no-hide-descendants" : "auto"}
		>
			{children}
		</View>
	);
}

const styles = StyleSheet.create({
	inert: {
		pointerEvents: "none",
	},
	dimmed: {
		opacity: 0.4,
	},
});
