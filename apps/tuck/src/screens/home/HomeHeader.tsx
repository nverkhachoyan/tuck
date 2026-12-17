import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import {
	Platform,
	Pressable,
	StyleSheet,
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

type HeaderSearch = {
	open: boolean;
	value: string;
	onChange: (value: string) => void;
	onOpen: () => void;
	onCancel: () => void;
};

type HeaderOptions = {
	sort: HomeSort;
	onSort: (sort: HomeSort) => void;
	view: HomeView;
	onView: (view: HomeView) => void;
};

export type HomeNewProjectActions = {
	disabled?: boolean;
	onChoosePhoto: () => void;
	onPaste: () => void;
	onEmptyCanvas: () => void;
};

const PHOTO_LABEL = Platform.OS === "web" ? "Upload photo" : "Open photo";

/** Home's header: Tuck mark menu, title, and wide + menu (or phone count, Search, Options, Settings). */
export function HomeHeader({
	count,
	search,
	options,
	newProject,
	showPlus = false,
	showSettings = false,
}: {
	count?: number;
	search?: HeaderSearch;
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
					{showPlus ? (
						<PlusMenuButton actions={newProject} />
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
									variant="header"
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

function PlusMenuButton({ actions }: { actions: HomeNewProjectActions }) {
	const anchorRef = useRef<ViewInstance>(null);
	const [open, setOpen] = useState(false);
	const { anchor, tooltip } = useTooltip("New project");
	const close = () => setOpen(false);
	const disabled = Boolean(actions.disabled);
	return (
		<>
			<Pressable
				{...anchor}
				ref={anchorRef}
				disabled={disabled}
				hitSlop={6}
				onPress={() => setOpen((current) => !current)}
				accessibilityRole="button"
				accessibilityLabel="New project"
				aria-expanded={open}
				aria-haspopup="menu"
				accessibilityState={{ expanded: open, disabled }}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.plus,
						webTransition,
						!disabled && (hovered || open) && styles.plusHovered,
						!disabled && pressed && styles.plusPressed,
						disabled && styles.plusDisabled,
					];
				}}
			>
				<Ionicons name="add" size={17} color={colors.onPrimary} />
				<Ionicons name="chevron-down" size={12} color={colors.onPrimary} />
			</Pressable>
			{!open && tooltip}
			<Popover
				anchor={anchorRef}
				open={open}
				onClose={close}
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
						onPress={() => {
							close();
							actions.onChoosePhoto();
						}}
					/>
					<MenuRow
						icon="clipboard-outline"
						label="From clipboard"
						shortcut={
							Platform.OS === "web" ? formatShortcut("mod+V") : undefined
						}
						onPress={() => {
							close();
							actions.onPaste();
						}}
					/>
					<MenuRow
						icon="square-outline"
						label="Empty canvas…"
						onPress={() => {
							close();
							actions.onEmptyCanvas();
						}}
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
	plus: {
		height: compactControls ? 30 : 34,
		paddingLeft: 9,
		paddingRight: 7,
		borderRadius: radii.small,
		borderCurve: "continuous",
		flexDirection: "row",
		alignItems: "center",
		gap: 2,
		backgroundColor: colors.primary,
	},
	plusHovered: {
		backgroundColor: colors.primaryHover,
	},
	plusPressed: {
		backgroundColor: colors.primaryPressed,
		transform: [{ scale: 0.98 }],
	},
	plusDisabled: {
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
