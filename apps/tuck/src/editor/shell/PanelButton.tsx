import type { ReactNode } from "react";
import {
	ActivityIndicator,
	Pressable,
	StyleSheet,
	Text,
	View,
} from "react-native";
import { compactControls } from "@/ui/density";
import { interaction } from "@/ui/interaction";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { colors, radii, space, typography, webTransition } from "@/ui/theme";
import { barItemStyles } from "./ContextBar";
import { ToolGlyph } from "./ToolGlyph";
import type { ToolIcon } from "./toolList";

/** `PanelButton`s in the wide editor's right panel, two to a line. */
export function PanelButtons({ children }: { children: ReactNode }) {
	return <View style={styles.buttons}>{children}</View>;
}

export function PanelButton({
	label,
	text = label,
	icon,
	shortcut,
	checked,
	busy = false,
	disabled = false,
	onPress,
}: {
	label: string;
	// What's drawn, when the section's title says the rest of `label`.
	text?: string;
	icon: ToolIcon;
	shortcut?: string;
	// Makes it a switch, whose icon shows whether it's on.
	checked?: boolean;
	busy?: boolean;
	disabled?: boolean;
	onPress: () => void;
}) {
	const { anchor, tooltip } = useTooltip(label, shortcut);
	const inactive = busy || disabled;
	const toggle = checked !== undefined;
	return (
		<>
			<Pressable
				{...(shortcut ? anchor : {})}
				accessibilityRole={toggle ? "switch" : "button"}
				accessibilityLabel={label}
				accessibilityState={{ disabled: inactive, busy, checked }}
				// React Native Web ignores `accessibilityState.checked`.
				aria-checked={checked}
				disabled={inactive}
				onPress={onPress}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.button,
						webTransition,
						inactive && styles.inactive,
						hovered && !inactive && barItemStyles.hovered,
						pressed && !inactive && barItemStyles.pressed,
					];
				}}
			>
				{busy ? (
					<ActivityIndicator size="small" color={colors.textPrimary} />
				) : (
					<ToolGlyph
						icon={
							!toggle
								? icon
								: checked
									? "checkbox-marked"
									: "checkbox-blank-outline"
						}
						size={16}
						color={colors.textPrimary}
					/>
				)}
				<Text style={styles.label} numberOfLines={1}>
					{text}
				</Text>
			</Pressable>
			{tooltip}
		</>
	);
}

const styles = StyleSheet.create({
	buttons: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: space.xs,
		paddingHorizontal: 20,
	},
	button: {
		flexGrow: 1,
		flexBasis: "40%",
		height: compactControls ? 30 : 36,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 6,
		paddingHorizontal: space.xs,
		borderRadius: radii.small,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.borderStrong,
	},
	inactive: {
		opacity: 0.4,
	},
	label: {
		...typography.label,
		color: colors.textPrimary,
	},
});
