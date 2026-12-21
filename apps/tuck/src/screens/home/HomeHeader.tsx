import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { type RefObject, useRef, useState } from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	StyleSheet,
	type TextInputInstance,
	View,
	type ViewInstance,
} from "react-native";
import { IconButton } from "@/ui/controls/IconButton";
import { MarkMenu } from "@/ui/controls/MarkMenu";
import { type MenuEntry, MenuList, MenuRow } from "@/ui/controls/Menu";
import { interaction } from "@/ui/interaction";
import { Popover } from "@/ui/overlays/Popover";
import { formatShortcut, useTooltip } from "@/ui/overlays/Tooltip";
import { Text } from "@/ui/Text";
import {
	colors,
	compactControls,
	HEADER_HEIGHT,
	NUMERAL_FAMILY,
	radii,
	space,
	typography,
	webTransition,
} from "@/ui/theme";
import { useFontReady } from "@/ui/useFontReady";
import { useWindowButtonsInset } from "@/ui/useWindowButtonsInset";
import { OptionsMenu, SearchField } from "./ProjectsBar";
import type { HomeSort, HomeView } from "./projectGrid";
import type { HomeBusyAction } from "./useHomeProjects";

type HeaderSearch = {
	open: boolean;
	value: string;
	onChange: (value: string) => void;
	onOpen: () => void;
	onCancel: () => void;
};

type HeaderInlineSearch = {
	value: string;
	onChange: (value: string) => void;
	inputRef?: RefObject<TextInputInstance | null>;
};

type HeaderOptions = {
	sort: HomeSort;
	onSort: (sort: HomeSort) => void;
	view: HomeView;
	onView: (view: HomeView) => void;
};

export type HomeNewProjectActions = {
	busyAction?: HomeBusyAction;
	disabled?: boolean;
	onChoosePhoto: () => void;
	onPaste: () => void;
	onEmptyCanvas: () => void;
	onFromTemplate: () => void;
	onImportProject: () => void;
};

const PHOTO_LABEL = Platform.OS === "web" ? "Upload photo" : "Open photo";
const SPLIT_HEIGHT = compactControls ? 30 : 34;

/**
 * Home's header: Tuck mark menu, `Projects` + count badge, and either wide inline
 * search + 1-click split photo CTA, or phone Search, Options, and Settings.
 */
