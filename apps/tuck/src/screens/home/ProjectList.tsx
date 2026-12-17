import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps, RefObject } from "react";
import { useEffect, useRef, useState } from "react";
import {
	type LayoutChangeEvent,
	Platform,
	Pressable,
	ScrollView,
	type ScrollViewInstance,
	StyleSheet,
	View,
	type ViewInstance,
} from "react-native";
import type { ProjectSummary } from "@/projects/projectFile";
import { MenuList, MenuRow } from "@/ui/controls/Menu";
import { interaction } from "@/ui/interaction";
import { BottomSheet } from "@/ui/overlays/BottomSheet";
import { Popover } from "@/ui/overlays/Popover";
import { formatShortcut } from "@/ui/overlays/Tooltip";
import { Text } from "@/ui/Text";
import {
	colors,
	compactControls,
	radii,
	space,
	typography,
	webTransition,
} from "@/ui/theme";
import { HomeSheet } from "./NewCanvas";
import { ProjectCard, ProjectRow } from "./ProjectCard";
import {
	displayLabel,
	GRID_GAP,
	GRID_PADDING,
	gridLayout,
	type HomeView,
	masonryCardWidth,
	masonryColumns,
	printHeight,
} from "./projectGrid";
import { useHomeShortcuts } from "./useHomeShortcuts";

type ContextMenuState = {
	project: ProjectSummary;
	x: number;
	y: number;
	returnTo: RefObject<ViewInstance | null>;
};

type ProjectListProps = {
	projects: ProjectSummary[];
	wide: boolean;
	disabled: boolean;
	// Off whenever Home isn't in front: a card can keep DOM focus under the editor.
	keysEnabled: boolean;
	openingProjectId: string | null;
	scrollTopKey: number;
	bottomInset?: number;
	view: HomeView;
	selecting: boolean;
	selectedIds: readonly string[];
	onOpen: (id: string) => void;
	onRename: (id: string, name: string) => void;
	onDuplicate: (id: string) => void;
	onDelete: (id: string) => void;
	onToggleSelect: (id: string) => void;
	onRangeSelect: (id: string, additive: boolean) => void;
	onEnterSelect: (id: string) => void;
	onDeleteSelected: () => void;
	onRenamingChange?: (renaming: boolean) => void;
};

/**
 * The saved projects as prints on the table, each with its name and when it
 * was last changed, which open them.
 * - Long-pressing (or tapping ⋯ on touch, right-clicking on web) offers Select,
 *   Rename, Duplicate, and Delete.
 * - Under 768 pt, grid prints render at natural aspect ratios in a 2-column masonry.
 * - On the web, hovering or tabbing to a card reveals a ⋯ button with the same menu,
 *   and F2, ⌘D, and ⌫ act on the focused card.
 * - Rename edits that card's name inline; on the web a double-click on the name does too.
 */
