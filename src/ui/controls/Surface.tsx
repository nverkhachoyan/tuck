import type { ReactNode } from "react";
import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import { colors, floatingShadow, restingShadow } from "../theme";

// Opaque panel container: `style` sets size, position, and corners; `contentStyle` lays out clipped inner content.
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

// Keeps shadow on the outer view and corner clipping on the inner view so `overflow: "hidden"` doesn't clip the shadow.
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
