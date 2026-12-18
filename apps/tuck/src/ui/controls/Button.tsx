import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import {
	ActivityIndicator,
	Pressable,
	type PressableProps,
	StyleSheet,
	View,
} from "react-native";
import { interaction } from "../interaction";
import { useTooltip } from "../overlays/Tooltip";
import { Text } from "../Text";
import { colors, radii, space, typography, webTransition } from "../theme";

type IconName = ComponentProps<typeof Ionicons>["name"];
type ButtonVariant = "primary" | "secondary" | "danger";
type ButtonSize = "large" | "medium" | "small";

type ButtonProps = Omit<PressableProps, "style" | "children"> & {
	label: string;
	icon?: IconName;
	iconPosition?: "start" | "end";
	variant?: ButtonVariant;
	size?: ButtonSize;
	// Uses `matSurface` + whisper edge so secondary buttons lift off `canvasWell`.
	onMat?: boolean;
	// Shows a spinner and blocks presses without dimming opacity like `disabled`.
	busy?: boolean;
	shortcut?: string;
	// Subtle inline shortcut keycap in narrow numerals (desktop web dialogs).
	shortcutHint?: string;
};

export function Button({
	label,
	icon,
	iconPosition = "start",
	variant = "secondary",
	size = "medium",
	onMat = false,
	busy = false,
	disabled = false,
	shortcut,
	shortcutHint,
	...props
}: ButtonProps) {
	const { anchor, tooltip } = useTooltip(label, shortcut);
	const inactive = Boolean(disabled) || busy;
	const labelColor =
		variant === "primary" || variant === "danger"
			? colors.onPrimary
			: colors.textPrimary;
	const tone = onMat && variant === "secondary" ? MAT_TONE : TONES[variant];

	const iconElement = busy ? (
		<ActivityIndicator size="small" color={labelColor} />
	) : (
		icon && (
			<View style={styles.icon}>
				<Ionicons
					name={icon}
					size={size === "large" ? 20 : size === "small" ? 15 : 18}
					color={labelColor}
				/>
			</View>
		)
	);

	const labelElement = (
		<Text
			numberOfLines={1}
			style={[
				styles.label,
				size === "large" && styles.labelLarge,
				size === "small" && styles.labelSmall,
				{ color: labelColor },
			]}
		>
			{label}
		</Text>
	);

	return (
		<>
			<Pressable
				hitSlop={size === "small" ? 10 : 4}
				accessibilityRole="button"
				accessibilityLabel={label}
				accessibilityState={{ disabled: inactive, busy }}
				{...(shortcut ? anchor : {})}
				{...props}
				disabled={inactive}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.base,
						styles[size],
						tone.rest,
						webTransition,
						!inactive && hovered && tone.hovered,
						!inactive && pressed && [tone.pressed, styles.pressed],
						disabled && !busy && styles.disabled,
					];
				}}
			>
				{iconPosition === "start" && iconElement}
				{labelElement}
				{iconPosition === "end" && iconElement}
				{shortcutHint && !busy && (
					<Text
						accessible={false}
						style={[
							styles.shortcutHint,
							variant === "primary" || variant === "danger"
								? styles.shortcutHintOnPrimary
								: styles.shortcutHintSecondary,
						]}
					>
						{shortcutHint}
					</Text>
				)}
			</Pressable>
			{tooltip}
		</>
	);
}

const TONES = {
	primary: StyleSheet.create({
		rest: { backgroundColor: colors.primary },
		hovered: { backgroundColor: colors.primaryHover },
		pressed: { backgroundColor: colors.primaryPressed },
	}),
	secondary: StyleSheet.create({
		rest: { backgroundColor: colors.controlFill },
		hovered: { backgroundColor: colors.controlFillHover },
		pressed: { backgroundColor: colors.controlFillPressed },
	}),
	danger: StyleSheet.create({
		rest: { backgroundColor: colors.danger },
		hovered: { backgroundColor: colors.dangerHover },
		pressed: { backgroundColor: colors.dangerPressed },
	}),
};

const MAT_TONE = StyleSheet.create({
	rest: {
		backgroundColor: colors.matSurface,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
	},
	hovered: { backgroundColor: colors.matSurfaceHover },
	pressed: { backgroundColor: colors.matSurfacePressed },
});

const styles = StyleSheet.create({
	base: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: space.xs,
		borderCurve: "continuous",
	},
	large: {
		height: 56,
		paddingHorizontal: 20,
		borderRadius: radii.medium,
	},
	medium: {
		height: 44,
		paddingHorizontal: 18,
		borderRadius: radii.medium,
	},
	small: {
		height: 32,
		paddingHorizontal: 12,
		borderRadius: radii.small,
	},
	pressed: {
		transform: [{ scale: 0.98 }],
	},
	disabled: {
		opacity: 0.4,
	},
	// Icons sit a touch low beside a label's capitals.
	icon: {
		marginTop: -1,
	},
	label: {
		...typography.bodyStrong,
	},
	labelLarge: {
		...typography.title,
	},
	labelSmall: {
		...typography.labelStrong,
	},
	shortcutHint: {
		...typography.numeral,
	},
	shortcutHintOnPrimary: {
		color: colors.onPrimary,
		opacity: 0.65,
	},
	shortcutHintSecondary: {
		color: colors.textSecondary,
	},
});