export function HomeHeader({
	count,
	search,
	inlineSearch,
	options,
	newProject,
	showPlus = false,
	showSettings = false,
}: {
	count?: number;
	search?: HeaderSearch;
	inlineSearch?: HeaderInlineSearch;
	options?: HeaderOptions;
	newProject: HomeNewProjectActions;
	showPlus?: boolean;
	showSettings?: boolean;
}) {
	const router = useRouter();
	const windowButtons = useWindowButtonsInset();
	const numeralsReady = useFontReady(NUMERAL_FAMILY);
	const newItems: MenuEntry[] = [
		{
			icon: "images-outline",
			label: PHOTO_LABEL,
			shortcut: Platform.OS === "web" ? formatShortcut("mod+O") : undefined,
			disabled: newProject.disabled,
			onPress: newProject.onChoosePhoto,
		},
		{
			icon: "clipboard-outline",
			label: "From clipboard",
			shortcut: Platform.OS === "web" ? formatShortcut("mod+V") : undefined,
			disabled: newProject.disabled,
			onPress: newProject.onPaste,
		},
		{
			icon: "square-outline",
			label: "Empty canvas…",
			disabled: newProject.disabled,
			onPress: newProject.onEmptyCanvas,
		},
		{
			icon: "layers-outline",
			label: "From template…",
			disabled: newProject.disabled,
			onPress: newProject.onFromTemplate,
		},
		{
			icon: "archive-outline",
			label: "Import .tuck…",
			disabled: newProject.disabled,
			onPress: newProject.onImportProject,
		},
	];
	const menuItems: MenuEntry[] = [
		{
			type: "submenu",
			icon: "add",
			label: "New project",
			items: newItems,
		},
		{ type: "divider" },
		{
			icon: "settings-outline",
			label: "Settings",
			onPress: () => router.push("/settings"),
		},
		{
			type: "submenu",
			icon: "help-circle-outline",
			label: "Help",
			items: [
				{
					icon: "help-buoy-outline",
					label: "Support",
					onPress: () => router.push("/support"),
				},
				{
					icon: "shield-checkmark-outline",
					label: "Privacy",
					onPress: () => router.push("/privacy"),
				},
				{
					icon: "document-text-outline",
					label: "Licenses",
					onPress: () => router.push("/licenses"),
				},
			],
		},
	];
	return (
		<View style={[styles.header, { paddingLeft: space.xs + windowButtons }]}>
			<MarkMenu items={menuItems} />
			{search?.open ? (
				<>
					<SearchField
						value={search.value}
						onChange={search.onChange}
						autoFocus
						style={styles.search}
					/>
					<Pressable
						hitSlop={8}
						onPress={search.onCancel}
						accessibilityRole="button"
						style={styles.cancel}
					>
						<Text style={styles.cancelLabel}>Cancel</Text>
					</Pressable>
				</>
			) : (
				<>
					<View style={styles.titleGroup}>
						<Text
							style={styles.title}
							numberOfLines={1}
							accessibilityRole="header"
						>
							Projects
						</Text>
						{count !== undefined && count > 0 && (
							<View
								style={styles.countBadge}
								accessible
								accessibilityLabel={`${count} ${count === 1 ? "project" : "projects"}`}
							>
								<Text key={String(numeralsReady)} style={styles.countText}>
									{count}
								</Text>
							</View>
						)}
					</View>
					<View style={styles.spacer} />
					{showPlus || inlineSearch ? (
						<View style={styles.wideActions}>
							{inlineSearch && (
								<SearchField
									value={inlineSearch.value}
									onChange={inlineSearch.onChange}
									inputRef={inlineSearch.inputRef}
									shortcutHint={
										Platform.OS === "web" ? formatShortcut("mod+K") : undefined
									}
									style={styles.inlineSearch}
								/>
							)}
							{showPlus && <SplitNewProjectButton actions={newProject} />}
						</View>
					) : search || options || showSettings ? (
						<View style={styles.actions}>
							{search && (
								<IconButton
									icon="search"
									label="Search projects"
									onPress={search.onOpen}
								/>
							)}
							{options && (
								<OptionsMenu
									sort={options.sort}
									onSort={options.onSort}
									view={options.view}
									onView={options.onView}
								/>
							)}
							{showSettings && (
								<IconButton
									icon="settings-outline"
									label="Settings"
									onPress={() => router.push("/settings")}
								/>
							)}
						</View>
					) : null}
				</>
			)}
		</View>
	);
}

function SplitNewProjectButton({
	actions,
}: {
	actions: HomeNewProjectActions;
}) {
	const anchorRef = useRef<ViewInstance>(null);
	const afterPopover = useRef<(() => void) | null>(null);
	const [open, setOpen] = useState(false);
	const primaryTip = useTooltip(PHOTO_LABEL, "mod+O");
	const moreTip = useTooltip("More ways to start");
	const disabled = Boolean(actions.disabled);
	const choosing = actions.busyAction === "choose";

	const runFromMenu = (action: () => void) => {
		setOpen(false);
		// Wait for iOS Popover Modal dismissal before presenting a picker, alert, or dialog.
		if (Platform.OS === "ios") afterPopover.current = action;
		else action();
	};

	return (
		<>
			<View
				ref={anchorRef}
				style={[styles.split, disabled && !choosing && styles.splitDisabled]}
			>
				<Pressable
					{...primaryTip.anchor}
					disabled={disabled}
					hitSlop={{ top: 6, bottom: 6, left: 4, right: 0 }}
					onPress={actions.onChoosePhoto}
					accessibilityRole="button"
					accessibilityLabel={PHOTO_LABEL}
					accessibilityState={{ disabled, busy: choosing }}
					style={(state) => {
						const { pressed, hovered } = interaction(state);
						return [
							styles.splitMain,
							webTransition,
							!disabled && hovered && styles.splitHovered,
							!disabled && pressed && styles.splitPressed,
						];
					}}
				>
					{choosing ? (
						<ActivityIndicator size="small" color={colors.onPrimary} />
					) : (
						<Ionicons name="add" size={16} color={colors.onPrimary} />
					)}
					<Text numberOfLines={1} style={styles.splitLabel}>
						{PHOTO_LABEL}
					</Text>
				</Pressable>
				<View style={styles.splitDivider} />
				<Pressable
					{...moreTip.anchor}
					disabled={disabled}
					hitSlop={{ top: 6, bottom: 6, left: 0, right: 6 }}
					onPress={() => setOpen((current) => !current)}
					accessibilityRole="button"
					accessibilityLabel="More ways to start"
					aria-expanded={open}
					aria-haspopup="menu"
					accessibilityState={{ expanded: open, disabled }}
					style={(state) => {
						const { pressed, hovered } = interaction(state);
						return [
							styles.splitMore,
							webTransition,
							!disabled && (hovered || open) && styles.splitHovered,
							!disabled && pressed && styles.splitPressed,
						];
					}}
				>
					<Ionicons name="chevron-down" size={13} color={colors.onPrimary} />
				</Pressable>
			</View>
			{primaryTip.tooltip}
			{!open && moreTip.tooltip}
			<Popover
				anchor={anchorRef}
				open={open}
				onClose={() => setOpen(false)}
				onDismiss={() => {
					const action = afterPopover.current;
					afterPopover.current = null;
					action?.();
				}}
				label="New project"
				padding="compact"
			>
				<MenuList>
					<MenuRow
						icon="images-outline"
						label={PHOTO_LABEL}
						shortcut={
							Platform.OS === "web" ? formatShortcut("mod+O") : undefined
						}
						onPress={() => runFromMenu(actions.onChoosePhoto)}
					/>
					<MenuRow
						icon="clipboard-outline"
						label="From clipboard"
						shortcut={
							Platform.OS === "web" ? formatShortcut("mod+V") : undefined
						}
						onPress={() => runFromMenu(actions.onPaste)}
					/>
					<MenuRow
						icon="square-outline"
						label="Empty canvas…"
						onPress={() => runFromMenu(actions.onEmptyCanvas)}
					/>
					<MenuRow
						icon="layers-outline"
						label="From template…"
						onPress={() => runFromMenu(actions.onFromTemplate)}
					/>
					<MenuRow
						icon="archive-outline"
						label="Import .tuck…"
						onPress={() => runFromMenu(actions.onImportProject)}
					/>
				</MenuList>
			</Popover>
		</>
	);
}