export function ProjectList({
	projects,
	wide,
	disabled,
	keysEnabled,
	openingProjectId,
	scrollTopKey,
	bottomInset = 0,
	view,
	selecting,
	selectedIds,
	onOpen,
	onRename,
	onDuplicate,
	onDelete,
	onToggleSelect,
	onRangeSelect,
	onEnterSelect,
	onDeleteSelected,
	onRenamingChange,
}: ProjectListProps) {
	const scrollRef = useRef<ScrollViewInstance>(null);
	const [width, setWidth] = useState(0);
	const [renamingId, setRenamingId] = useState<string | null>(null);
	const [focusedId, setFocusedId] = useState<string | null>(null);
	const [menu, setMenu] = useState<ContextMenuState | null>(null);
	const [actionSheet, setActionSheet] = useState<ProjectSummary | null>(null);
	const menuAnchorRef = useRef<ViewInstance | null>(null);
	const skipMenuRestoreRef = useRef(false);
	const afterSheet = useRef<(() => void) | null>(null);

	useEffect(() => {
		if (scrollTopKey > 0) {
			scrollRef.current?.scrollTo({ y: 0, animated: true });
		}
	}, [scrollTopKey]);

	useEffect(() => {
		if (renamingId === null) return;
		onRenamingChange?.(true);
		return () => onRenamingChange?.(false);
	}, [renamingId, onRenamingChange]);

	useEffect(() => {
		if (disabled || selecting) {
			setRenamingId(null);
			setMenu(null);
			setActionSheet(null);
		}
	}, [disabled, selecting]);

	const selectedSet = new Set(selectedIds);
	// Looked up each time, since a deleted card never reports its blur.
	const focused = projects.find((project) => project.id === focusedId);
	const focusedAvailable = focused && focused.status !== "unavailable";
	useHomeShortcuts(
		keysEnabled &&
			!selecting &&
			!!focused &&
			!renamingId &&
			!menu &&
			!actionSheet,
		{
			rename: focusedAvailable ? () => setRenamingId(focused.id) : undefined,
			duplicate: focusedAvailable ? () => onDuplicate(focused.id) : undefined,
			delete: focused ? () => onDelete(focused.id) : undefined,
		},
	);

	const useSheet = Platform.OS !== "web" || !wide;
	const isMasonry = !wide && view === "grid";
	const alwaysShowMore = !wide || !compactControls;
	const cardWidth = isMasonry
		? masonryCardWidth(width)
		: gridLayout(width).cardWidth;
	const columns =
		isMasonry && width > 0 ? masonryColumns(projects, cardWidth) : null;

	const openContextMenu = (
		project: ProjectSummary,
		x: number,
		y: number,
		returnTo: RefObject<ViewInstance | null>,
	) => {
		menuAnchorRef.current = {
			getBoundingClientRect: () => ({
				left: x,
				top: y,
				width: 0,
				height: 0,
			}),
		} as unknown as ViewInstance;
		skipMenuRestoreRef.current = false;
		setMenu({ project, x, y, returnTo });
	};

	const closeContextMenu = () => setMenu(null);

	const runAfterSheet = (action: () => void) => {
		setActionSheet(null);
		// iOS needs the modal dismissed before alerts or focus; web's ModalFocusTrap
		// restores focus on unmount just before `onDismiss` fires.
		if (Platform.OS === "android") action();
		else afterSheet.current = action;
	};

	const itemPropsFor = (project: ProjectSummary) => ({
		project,
		renaming: renamingId === project.id,
		opening: openingProjectId === project.id,
		disabled,
		selecting,
		selected: selectedSet.has(project.id),
		alwaysShowMore,
		useSheet,
		onOpen,
		onRename,
		onDuplicate,
		onDelete,
		onToggleSelect,
		onRangeSelect,
		onEnterSelect,
		onStartRename: () => setRenamingId(project.id),
		onFinishRename: () =>
			setRenamingId((current) => (current === project.id ? null : current)),
		onFocusChange: (on: boolean) =>
			setFocusedId((current) =>
				on ? project.id : current === project.id ? null : current,
			),
		onContextMenu: openContextMenu,
		onActionSheet: setActionSheet,
	});

	return (
		<>
			<ScrollView
				ref={scrollRef}
				style={styles.scroll}
				contentContainerStyle={
					bottomInset > 0 ? { paddingBottom: bottomInset } : undefined
				}
				showsVerticalScrollIndicator={false}
				// So a name being typed stays above the keyboard, and a tap on
				// another card's field moves straight to it.
				automaticallyAdjustKeyboardInsets
				keyboardShouldPersistTaps="handled"
			>
				{/* Measured inside ScrollView so web scrollbar width never wraps a row. */}
				<View
					style={
						view === "list"
							? styles.list
							: isMasonry
								? styles.masonry
								: styles.grid
					}
					onLayout={(event: LayoutChangeEvent) =>
						setWidth(event.nativeEvent.layout.width)
					}
				>
					{width > 0 &&
						(columns
							? columns.map((column, columnIndex) => (
									<View
										// biome-ignore lint/suspicious/noArrayIndexKey: fixed 2-column masonry
										key={columnIndex}
										style={[styles.masonryColumn, { width: cardWidth }]}
									>
										{column.map((project) => (
											<ProjectCard
												key={project.id}
												width={cardWidth}
												height={printHeight(project, cardWidth)}
												showLayerCount
												{...itemPropsFor(project)}
											/>
										))}
									</View>
								))
							: projects.map((project) => {
									const item = itemPropsFor(project);
									return view === "list" ? (
										<ProjectRow key={project.id} {...item} />
									) : (
										<ProjectCard key={project.id} width={cardWidth} {...item} />
									);
								}))}
				</View>
			</ScrollView>
			{Platform.OS === "web" && menu && (
				<Popover
					anchor={menuAnchorRef}
					open={true}
					onClose={closeContextMenu}
					padding="compact"
					label={`${
						menu.project.status === "unavailable"
							? "Unavailable project"
							: displayLabel(menu.project.label)
					} actions`}
					restoreFocus={() => {
						if (skipMenuRestoreRef.current) {
							skipMenuRestoreRef.current = false;
							return;
						}
						(menu.returnTo.current as unknown as HTMLElement | null)?.focus();
					}}
				>
					<MenuList>
						{selectedSet.has(menu.project.id) && selectedIds.length > 1 ? (
							<>
								<MenuRow
									icon="close-circle-outline"
									label="Deselect"
									onPress={() => {
										const id = menu.project.id;
										closeContextMenu();
										onToggleSelect(id);
									}}
								/>
								<MenuRow
									icon="trash-outline"
									label={`Delete ${selectedIds.length} projects`}
									shortcut={formatShortcut("Delete")}
									danger
									onPress={() => {
										skipMenuRestoreRef.current = true;
										closeContextMenu();
										onDeleteSelected();
									}}
								/>
							</>
						) : (
							<>
								<MenuRow
									icon="checkmark-circle-outline"
									label="Select"
									onPress={() => {
										const id = menu.project.id;
										closeContextMenu();
										onEnterSelect(id);
									}}
								/>
								{menu.project.status !== "unavailable" && (
									<>
										<MenuRow
											icon="create-outline"
											label="Rename"
											shortcut="F2"
											onPress={() => {
												const id = menu.project.id;
												skipMenuRestoreRef.current = true;
												closeContextMenu();
												setRenamingId(id);
											}}
										/>
										<MenuRow
											icon="copy-outline"
											label="Duplicate"
											shortcut={formatShortcut("mod+D")}
											onPress={() => {
												const id = menu.project.id;
												closeContextMenu();
												onDuplicate(id);
											}}
										/>
									</>
								)}
								<MenuRow
									icon="trash-outline"
									label="Delete"
									shortcut={formatShortcut("Delete")}
									danger
									onPress={() => {
										const id = menu.project.id;
										const cardNode = menu.returnTo
											.current as unknown as HTMLElement | null;
										skipMenuRestoreRef.current = true;
										cardNode?.focus();
										closeContextMenu();
										onDelete(id);
									}}
								/>
							</>
						)}
					</MenuList>
				</Popover>
			)}
			{useSheet && (
				<HomeSheet
					open={actionSheet !== null}
					onClose={() => setActionSheet(null)}
					onDismiss={() => {
						const action = afterSheet.current;
						afterSheet.current = null;
						action?.();
					}}
				>
					{actionSheet && (
						<ProjectActionsSheet
							project={actionSheet}
							onClose={() => setActionSheet(null)}
							onSelect={() =>
								runAfterSheet(() => onEnterSelect(actionSheet.id))
							}
							onRename={() =>
								runAfterSheet(() => setRenamingId(actionSheet.id))
							}
							onDuplicate={() =>
								runAfterSheet(() => onDuplicate(actionSheet.id))
							}
							onDelete={() => runAfterSheet(() => onDelete(actionSheet.id))}
						/>
					)}
				</HomeSheet>
			)}
		</>
	);
}

