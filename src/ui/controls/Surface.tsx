import type { ReactNode } from "react";
import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import { colors, floatingShadow, restingShadow } from "../theme";

// Opaque, as a frosted panel would take on the photo's colors. A `resting` one
// lies beside the canvas rather than over it.
export function Surface({
	resting = false,
	style,
	contentStyle,
	children,
}: {
	resting?: boolean;
	style?: StyleProp<ViewStyle>;
	contentStyle?: StyleProp<ViewStyle>;
	children?: ReactNode;
}) {
	return (
		<View style={[styles.shadow, resting && styles.restingShadow, style]}>
			<View
				style={[
					styles.surface,
					resting && styles.resting,
					cornersOf(style),
					contentStyle,
				]}
			>
				{children}
			</View>
		</View>
	);
}

// The shadow and the clipping are on separate views, so clipping to the corners
// doesn't clip the shadow too.
function cornersOf(style: StyleProp<ViewStyle>): ViewStyle {
	const {
		borderRadius,
		borderTopLeftRadius,
		borderTopRightRadius,
		borderBottomLeftRadius,
		borderBottomRightRadius,
	} = StyleSheet.flatten(style) ?? {};
	return {
		borderRadius,
		borderTopLeftRadius,
		borderTopRightRadius,
		borderBottomLeftRadius,
		borderBottomRightRadius,
	};
}

const styles = StyleSheet.create({
	shadow: {
		borderCurve: "continuous",
		boxShadow: floatingShadow,
	},
	restingShadow: {
		boxShadow: restingShadow,
	},
	surface: {
		flexGrow: 1,
		overflow: "hidden",
		borderCurve: "continuous",
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.borderStrong,
		backgroundColor: colors.surface,
	},
	resting: {
		borderColor: colors.border,
		backgroundColor: colors.background,
	},
});
