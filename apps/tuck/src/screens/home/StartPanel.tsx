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

const PLUS_SIZE = 60;
// Room under the last project so the floating + doesn't cover it.
export const NEW_PROJECT_CLEARANCE = PLUS_SIZE + space.md * 2;

const PHOTO_LABEL = Platform.OS === "web" ? "Upload photo" : "Open photo";

/** The ways to start under 768 pt, in the sheet the floating + opens. */
export function StartSheet({
	busyAction,
	blocked,
	onClose,
	onChoosePhoto,
	onPaste,
	onEmptyCanvas,
}: {
	busyAction: HomeBusyAction;
	blocked: boolean;
	onClose: () => void;
	onChoosePhoto: () => void;
	onPaste: () => void;
	onEmptyCanvas: () => void;
}) {
	return (
		<BottomSheet title="New project" closeLabel="Close" onClose={onClose}>
			<View style={styles.sheetRows}>
				<SheetRow
					icon="images-outline"
					label={PHOTO_LABEL}
					busy={busyAction === "choose"}
					disabled={blocked}
					onPress={onChoosePhoto}
				/>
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

/** The floating + on a narrow screen when projects are listed. */
export function NewProjectButton({
	disabled,
	onPress,
}: {
	disabled: boolean;
	onPress: () => void;
}) {
	const { bottom } = useSafeAreaInsets();
	return (
		<Pressable
			disabled={disabled}
			onPress={onPress}
			accessibilityRole="button"
			accessibilityLabel="New project"
			accessibilityState={{ disabled }}
			style={(state) => {
				const { pressed, hovered } = interaction(state);
				return [
					styles.plus,
					{ bottom: space.md + bottom },
					webTransition,
					!disabled && hovered && styles.plusHovered,
					!disabled && pressed && styles.plusPressed,
					disabled && styles.disabled,
				];
			}}
		>
			<Ionicons name="add" size={28} color={colors.onPrimary} />
		</Pressable>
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
	plus: {
		position: "absolute",
		right: space.md,
		width: PLUS_SIZE,
		height: PLUS_SIZE,
		borderRadius: 18,
		borderCurve: "continuous",
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: colors.primary,
		boxShadow: floatingShadow,
	},
	plusHovered: {
		backgroundColor: colors.primaryHover,
	},
	plusPressed: {
		backgroundColor: colors.primaryPressed,
		transform: [{ scale: 0.96 }],
	},
});
