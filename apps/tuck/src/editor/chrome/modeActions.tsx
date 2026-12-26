import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import {
	type GestureResponderEvent,
	Pressable,
	StyleSheet,
	View,
} from "react-native";
import { Button } from "@/ui/controls/Button";
import { TextButton } from "@/ui/controls/TextButton";
import { interaction } from "@/ui/interaction";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { colors, compactControls, space, webTransition } from "@/ui/theme";
import { QueuedPress } from "./QueuedPress";

const BUTTON_SIZE = compactControls ? 36 : 44;
const BUTTON_ICON_SIZE = compactControls ? 24 : 28;
const BAR_BUTTON_SIZE = compactControls ? 32 : 36;
const BAR_ICON_SIZE = 20;
const DOCK_BUTTON_SLOP = { dock: 8, bar: 6 };

export type ModeActionProps = {
	onReset?: () => void;
	onCancel?: () => void;
	cancelShortcut?: string;
	onDone?: () => void;
	// What Done does, for its tooltip and screen readers, when it's more.
	doneLabel?: string;
	doneShortcut?: string;
	doneVariant?: "primary" | "secondary";
	// Drawn in the header's bar in place of a `doneLabel` word.
	doneIcon?: DockIconName;
	// Deletes the layer the open tool just drew, named by `deleteLabel`.
	onDelete?: () => void;
	deleteLabel?: string;
};

/**
 * Cancel, when the mode has one, Done, and Delete while the open tool's own
 * layer is selected. The dock's footer puts them at its ends; the wide
 * editor's context bar groups them. The labels, shortcuts, and which of them
 * show live here, so the two layouts can't disagree.
 */
export function ModeActions(props: ModeActionProps) {
	const { cancel, done, remove } = modeActionButtons(props, "bar");
	return (
		<View style={styles.modeActions}>
			{remove}
			{props.onReset && <TextButton label="Reset" onPress={props.onReset} />}
			{cancel}
			{done}
		</View>
	);
}

export function modeActionButtons(
	{
		onCancel,
		cancelShortcut,
		onDone,
		doneLabel = "Done",
		doneShortcut,
		doneVariant,
		doneIcon,
		onDelete,
		deleteLabel = "Delete",
	}: ModeActionProps,
	place: "dock" | "bar",
) {
	const isDoneWord = !doneLabel || doneLabel === "Done";
	const doneGlyph: DockIconName | undefined = isDoneWord
		? "checkmark-outline"
		: place === "bar"
			? doneIcon
			: undefined;
	return {
		// Done is a word with no glyph or fill around it.
		doneIsText: doneVariant !== "primary" && !doneGlyph,
		remove: onDelete ? (
			<QueuedPress hitSlop={DOCK_BUTTON_SLOP[place]} onPress={onDelete}>
				{(press) => (
					<DockButton
						icon="trash-outline"
						label={deleteLabel}
						shortcut="Delete"
						place={place}
						danger
						onPress={press}
					/>
				)}
			</QueuedPress>
		) : null,
		cancel: onCancel ? (
			<DockButton
				icon="close-outline"
				label="Cancel"
				shortcut={cancelShortcut}
				place={place}
				onPress={onCancel}
			/>
		) : null,
		done: onDone ? (
			doneVariant === "primary" ? (
				<Button
					size="small"
					variant="primary"
					label={doneLabel}
					icon="checkmark-outline"
					iconPosition="end"
					shortcut={doneShortcut}
					onPress={onDone}
				/>
			) : doneGlyph ? (
				<DockButton
					icon={doneGlyph}
					label={doneLabel}
					shortcut={doneShortcut}
					place={place}
					onPress={onDone}
				/>
			) : (
				<TextButton
					label={doneLabel}
					shortcut={doneShortcut}
					onPress={onDone}
				/>
			)
		) : null,
	};
}

type DockIconName = ComponentProps<typeof Ionicons>["name"];

/**
 * A glyph at one end of the footer or in the header's context bar, with no
 * fill: the ends are where a mode's Done and Cancel always are, so their
 * place names them. Delete, beside Cancel, is in the danger color.
 */
function DockButton({
	icon,
	label,
	shortcut,
	place,
	danger = false,
	onPress,
}: {
	icon: DockIconName;
	label: string;
	shortcut?: string;
	place: "dock" | "bar";
	danger?: boolean;
	onPress: (event: GestureResponderEvent) => void;
}) {
	const { anchor, tooltip } = useTooltip(label, shortcut);
	const inBar = place === "bar";
	return (
		<>
			<Pressable
				{...anchor}
				hitSlop={DOCK_BUTTON_SLOP[place]}
				onPress={onPress}
				accessibilityRole="button"
				accessibilityLabel={label}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						inBar ? styles.barButton : styles.button,
						webTransition,
						hovered && styles.hovered,
						pressed && styles.pressed,
					];
				}}
			>
				<Ionicons
					name={icon}
					size={inBar ? BAR_ICON_SIZE : BUTTON_ICON_SIZE}
					color={danger ? colors.danger : colors.textPrimary}
				/>
			</Pressable>
			{tooltip}
		</>
	);
}

const styles = StyleSheet.create({
	modeActions: {
		flexDirection: "row",
		alignItems: "center",
		flexShrink: 0,
		gap: 6,
		marginLeft: space.xs,
	},
	button: {
		width: BUTTON_SIZE,
		height: BUTTON_SIZE,
		borderRadius: BUTTON_SIZE / 2,
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
	},
	barButton: {
		width: BAR_BUTTON_SIZE,
		height: BAR_BUTTON_SIZE,
		borderRadius: BAR_BUTTON_SIZE / 2,
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
	},
	hovered: {
		backgroundColor: colors.hoverOverlay,
	},
	pressed: {
		backgroundColor: colors.pressedOverlay,
		transform: [{ scale: 0.92 }],
	},
});
