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
import { ProjectCard, type ProjectMenuAnchor, ProjectRow } from "./ProjectCard";
import {
	displayLabel,
	GRID_GAP,
	GRID_PADDING,
	type HomeFilter,
	type HomeView,
	masonryColumns,
	masonryLayout,
	printHeight,
} from "./projectGrid";
import { useHomeShortcuts } from "./useHomeShortcuts";

type ContextMenuState = {
	project: ProjectSummary;
	anchor: RefObject<ViewInstance | null>;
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
	filter?: HomeFilter;
	selecting: boolean;
	selectedIds: readonly string[];
	onOpen: (id: string) => void;
	onRename: (id: string, name: string) => void;
	onDuplicate: (id: string) => void;
	onExport: (id: string) => void;
	onDelete: (id: string) => void;
	onUseAsTemplate: (id: string) => void;
	onToggleTemplate: (id: string, template: boolean) => void;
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
 * - Grid prints render at natural aspect ratios in a responsive multi-column masonry
 *   (2 columns under 744 pt; 4–8 columns on wide).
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
	filter = "all",
	selecting,
	selectedIds,
	onOpen,
	onRename,
	onDuplicate,
	onExport,
	onDelete,
	onUseAsTemplate,
	onToggleTemplate,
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
	const emptyAnchorRef = useRef<ViewInstance | null>(null);
	const pointAnchorRef = useRef<ViewInstance | null>(null);
	const menuReturnToRef = useRef<RefObject<ViewInstance | null> | null>(null);
	const skipMenuRestoreRef = useRef(false);
	const afterMenu = useRef<(() => void) | null>(null);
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

	const useSheet = !wide;
	const openTemplatesAsCopy = filter === "template";
	const isMasonry = view === "grid";
	const alwaysShowMore = !wide || !compactControls;
	const { columns: columnCount, cardWidth } = masonryLayout(width, wide);
	const columns =
		isMasonry && width > 0
			? masonryColumns(projects, cardWidth, columnCount)
			: null;

	const openContextMenu = (
		project: ProjectSummary,
		anchor: ProjectMenuAnchor,
		returnTo: RefObject<ViewInstance | null>,
	) => {
		let resolvedAnchor: RefObject<ViewInstance | null>;
		if (anchor.type === "point") {
			pointAnchorRef.current = {
				getBoundingClientRect: () => ({
					left: anchor.x,
					top: anchor.y,
					width: 0,
					height: 0,
				}),
			} as unknown as ViewInstance;
			resolvedAnchor = pointAnchorRef;
		} else {
			resolvedAnchor = anchor.ref;
		}
		menuReturnToRef.current = returnTo;
		skipMenuRestoreRef.current = false;
		setMenu({ project, anchor: resolvedAnchor });
	};

	const closeContextMenu = () => setMenu(null);

	const runAfterMenu = (
		action: () => void,
		{ skipRestore = false }: { skipRestore?: boolean } = {},
	) => {
		if (skipRestore) skipMenuRestoreRef.current = true;
		setMenu(null);
		// Wait for iOS Popover Modal dismissal before alerts or inline rename focus.
		if (Platform.OS === "ios") afterMenu.current = action;
		else action();
	};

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
		onOpen: openTemplatesAsCopy ? onUseAsTemplate : onOpen,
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
					style={view === "list" ? styles.list : styles.masonry}
					onLayout={(event: LayoutChangeEvent) =>
						setWidth(event.nativeEvent.layout.width)
					}
				>
					{width > 0 &&
						(columns
							? columns.map((column, columnIndex) => (
									<View
										// biome-ignore lint/suspicious/noArrayIndexKey: positional masonry column slots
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
							: projects.map((project) => (
									<ProjectRow key={project.id} {...itemPropsFor(project)} />
								)))}
				</View>
			</ScrollView>
			{!useSheet && (
				<Popover
					anchor={menu?.anchor ?? emptyAnchorRef}
					open={menu !== null}
					onClose={closeContextMenu}
					onDismiss={() => {
						const action = afterMenu.current;
						afterMenu.current = null;
						action?.();
					}}
					padding="compact"
					label={
						menu
							? `${
									menu.project.status === "unavailable"
										? "Unavailable project"
										: displayLabel(menu.project.label)
								} actions`
							: "Project actions"
					}
					restoreFocus={
						Platform.OS === "web"
							? () => {
									if (skipMenuRestoreRef.current) {
										skipMenuRestoreRef.current = false;
										return;
									}
									(
										menuReturnToRef.current
											?.current as unknown as HTMLElement | null
									)?.focus();
								}
							: undefined
					}
				>
					{menu &&
						(() => {
							const ready =
								menu.project.status === "ready" ? menu.project : null;
							const isTemplate = ready?.template === true;
							return (
								<MenuList>
									{selectedSet.has(menu.project.id) &&
									selectedIds.length > 1 ? (
										<>
											<MenuRow
												icon="close-circle-outline"
												label="Deselect"
												onPress={() => {
													const id = menu.project.id;
													runAfterMenu(() => onToggleSelect(id));
												}}
											/>
											<MenuRow
												icon="trash-outline"
												label={`Delete ${selectedIds.length} projects`}
												shortcut={
													Platform.OS === "web"
														? formatShortcut("Delete")
														: undefined
												}
												danger
												onPress={() =>
													runAfterMenu(onDeleteSelected, { skipRestore: true })
												}
											/>
										</>
									) : (
										<>
											{ready && isTemplate && (
												<>
													<MenuRow
														icon="copy-outline"
														label="Use template"
														onPress={() => {
															const id = ready.id;
															runAfterMenu(() => onUseAsTemplate(id));
														}}
													/>
													<MenuRow
														icon="create-outline"
														label="Edit template"
														onPress={() => {
															const id = ready.id;
															runAfterMenu(() => onOpen(id));
														}}
													/>
													<MenuRow
														icon="bookmark-outline"
														label="Remove from templates"
														onPress={() => {
															const id = ready.id;
															runAfterMenu(() => onToggleTemplate(id, false));
														}}
													/>
													<View style={styles.menuDivider} />
												</>
											)}
											{ready && !isTemplate && (
												<>
													<MenuRow
														icon="documents-outline"
														label="Use as template"
														onPress={() => {
															const id = ready.id;
															runAfterMenu(() => onUseAsTemplate(id));
														}}
													/>
													<MenuRow
														icon="bookmark-outline"
														label="Save as template"
														onPress={() => {
															const id = ready.id;
															runAfterMenu(() => onToggleTemplate(id, true));
														}}
													/>
													<View style={styles.menuDivider} />
												</>
											)}
											{ready && !isTemplate && (
												<MenuRow
													icon="copy-outline"
													label="Duplicate"
													shortcut={
														Platform.OS === "web"
															? formatShortcut("mod+D")
															: undefined
													}
													onPress={() => {
														const id = ready.id;
														runAfterMenu(() => onDuplicate(id));
													}}
												/>
											)}
											{ready && (
												<>
													<MenuRow
														icon="create-outline"
														label="Rename"
														shortcut={Platform.OS === "web" ? "F2" : undefined}
														onPress={() => {
															const id = ready.id;
															runAfterMenu(() => setRenamingId(id), {
																skipRestore: true,
															});
														}}
													/>
													<MenuRow
														icon="archive-outline"
														label="Export .tuck"
														onPress={() => {
															const id = ready.id;
															runAfterMenu(() => onExport(id));
														}}
													/>
												</>
											)}
											<MenuRow
												icon="checkmark-circle-outline"
												label="Select"
												onPress={() => {
													const id = menu.project.id;
													runAfterMenu(() => onEnterSelect(id));
												}}
											/>
											<MenuRow
												icon="trash-outline"
												label="Delete"
												shortcut={
													Platform.OS === "web"
														? formatShortcut("Delete")
														: undefined
												}
												danger
												onPress={() => {
													const id = menu.project.id;
													if (Platform.OS === "web") {
														const cardNode = menuReturnToRef.current
															?.current as unknown as HTMLElement | null;
														cardNode?.focus();
													}
													runAfterMenu(() => onDelete(id), {
														skipRestore: true,
													});
												}}
											/>
										</>
									)}
								</MenuList>
							);
						})()}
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
							onOpen={() => runAfterSheet(() => onOpen(actionSheet.id))}
							onSelect={() =>
								runAfterSheet(() => onEnterSelect(actionSheet.id))
							}
							onRename={() =>
								runAfterSheet(() => setRenamingId(actionSheet.id))
							}
							onDuplicate={() =>
								runAfterSheet(() => onDuplicate(actionSheet.id))
							}
							onExport={() => runAfterSheet(() => onExport(actionSheet.id))}
							onDelete={() => runAfterSheet(() => onDelete(actionSheet.id))}
							onUseAsTemplate={() =>
								runAfterSheet(() => onUseAsTemplate(actionSheet.id))
							}
							onToggleTemplate={(template) =>
								runAfterSheet(() => onToggleTemplate(actionSheet.id, template))
							}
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
	onOpen,
	onSelect,
	onRename,
	onDuplicate,
	onExport,
	onDelete,
	onUseAsTemplate,
	onToggleTemplate,
}: {
	project: ProjectSummary;
	onClose: () => void;
	onOpen: () => void;
	onSelect: () => void;
	onRename: () => void;
	onDuplicate: () => void;
	onExport: () => void;
	onDelete: () => void;
	onUseAsTemplate: () => void;
	onToggleTemplate: (template: boolean) => void;
}) {
	const ready = project.status === "ready" ? project : null;
	const isTemplate = ready?.template === true;
	const title = ready ? displayLabel(ready.label) : "Unavailable project";
	return (
		<BottomSheet title={title} closeLabel="Close" onClose={onClose}>
			<View style={styles.sheetRows}>
				{ready && isTemplate && (
					<>
						<ActionSheetRow
							icon="copy-outline"
							label="Use template"
							onPress={onUseAsTemplate}
						/>
						<ActionSheetRow
							icon="create-outline"
							label="Edit template"
							onPress={onOpen}
						/>
						<ActionSheetRow
							icon="bookmark-outline"
							label="Remove from templates"
							onPress={() => onToggleTemplate(false)}
						/>
						<View style={styles.sheetDivider} />
					</>
				)}
				{ready && !isTemplate && (
					<>
						<ActionSheetRow
							icon="documents-outline"
							label="Use as template"
							onPress={onUseAsTemplate}
						/>
						<ActionSheetRow
							icon="bookmark-outline"
							label="Save as template"
							onPress={() => onToggleTemplate(true)}
						/>
						<View style={styles.sheetDivider} />
					</>
				)}
				{ready && !isTemplate && (
					<ActionSheetRow
						icon="copy-outline"
						label="Duplicate"
						onPress={onDuplicate}
					/>
				)}
				{ready && (
					<>
						<ActionSheetRow
							icon="create-outline"
							label="Rename"
							onPress={onRename}
						/>
						<ActionSheetRow
							icon="archive-outline"
							label="Export .tuck"
							onPress={onExport}
						/>
					</>
				)}
				<ActionSheetRow
					icon="checkmark-circle-outline"
					label="Select"
					onPress={onSelect}
				/>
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
	menuDivider: {
		height: StyleSheet.hairlineWidth,
		marginVertical: space.xxs,
		marginHorizontal: space.xs,
		backgroundColor: colors.border,
	},
});
