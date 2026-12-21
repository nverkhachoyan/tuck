import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	StyleSheet,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { interaction } from "@/ui/interaction";
import { BottomSheet } from "@/ui/overlays/BottomSheet";
import { Text } from "@/ui/Text";
import {
	colors,
	floatingShadow,
	radii,
	space,
	typography,
	webTransition,
} from "@/ui/theme";
import type { HomeBusyAction } from "./useHomeProjects";

const PILL_HEIGHT = 48;
// Room under the last project so the floating Open photo pill doesn't cover it.
export const NEW_PROJECT_CLEARANCE = PILL_HEIGHT + space.md * 2;

const PHOTO_LABEL = Platform.OS === "web" ? "Upload photo" : "Open photo";

/** Secondary start actions under 744 pt, in the sheet opened from the split pill's chevron. */
export function StartSheet({
	busyAction,
	blocked,
	onClose,
	onPaste,
	onEmptyCanvas,
	onFromTemplate,
	onImportProject,
}: {
	busyAction: HomeBusyAction;
	blocked: boolean;
	onClose: () => void;
	onPaste: () => void;
	onEmptyCanvas: () => void;
	onFromTemplate: () => void;
	onImportProject: () => void;
}) {
	return (
		<BottomSheet title="New project" closeLabel="Close" onClose={onClose}>
			<View style={styles.sheetRows}>
				<SheetRow
					icon="clipboard-outline"
					label="From clipboard"
					busy={busyAction === "paste"}
					disabled={blocked}
					onPress={onPaste}
				/>
				<SheetRow
					icon="square-outline"
					label="Empty canvas…"
					disabled={blocked}
					onPress={onEmptyCanvas}
				/>
				<SheetRow
					icon="layers-outline"
					label="From template…"
					disabled={blocked}
					onPress={onFromTemplate}
				/>
				<SheetRow
					icon="archive-outline"
					label="Import .tuck…"
					busy={busyAction === "import"}
					disabled={blocked}
					onPress={onImportProject}
				/>
			</View>
		</BottomSheet>
	);
}

function SheetRow({
	icon,
	label,
	busy = false,
	disabled = false,
	onPress,
}: {
	icon: ComponentProps<typeof Ionicons>["name"];
	label: string;
	busy?: boolean;
	disabled?: boolean;
	onPress: () => void;
}) {
	const inactive = disabled || busy;
	return (
		<Pressable
			disabled={inactive}
			onPress={onPress}
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityState={{ disabled: inactive, busy }}
			style={(state) => {
				const { pressed, hovered } = interaction(state);
				return [
					styles.row,
					webTransition,
					!inactive && hovered && styles.rowHovered,
					!inactive && pressed && styles.rowPressed,
					disabled && !busy && styles.disabled,
				];
			}}
		>
			{busy ? (
				<ActivityIndicator size="small" color={colors.textPrimary} />
			) : (
				<Ionicons name={icon} size={18} color={colors.textPrimary} />
			)}
			<Text style={styles.rowLabel}>{label}</Text>
		</Pressable>
	);
}

/** The floating split Open photo pill on a narrow screen when projects are listed. */
export function NewProjectButton({
	busyAction,
	disabled,
	onChoosePhoto,
	onOpenMore,
}: {
	busyAction: HomeBusyAction;
	disabled: boolean;
	onChoosePhoto: () => void;
	onOpenMore: () => void;
}) {
	const { bottom } = useSafeAreaInsets();
	const choosing = busyAction === "choose";
	return (
		<View
			pointerEvents="box-none"
			style={[styles.pillHost, { bottom: space.md + bottom }]}
		>
			<View style={[styles.pill, disabled && !choosing && styles.disabled]}>
				<Pressable
					disabled={disabled}
					onPress={onChoosePhoto}
					accessibilityRole="button"
					accessibilityLabel={PHOTO_LABEL}
					accessibilityState={{ disabled, busy: choosing }}
					style={(state) => {
						const { pressed, hovered } = interaction(state);
						return [
							styles.pillMain,
							webTransition,
							!disabled && hovered && styles.pillHovered,
							!disabled && pressed && styles.pillPressed,
						];
					}}
				>
					{choosing ? (
						<ActivityIndicator size="small" color={colors.onPrimary} />
					) : (
						<Ionicons name="add" size={20} color={colors.onPrimary} />
					)}
					<Text numberOfLines={1} style={styles.pillLabel}>
						{PHOTO_LABEL}
					</Text>
				</Pressable>
				<View style={styles.pillDivider} />
				<Pressable
					disabled={disabled}
					onPress={onOpenMore}
					accessibilityRole="button"
					accessibilityLabel="More ways to start"
					aria-haspopup="menu"
					accessibilityState={{ disabled }}
					style={(state) => {
						const { pressed, hovered } = interaction(state);
						return [
							styles.pillMore,
							webTransition,
							!disabled && hovered && styles.pillHovered,
							!disabled && pressed && styles.pillPressed,
						];
					}}
				>
					<Ionicons name="chevron-down" size={18} color={colors.onPrimary} />
				</Pressable>
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	sheetRows: {
		paddingHorizontal: space.sm,
		paddingVertical: space.xs,
		gap: 2,
	},
	row: {
		height: 46,
		paddingHorizontal: space.sm,
		borderRadius: radii.small,
		flexDirection: "row",
		alignItems: "center",
		gap: space.sm,
	},
	rowHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	rowPressed: {
		backgroundColor: colors.pressedOverlay,
	},
	rowLabel: {
		...typography.bodyStrong,
		color: colors.textPrimary,
	},
	disabled: {
		opacity: 0.4,
	},
	pillHost: {
		position: "absolute",
		left: space.md,
		right: space.md,
		alignItems: "center",
	},
	pill: {
		height: PILL_HEIGHT,
		maxWidth: "100%",
		flexDirection: "row",
		alignItems: "center",
		borderRadius: PILL_HEIGHT / 2,
		borderCurve: "continuous",
		backgroundColor: colors.primary,
		boxShadow: floatingShadow,
	},
	pillMain: {
		height: PILL_HEIGHT,
		flexShrink: 1,
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
		paddingLeft: 18,
		paddingRight: 14,
		borderTopLeftRadius: PILL_HEIGHT / 2,
		borderBottomLeftRadius: PILL_HEIGHT / 2,
		borderCurve: "continuous",
	},
	pillLabel: {
		...typography.bodyStrong,
		color: colors.onPrimary,
		flexShrink: 1,
	},
	pillDivider: {
		width: StyleSheet.hairlineWidth,
		height: 22,
		backgroundColor: colors.onPrimary,
		opacity: 0.22,
	},
	pillMore: {
		width: 44,
		height: PILL_HEIGHT,
		alignItems: "center",
		justifyContent: "center",
		borderTopRightRadius: PILL_HEIGHT / 2,
		borderBottomRightRadius: PILL_HEIGHT / 2,
		borderCurve: "continuous",
	},
	pillHovered: {
		backgroundColor: colors.primaryHover,
	},
	pillPressed: {
		backgroundColor: colors.primaryPressed,
		transform: [{ scale: 0.98 }],
	},
});
