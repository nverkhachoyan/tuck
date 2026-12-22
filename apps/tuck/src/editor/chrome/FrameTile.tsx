import type { ReactNode } from "react";
import {
	Pressable,
	type StyleProp,
	StyleSheet,
	type ViewStyle,
} from "react-native";
import { interaction } from "@/ui/interaction";
import { colors, radii, webTransition } from "@/ui/theme";

/** One choice in a photo's Frame panel, inside a `radiogroup`. */
export function FrameTile({
	label,
	selected,
	onSelect,
	style,
	children,
}: {
	label: string;
	selected: boolean;
	onSelect: () => void;
	style?: StyleProp<ViewStyle>;
	children: ReactNode;
}) {
	return (
		<Pressable
			accessibilityRole="radio"
			accessibilityLabel={label}
			accessibilityState={{ checked: selected }}
			aria-checked={selected}
			onPress={() => {
				if (!selected) onSelect();
			}}
			style={(state) => {
				const { hovered, pressed } = interaction(state);
				return [
					styles.tile,
					style,
					webTransition,
					selected && styles.selected,
					hovered && !selected && styles.hovered,
					pressed && styles.pressed,
				];
			}}
		>
			{children}
		</Pressable>
	);
}

const styles = StyleSheet.create({
	tile: {
		alignItems: "center",
		borderRadius: radii.small,
		borderCurve: "continuous",
		backgroundColor: colors.controlFill,
	},
	selected: {
		backgroundColor: colors.selectedFill,
	},
	hovered: {
		backgroundColor: colors.hoverOverlay,
	},
	pressed: {
		backgroundColor: colors.pressedOverlay,
	},
});
