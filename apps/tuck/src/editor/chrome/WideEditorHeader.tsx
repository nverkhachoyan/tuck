import { type ReactNode, useRef, useState } from "react";
import {
	Pressable,
	StyleSheet,
	type TextInputInstance,
	View,
} from "react-native";
import { MarkMenu } from "@/ui/controls/MarkMenu";
import type { MenuEntry } from "@/ui/controls/Menu";
import { NameField } from "@/ui/controls/NameField";
import { interaction } from "@/ui/interaction";
import { NEW_PROJECT_CHOICES } from "@/ui/newProjectChoices";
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
import type { ZoomTarget } from "../canvas/viewport/viewport";
import type { Size } from "../document/geometry";
import type { EditorHelp, EditorNewProject, EditorRename } from "../editorHost";
import { INSPECTOR_KEY, ZEN_SHORTCUT } from "../shortcuts";

/**
 * The wide editor's header: the Tuck mark menu, editable document name,
 * persistent dimensions readout, saved indicator, and header actions.
 */
export function WideEditorHeader({
	title,
	documentSize,
	saved,
	rename,
	onBack,
	newProject,
	onExport,
	onExportProject,
	onZoom,
	rulers,
	inspector,
	zen,
	onShortcuts,
	onSettings,
	help,
	children,
}: {
	title: string;
	documentSize: Size;
	saved: boolean;
	rename?: EditorRename;
	onBack: () => void;
	newProject?: EditorNewProject;
	onExport?: () => void;
	onExportProject?: () => void;
	onZoom?: (target: ZoomTarget) => void;
	rulers?: { shown: boolean; toggle: () => void };
	inspector?: { open: boolean; toggle: () => void };
	zen?: { active: boolean; toggle: () => void };
	onShortcuts?: () => void;
	onSettings?: () => void;
	help?: EditorHelp;
	children: ReactNode;
}) {
	const windowButtons = useWindowButtonsInset();
	const items: MenuEntry[] = [
		{ icon: "grid-outline", label: "All projects", onPress: onBack },
	];

	if (newProject || onExport || onExportProject) {
		items.push({ type: "divider" });
		if (newProject) {
			items.push({
				type: "submenu",
				icon: "add",
				label: "New project",
				items: [
					{ ...NEW_PROJECT_CHOICES.photo, onPress: newProject.photo },
					{ ...NEW_PROJECT_CHOICES.clipboard, onPress: newProject.clipboard },
					{ ...NEW_PROJECT_CHOICES.canvas, onPress: newProject.canvas },
					{ ...NEW_PROJECT_CHOICES.template, onPress: newProject.template },
					{
						...NEW_PROJECT_CHOICES.importProject,
						onPress: newProject.importProject,
					},
				],
			});
		}
		if (onExport) {
			items.push({
				icon: "share-outline",
				label: "Export…",
				shortcut: formatShortcut("mod+E"),
				onPress: onExport,
			});
		}
		if (onExportProject) {
			items.push({
				icon: "archive-outline",
				label: "Export .tuck…",
				onPress: onExportProject,
			});
		}
	}

	if (onZoom || rulers || inspector || zen) {
		const viewItems: MenuEntry[] = [];
		if (onZoom) {
			viewItems.push(
				{
					label: "Zoom in",
					shortcut: formatShortcut("mod+="),
					onPress: () => onZoom("in"),
				},
				{
					label: "Zoom out",
					shortcut: formatShortcut("mod+-"),
					onPress: () => onZoom("out"),
				},
				{
					label: "Zoom to fit",
					shortcut: formatShortcut("mod+0"),
					onPress: () => onZoom("fit"),
				},
				{
					label: "Zoom to 100%",
					shortcut: formatShortcut("shift+0"),
					onPress: () => onZoom("actual"),
				},
			);
		}
		if (onZoom && (rulers || inspector || zen)) {
			viewItems.push({ type: "divider" });
		}
		if (rulers) {
			viewItems.push({
				label: rulers.shown ? "Hide rulers" : "Show rulers",
				shortcut: formatShortcut("shift+R"),
				onPress: rulers.toggle,
			});
		}
		if (inspector) {
			viewItems.push({
				label: inspector.open ? "Hide inspector" : "Show inspector",
				shortcut: formatShortcut(INSPECTOR_KEY),
				onPress: inspector.toggle,
			});
		}
		if (zen) {
			viewItems.push({
				label: zen.active ? "Exit Zen mode" : "Zen mode",
				shortcut: formatShortcut(ZEN_SHORTCUT),
				onPress: zen.toggle,
			});
		}
		items.push(
			{ type: "divider" },
			{
				type: "submenu",
				icon: "eye-outline",
				label: "View",
				items: viewItems,
			},
		);
	}

	if (onShortcuts || onSettings || help) {
		items.push({ type: "divider" });
		if (onShortcuts) {
			items.push({
				icon: "keypad-outline",
				label: "Keyboard shortcuts",
				shortcut: formatShortcut("?"),
				onPress: onShortcuts,
			});
		}
		if (onSettings) {
			items.push({
				icon: "settings-outline",
				label: "Settings",
				onPress: onSettings,
			});
		}
		if (help) {
			items.push({
				type: "submenu",
				icon: "help-circle-outline",
				label: "Help",
				items: [
					{
						icon: "help-buoy-outline",
						label: "Support",
						onPress: help.support,
					},
					{
						icon: "shield-checkmark-outline",
						label: "Privacy",
						onPress: help.privacy,
					},
					{
						icon: "document-text-outline",
						label: "Licenses",
						onPress: help.licenses,
					},
				],
			});
		}
	}

	return (
		<View style={[styles.row, { paddingLeft: space.xs + windowButtons }]}>
			<MarkMenu items={items} />
			<View style={styles.document}>
				<DocumentName title={title} rename={rename} />
				<View
					style={styles.dimensions}
					accessibilityLabel={`${documentSize.width} by ${documentSize.height} pixels`}
				>
					<Text style={styles.dimensionsText} numberOfLines={1}>
						{documentSize.width} × {documentSize.height}
					</Text>
				</View>
				{!saved && (
					<Text style={styles.saved} numberOfLines={1}>
						Not saved
					</Text>
				)}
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
	dimensions: {
		flexShrink: 0,
		paddingHorizontal: space.xs,
		paddingVertical: 3,
		borderRadius: radii.small,
		backgroundColor: colors.controlFill,
	},
	dimensionsText: {
		...typography.numeral,
		color: colors.textSecondary,
	},
	saved: {
		...typography.caption,
		color: colors.textSecondary,
	},
	spacer: {
		flex: 1,
	},
});
