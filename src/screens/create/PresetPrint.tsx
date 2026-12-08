import {
	ActivityIndicator,
	Pressable,
	StyleSheet,
	Text,
	View,
} from "react-native";
import { CheckerFill } from "@/ui/color/CheckerFill";
import { interaction } from "@/ui/interaction";
import {
	CHECKER_CELL,
	colorScheme,
	colors,
	space,
	typography,
	webTransition,
} from "@/ui/theme";
import type { Preset } from "./canvasSize";

const PREVIEW_PHONE = 120;
const PREVIEW_SPREAD = 136;
const nightPrint = colorScheme === "dark";

/**
 * A canvas preset laid directly on the light table as a print, with its name,
 * dimensions, and ratio underneath, matching Home's project prints.
 */
export function PresetPrint({
	preset,
	background,
	disabled,
	creating,
	spread,
	onPress,
}: {
	preset: Preset;
	background: string | null;
	disabled: boolean;
	creating: boolean;
	spread: boolean;
	onPress: () => void;
}) {
	const { name, ratio, width, height } = preset;
	const stageSize = spread ? PREVIEW_SPREAD : PREVIEW_PHONE;
	const scale = stageSize / Math.max(width, height);
	const size = {
		width: Math.round(width * scale),
		height: Math.round(height * scale),
	};
	return (
		<Pressable
			disabled={disabled}
			onPress={onPress}
			accessibilityRole="button"
			accessibilityLabel={`${name}, ${width} by ${height}, ${ratio}`}
			accessibilityState={{ disabled, busy: creating }}
			style={[styles.preset, spread ? styles.presetSpread : styles.presetPhone]}
		>
			{(state) => {
				const { pressed, hovered } = interaction(state);
				return (
					<>
						<View style={[styles.previewStage, { height: stageSize }]}>
							<View
								style={[
									styles.print,
									size,
									background !== null && { backgroundColor: background },
									background === null && styles.printTransparent,
									nightPrint && styles.printNight,
									webTransition,
									hovered && !disabled && styles.printLifted,
									(pressed || creating) && styles.printPressed,
								]}
							>
								{background === null && (
									<CheckerFill {...size} cell={CHECKER_CELL} />
								)}
								{creating && (
									<View style={styles.creatingOverlay}>
										<View style={styles.creatingBadge}>
											<ActivityIndicator
												size="small"
												color={colors.textPrimary}
											/>
										</View>
									</View>
								)}
							</View>
						</View>
						<View style={styles.caption}>
							<Text style={styles.presetName} numberOfLines={1}>
								{name}
							</Text>
							<Text style={styles.presetMeta} numberOfLines={1}>
								{width} × {height} · {ratio}
							</Text>
						</View>
					</>
				);
			}}
		</Pressable>
	);
}

const styles = StyleSheet.create({
	preset: {
		alignItems: "center",
		gap: space.xs,
		paddingVertical: space.xxs,
	},
	presetPhone: {
		flexBasis: "44%",
		flexGrow: 1,
	},
	presetSpread: {
		flex: 1,
	},
	previewStage: {
		width: "100%",
		alignItems: "center",
		justifyContent: "center",
	},
	// Photo-paper corners and dual print shadows, matching `ProjectList`.
	print: {
		borderRadius: 3,
		overflow: "hidden",
		backgroundColor: colors.surface,
		boxShadow: `0 1px 1.5px ${colors.shadow}, 0 8px 18px -6px ${colors.shadow}`,
	},
	printTransparent: {
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.borderStrong,
	},
	printNight: {
		borderWidth: 1,
		borderColor: colors.borderStrong,
	},
	printLifted: {
		transform: [{ translateY: -2 }],
		boxShadow: `0 2px 3px ${colors.shadow}, 0 12px 22px -6px ${colors.shadow}`,
	},
	printPressed: {
		opacity: 0.8,
		transform: [{ scale: 0.98 }],
	},
	creatingOverlay: {
		...StyleSheet.absoluteFill,
		alignItems: "center",
		justifyContent: "center",
	},
	creatingBadge: {
		width: 32,
		height: 32,
		borderRadius: 16,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: colors.surface,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.borderStrong,
	},
	caption: {
		alignItems: "center",
		gap: 2,
	},
	presetName: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	presetMeta: {
		...typography.caption,
		fontVariant: ["tabular-nums"],
		color: colors.textSecondary,
	},
});