function ProjectActionsSheet({
	project,
	onClose,
	onSelect,
	onRename,
	onDuplicate,
	onDelete,
}: {
	project: ProjectSummary;
	onClose: () => void;
	onSelect: () => void;
	onRename: () => void;
	onDuplicate: () => void;
	onDelete: () => void;
}) {
	const unavailable = project.status === "unavailable";
	const title = unavailable
		? "Unavailable project"
		: displayLabel(project.label);
	return (
		<BottomSheet title={title} closeLabel="Close" onClose={onClose}>
			<View style={styles.sheetRows}>
				<ActionSheetRow
					icon="checkmark-circle-outline"
					label="Select"
					onPress={onSelect}
				/>
				{!unavailable && (
					<>
						<ActionSheetRow
							icon="create-outline"
							label="Rename"
							onPress={onRename}
						/>
						<ActionSheetRow
							icon="copy-outline"
							label="Duplicate"
							onPress={onDuplicate}
						/>
					</>
				)}
				<View style={styles.sheetDivider} />
				<ActionSheetRow
					icon="trash-outline"
					label="Delete"
					danger
					onPress={onDelete}
				/>
			</View>
		</BottomSheet>
	);
}

function ActionSheetRow({
	icon,
	label,
	danger = false,
	onPress,
}: {
	icon: ComponentProps<typeof Ionicons>["name"];
	label: string;
	danger?: boolean;
	onPress: () => void;
}) {
	return (
		<Pressable
			onPress={onPress}
			accessibilityRole="button"
			accessibilityLabel={label}
			style={(state) => {
				const { pressed, hovered } = interaction(state);
				return [
					styles.sheetRow,
					webTransition,
					hovered &&
						(danger ? styles.sheetRowDangerHovered : styles.sheetRowHovered),
					pressed &&
						(danger ? styles.sheetRowDangerPressed : styles.sheetRowPressed),
				];
			}}
		>
			<Ionicons
				name={icon}
				size={18}
				color={danger ? colors.danger : colors.textPrimary}
			/>
			<Text style={[styles.sheetRowLabel, danger && styles.sheetRowDanger]}>
				{label}
			</Text>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	scroll: {
		flex: 1,
	},
	grid: {
		width: "100%",
		flexDirection: "row",
		flexWrap: "wrap",
		columnGap: GRID_GAP,
		rowGap: 20,
		padding: GRID_PADDING,
	},
	masonry: {
		width: "100%",
		flexDirection: "row",
		alignItems: "flex-start",
		gap: GRID_GAP,
		paddingHorizontal: GRID_PADDING,
		paddingTop: space.xs,
		paddingBottom: GRID_PADDING,
	},
	masonryColumn: {
		gap: 20,
	},
	list: {
		width: "100%",
		padding: GRID_PADDING - space.xs,
	},
	sheetRows: {
		paddingHorizontal: space.sm,
		paddingVertical: space.xs,
		gap: 2,
	},
	sheetRow: {
		height: 46,
		paddingHorizontal: space.sm,
		borderRadius: radii.small,
		flexDirection: "row",
		alignItems: "center",
		gap: space.sm,
	},
	sheetRowHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	sheetRowPressed: {
		backgroundColor: colors.pressedOverlay,
	},
	sheetRowDangerHovered: {
		backgroundColor: colors.dangerSoft,
	},
	sheetRowDangerPressed: {
		backgroundColor: colors.dangerSoft,
	},
	sheetRowLabel: {
		...typography.bodyStrong,
		color: colors.textPrimary,
	},
	sheetRowDanger: {
		color: colors.danger,
	},
	sheetDivider: {
		height: StyleSheet.hairlineWidth,
		marginVertical: space.xxs,
		marginHorizontal: space.sm,
		backgroundColor: colors.border,
	},
});
