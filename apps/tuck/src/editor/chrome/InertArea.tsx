import { type ReactNode, useEffect, useRef } from "react";
import {
	Platform,
	type StyleProp,
	StyleSheet,
	View,
	type ViewInstance,
	type ViewStyle,
} from "react-native";

/**
 * Out of reach of the web's keyboard and screen readers while `inert`, for the
 * view given the ref. React Native Web doesn't pass `inert` through.
 */
export function useInert(inert: boolean) {
	const ref = useRef<ViewInstance>(null);
	useEffect(() => {
		if (Platform.OS !== "web") return;
		const element = ref.current as unknown as HTMLElement | null;
		element?.toggleAttribute("inert", inert);
	}, [inert]);
	return ref;
}

export function InertArea({
	inert,
	dimmed = true,
	style,
	children,
}: {
	inert: boolean;
	dimmed?: boolean;
	style?: StyleProp<ViewStyle>;
	children: ReactNode;
}) {
	const ref = useInert(inert);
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
