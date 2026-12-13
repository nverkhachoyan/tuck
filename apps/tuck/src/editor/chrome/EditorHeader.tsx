import { type ReactNode, useRef, useState } from "react";
import {
	Pressable,
	StyleSheet,
	type TextInputInstance,
	View,
} from "react-native";
import { MarkMenu, type MarkMenuRow } from "@/ui/controls/MarkMenu";
import { NameField } from "@/ui/controls/NameField";
import { ScreenHeader } from "@/ui/controls/ScreenHeader";
import { interaction } from "@/ui/interaction";
import { formatShortcut } from "@/ui/overlays/Tooltip";
import { Text } from "@/ui/Text";
import {
	colors,
	HEADER_HEIGHT,
	radii,
	space,
	typography,
	webTransition,
} from "@/ui/theme";
import { useWindowButtonsInset } from "@/ui/useWindowButtonsInset";
import type { EditorRename } from "../editorHost";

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
	const windowButtons = useWindowButtonsInset();
	if (!wide) {
		return (
			<ScreenHeader
				backLabel="Back to projects"
				onBack={onBack}
				action={children}
			/>
		);
	}
	const rows: MarkMenuRow[] = [
		{ icon: "grid-outline", label: "All projects", onPress: onBack },
	];
	if (onNewProject) {
		rows.push({ icon: "add", label: "New project", onPress: onNewProject });
	}
	if (rulers) {
		rows.push({
			icon: "resize-outline",
			label: rulers.shown ? "Hide rulers" : "Show rulers",
			shortcut: formatShortcut("shift+R"),
			onPress: rulers.toggle,
		});
	}
	if (onShortcuts) {
		rows.push({
			icon: "help-circle-outline",
			label: "Keyboard shortcuts",
			shortcut: "?",
			onPress: onShortcuts,
		});
	}
	if (onSettings) {
		rows.push({
			icon: "settings-outline",
			label: "Settings",
			onPress: onSettings,
		});
	}
	return (
		<View style={[styles.row, { paddingLeft: space.xs + windowButtons }]}>
			<MarkMenu rows={rows} />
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
		paddingRight: space.sm,
		backgroundColor: colors.background,
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: colors.border,
	},
	hovered: {
		backgroundColor: colors.hoverOverlay,
	},
	pressed: {
		backgroundColor: colors.pressedOverlay,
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
