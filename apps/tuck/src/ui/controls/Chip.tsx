import type { ReactNode } from "react";
import {
	type Insets,
	Pressable,
	type StyleProp,
	StyleSheet,
	View,
	type ViewStyle,
} from "react-native";
import { chosenOnWeb, interaction } from "../interaction";
import { colors, radii, thumbShadow, webTransition } from "../theme";
import { Highlight } from "./Highlight";

// `style` is the touch target and `frameStyle` the chip inside it.
export function Chip({
	selected,
	variant = "plain",
	onPress,
	accessibilityLabel,
	hitSlop,
	style,
	frameStyle,
	children,
}: {
	selected: boolean;
	variant?: "plain" | "track";
	onPress: () => void;
	accessibilityLabel: string;
	hitSlop?: number | Insets;
	style?: StyleProp<ViewStyle>;
	frameStyle?: StyleProp<ViewStyle>;
	children: ReactNode;
}) {
	const inTrack = variant === "track";
	return (
		<Pressable
			hitSlop={hitSlop}
			onPress={onPress}
			accessibilityRole="button"
			accessibilityLabel={accessibilityLabel}
			accessibilityState={{ selected }}
			{...chosenOnWeb(selected)}
			style={style}
		>
			{(state) => {
				const { pressed, hovered } = interaction(state);
				return (
					<View
						style={[
							styles.frame,
							frameStyle,
							webTransition,
							inTrack && selected && styles.trackSelected,
							!selected && hovered && styles.hovered,
							pressed && styles.pressed,
						]}
					>
						{!inTrack && selected && <Highlight />}
						{children}
					</View>
				);
			}}
		</Pressable>
	);
}

const styles = StyleSheet.create({
	frame: {
		paddingHorizontal: 12,
		borderRadius: radii.small,
		borderCurve: "continuous",
		justifyContent: "center",
	},
	trackSelected: {
		borderRadius: radii.small - 1,
		backgroundColor: colors.segmentThumb,
		boxShadow: thumbShadow,
	},
	hovered: {
		backgroundColor: colors.hoverOverlay,
	},
	pressed: {
		transform: [{ scale: 0.96 }],
	},
});