const styles = StyleSheet.create({
	header: {
		height: HEADER_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
		gap: space.xxs,
		paddingRight: space.sm,
		backgroundColor: colors.background,
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: colors.border,
	},
	titleGroup: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
		flexShrink: 1,
		marginLeft: 6,
	},
	title: {
		...typography.bodyStrong,
		color: colors.textPrimary,
		flexShrink: 1,
	},
	countBadge: {
		minWidth: 22,
		height: 20,
		paddingHorizontal: 6,
		borderRadius: radii.small,
		borderCurve: "continuous",
		backgroundColor: colors.controlFill,
		alignItems: "center",
		justifyContent: "center",
	},
	countText: {
		...typography.numeral,
		color: colors.textSecondary,
	},
	spacer: {
		flex: 1,
	},
	actions: {
		flexDirection: "row",
		alignItems: "center",
		gap: 20,
		paddingHorizontal: 6,
	},
	wideActions: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
		flexShrink: 1,
	},
	inlineSearch: {
		height: SPLIT_HEIGHT,
	},
	split: {
		height: SPLIT_HEIGHT,
		borderRadius: radii.small,
		borderCurve: "continuous",
		flexDirection: "row",
		alignItems: "center",
		backgroundColor: colors.primary,
		flexShrink: 0,
	},
	splitMain: {
		height: SPLIT_HEIGHT,
		paddingLeft: 9,
		paddingRight: 10,
		borderTopLeftRadius: radii.small,
		borderBottomLeftRadius: radii.small,
		borderCurve: "continuous",
		flexDirection: "row",
		alignItems: "center",
		gap: 5,
	},
	splitLabel: {
		...typography.labelStrong,
		color: colors.onPrimary,
	},
	splitDivider: {
		width: StyleSheet.hairlineWidth,
		height: compactControls ? 16 : 18,
		backgroundColor: colors.onPrimary,
		opacity: 0.22,
	},
	splitMore: {
		width: compactControls ? 26 : 30,
		height: SPLIT_HEIGHT,
		borderTopRightRadius: radii.small,
		borderBottomRightRadius: radii.small,
		borderCurve: "continuous",
		alignItems: "center",
		justifyContent: "center",
	},
	splitHovered: {
		backgroundColor: colors.primaryHover,
	},
	splitPressed: {
		backgroundColor: colors.primaryPressed,
		transform: [{ scale: 0.98 }],
	},
	splitDisabled: {
		opacity: 0.4,
	},
	search: {
		flex: 1,
		width: "auto",
		height: 36,
		marginLeft: space.xxs,
	},
	cancel: {
		paddingHorizontal: space.xs,
		paddingVertical: space.xs,
	},
	cancelLabel: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
});
