import Ionicons from "@expo/vector-icons/Ionicons";
import { type ReactNode, useRef, useState } from "react";
import {
	Pressable,
	StyleSheet,
	Text,
	type TextInputInstance,
	View,
	type ViewInstance,
} from "react-native";
import { Highlight } from "@/ui/controls/Highlight";
import { MenuList, MenuRow } from "@/ui/controls/Menu";
import { NameField } from "@/ui/controls/NameField";
import { ScreenHeader } from "@/ui/controls/ScreenHeader";
import { interaction } from "@/ui/interaction";
import { Popover } from "@/ui/overlays/Popover";
import { formatShortcut, useTooltip } from "@/ui/overlays/Tooltip";
import {
	colors,
	fonts,
	HEADER_HEIGHT,
	radii,
	space,
	typography,
	webTransition,
} from "@/ui/theme";
import type { EditorRename } from "../editorHost";

const MARK_SIZE = 26;

/**
 * The editor's header. Back and Export stay through every tool and while
 * typing: leaving keeps the changes, as the browser's own Back does. A wide
 * window's starts with the Tuck mark, whose menu leads back to the projects,
 * and the document's name, which `rename` makes editable; a phone's has a
 * back chevron.
 */
export function EditorHeader({
	wide,
	title,
	saved,
	rename,
	onBack,
	onNewProject,
	onShortcuts,
	onSettings,
	rulers,
	children,
}: {
	wide: boolean;
	title: string;
	saved: boolean;
	rename?: EditorRename;
	onBack: () => void;
	onNewProject?: () => void;
	onShortcuts?: () => void;
	onSettings?: () => void;
	rulers?: { shown: boolean; toggle: () => void };
	children: ReactNode;
}) {
	if (!wide) {
		return (
			<ScreenHeader
				backLabel="Back to projects"
				onBack={onBack}
				action={children}
			/>
		);
	}
	return (
		<View style={styles.row}>
			<MarkMenu
				onBack={onBack}
				onNewProject={onNewProject}
				onShortcuts={onShortcuts}
				onSettings={onSettings}
				rulers={rulers}
			/>
			<View style={styles.document}>
				<DocumentName title={title} rename={rename} />
				<Text style={styles.saved} numberOfLines={1}>
					{saved ? "Saved" : "Not saved"}
				</Text>
			</View>
			<View style={styles.spacer} />
			{children}
		</View>
	);
}

function MarkMenu({
	onBack,
	onNewProject,
	onShortcuts,
	onSettings,
	rulers,
}: {
	onBack: () => void;
	onNewProject?: () => void;
	onShortcuts?: () => void;
	onSettings?: () => void;
	rulers?: { shown: boolean; toggle: () => void };
}) {
	const anchorRef = useRef<ViewInstance>(null);
	const [open, setOpen] = useState(false);
	const { anchor, tooltip } = useTooltip("Menu");
	const close = () => setOpen(false);
	const choose = (action: () => void) => () => {
		close();
		action();
	};
	return (
		<>
			<Pressable
				{...anchor}
				ref={anchorRef}
				onPress={() => setOpen((current) => !current)}
				accessibilityRole="button"
				accessibilityLabel="Tuck menu"
				aria-expanded={open}
				accessibilityState={{ expanded: open }}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.brand,
						webTransition,
						(hovered || open) && styles.hovered,
						pressed && styles.pressed,
					];
				}}
			>
				<View style={styles.mark}>
					<Highlight style={styles.markSwipe} />
					<Text style={styles.markLetter}>T</Text>
				</View>
				<Ionicons name="chevron-down" size={14} color={colors.textSecondary} />
			</Pressable>
			{!open && tooltip}
			<Popover anchor={anchorRef} open={open} onClose={close} label="Menu">
				<MenuList>
					<MenuRow
						icon="grid-outline"
						label="All projects"
						onPress={choose(onBack)}
					/>
					{onNewProject && (
						<MenuRow
							icon="add"
							label="New project"
							onPress={choose(onNewProject)}
						/>
					)}
					{rulers && (
						<MenuRow
							icon="resize-outline"
							label={rulers.shown ? "Hide rulers" : "Show rulers"}
							shortcut={formatShortcut("shift+R")}
							onPress={choose(rulers.toggle)}
						/>
					)}
					{onShortcuts && (
						<MenuRow
							icon="help-circle-outline"
							label="Keyboard shortcuts"
							shortcut="?"
							onPress={choose(onShortcuts)}
						/>
					)}
					{onSettings && (
						<MenuRow
							icon="settings-outline"
							label="Settings"
							onPress={choose(onSettings)}
						/>
					)}
				</MenuList>
			</Popover>
		</>
	);
}

function DocumentName({
	title,
	rename,
}: {
	title: string;
	rename?: EditorRename;
}) {
	const inputRef = useRef<TextInputInstance>(null);
	const [editing, setEditing] = useState(false);
	if (!rename) {
		return (
			<Text style={styles.name} numberOfLines={1} accessibilityRole="header">
				{title}
			</Text>
		);
	}
	if (editing) {
		return (
			<NameField
				inputRef={inputRef}
				label={title}
				accessibilityLabel={`Project name, ${title}`}
				maxLength={rename.maxLength}
				normalize={rename.normalize}
				autoFocus
				style={styles.nameField}
				onRename={rename.apply}
				onDone={() => setEditing(false)}
			/>
		);
	}
	return (
		<Pressable
			onPress={() => setEditing(true)}
			accessibilityRole="button"
			accessibilityLabel={`${title}, rename`}
			style={(state) => {
				const { pressed, hovered } = interaction(state);
				return [
					styles.namePress,
					webTransition,
					hovered && styles.hovered,
					pressed && styles.pressed,
				];
			}}
		>
			<Text style={styles.name} numberOfLines={1} accessibilityRole="header">
				{title}
			</Text>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	row: {
		height: HEADER_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
		gap: space.xxs,
		paddingLeft: space.xs,
		paddingRight: space.sm,
		backgroundColor: colors.background,
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: colors.border,
	},
	brand: {
		height: 34,
		flexDirection: "row",
		alignItems: "center",
		gap: 2,
		paddingLeft: space.xxs,
		paddingRight: 6,
		borderRadius: radii.small,
	},
	hovered: {
		backgroundColor: colors.hoverOverlay,
	},
	pressed: {
		backgroundColor: colors.pressedOverlay,
	},
	mark: {
		width: MARK_SIZE,
		height: MARK_SIZE,
		alignItems: "center",
		justifyContent: "center",
	},
	markSwipe: {
		top: 3,
		bottom: 2,
		left: 2,
		right: 1,
	},
	markLetter: {
		fontFamily: fonts.display,
		fontSize: 18,
		lineHeight: 22,
		color: colors.onHighlight,
	},
	document: {
		flexShrink: 1,
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
		marginLeft: 6,
	},
	namePress: {
		flexShrink: 1,
		paddingHorizontal: space.xs,
		paddingVertical: 5,
		borderRadius: radii.small,
	},
	name: {
		...typography.bodyStrong,
		color: colors.textPrimary,
	},
	nameField: {
		minWidth: 220,
	},
	saved: {
		...typography.caption,
		color: colors.textSecondary,
	},
	spacer: {
		flex: 1,
	},
});
