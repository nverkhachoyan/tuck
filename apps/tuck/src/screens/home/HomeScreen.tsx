import { useIsFocused, useRouter } from "expo-router";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
	BackHandler,
	Platform,
	StyleSheet,
	type TextInputInstance,
	useWindowDimensions,
	View,
	type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Size } from "@/editor/core";
import { useUpdateReady } from "@/platform/serviceWorker";
import { usePhotoDrop } from "@/platform/usePhotoDrop";
import { usePreference } from "@/platform/usePreference";
import {
	CANVAS_FILL_PREFERENCE,
	type CanvasFill,
	CUSTOM_SIZE_PREFERENCE,
	parseCanvasFill,
	parseCustomSize,
} from "@/projects/canvasSize";
import type { ProjectSummary } from "@/projects/projectFile";
import { editorHref } from "@/projects/projectRoute";
import { openSessionKey, useHasOpenSession } from "@/session/useProjectSession";
import { PageHead } from "@/site";
import { Button } from "@/ui/controls/Button";
import { Announcement } from "@/ui/overlays/Announcement";
import { DropOverlay } from "@/ui/overlays/DropOverlay";
import { Text } from "@/ui/Text";
import { colors, space, typography } from "@/ui/theme";
import { useKeyboardShown } from "@/ui/useKeyboardOverlap";
import { HomeHeader } from "./HomeHeader";
import { HomeHero, Notice, prerendering } from "./HomeHero";
import { HomeSheet, NewCanvasDialog, NewCanvasSheet } from "./NewCanvas";
import { ProjectList } from "./ProjectList";
import {
	HomeFilterStrip,
	type HomeOptions,
	ProjectsSelectionBar,
} from "./ProjectsBar";
import {
	HOME_SORT_PREFERENCE,
	HOME_VIEW_PREFERENCE,
	type HomeFilter,
	parseHomeSort,
	parseHomeView,
	queryProjects,
} from "./projectGrid";
import {
	allShownSelected,
	pruneSelectedProjects,
	selectProjectRange,
	toggleProjectSelection,
} from "./projectSelection";
import {
	NEW_PROJECT_CLEARANCE,
	NewProjectButton,
	StartSheet,
} from "./StartPanel";
import { TemplatePickerDialog, TemplatePickerSheet } from "./TemplatePicker";
import { useHomeProjects } from "./useHomeProjects";
import { useHomeShortcuts } from "./useHomeShortcuts";
import { useStartParam } from "./useStartParam";

// Matches Editor's wide threshold so iPad mini portrait (744 pt) and 2/3 Split
// View get wide Home + wide Editor consistently.
const WIDE_MIN_WIDTH = 744;

export default function HomeScreen() {
	const router = useRouter();
	const [renaming, setRenaming] = useState(false);
	const {
		status,
		busyAction,
		openingProjectId,
		announcement,
		projects,
		listed,
		finishSession,
		choosePhoto,
		openImages,
		pasteImage,
		startBlankCanvas,
		startStarterTemplate,
		useAsTemplate: openAsTemplate,
		setProjectTemplate,
		openProject,
		renameProject,
		duplicateProject,
		deleteProject,
		deleteProjects,
		exportProject,
		importProjectFile,
		importProjectBytes,
		announceImport,
	} = useHomeProjects({ renaming });
	const applyUpdate = useUpdateReady();
	const { width } = useWindowDimensions();
	const wide = width >= WIDE_MIN_WIDTH;
	const { bottom } = useSafeAreaInsets();
	const [sort, setSort] = usePreference(HOME_SORT_PREFERENCE, parseHomeSort);
	const [view, setView] = usePreference(HOME_VIEW_PREFERENCE, parseHomeView);
	const [filter, setFilter] = useState<HomeFilter>("all");
	const [search, setSearch] = useState("");
	const [searching, setSearching] = useState(false);
	const activeSearch = wide || searching ? search : "";
	const shown = queryProjects(projects, {
		search: activeSearch,
		sort,
		filter,
	});
	const savedTemplates = projects.filter(
		(project): project is Extract<ProjectSummary, { status: "ready" }> =>
			project.status === "ready" && project.template === true,
	);
	const hasProjects = projects.length > 0;
	const searchInputRef = useRef<TextInputInstance>(null);
	const [newCanvas, setNewCanvas] = useState<{ chosen: Size | null } | null>(
		null,
	);
	const [startOpen, setStartOpen] = useState(false);
	const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
	const [scrollTopKey, setScrollTopKey] = useState(0);
	const [selecting, setSelecting] = useState(false);
	const [selectedIds, setSelectedIds] = useState<string[]>([]);
	const anchorIdRef = useRef<string | null>(null);
	const keyboardShown = useKeyboardShown();
	const afterSheet = useRef<(() => void) | null>(null);
	const [, setCustomSize] = usePreference(
		CUSTOM_SIZE_PREFERENCE,
		parseCustomSize,
	);
	const [, setCanvasFill] = usePreference(
		CANVAS_FILL_PREFERENCE,
		parseCanvasFill,
	);

	const isSelecting = selecting || selectedIds.length > 0;
	const shownIds = shown.map((project) => project.id);
	const allSelected = allShownSelected(selectedIds, shownIds);

	const clearSelection = () => {
		setSelecting(false);
		setSelectedIds([]);
		anchorIdRef.current = null;
	};
	const toggleSelect = (id: string) => {
		setSelectedIds((current) => {
			const next = toggleProjectSelection(current, id);
			anchorIdRef.current = next.anchorId;
			return next.selectedIds;
		});
	};
	const rangeSelect = (id: string, additive: boolean) => {
		setSelectedIds((current) => {
			const next = selectProjectRange(
				shownIds,
				current,
				anchorIdRef.current,
				id,
				additive,
			);
			anchorIdRef.current = next.anchorId;
			return next.selectedIds;
		});
	};
	const enterSelect = (id: string) => {
		setSelecting(true);
		setSelectedIds((current) =>
			current.includes(id) ? current : [...current, id],
		);
		anchorIdRef.current = id;
	};
	const toggleSelectAll = () => {
		setSelecting(true);
		if (allSelected) {
			const hidden = new Set(shownIds);
			setSelectedIds((current) => current.filter((id) => !hidden.has(id)));
			anchorIdRef.current = null;
			return;
		}
		setSelectedIds((current) => {
			const seen = new Set(current);
			const merged = [...current];
			for (const id of shownIds) {
				if (!seen.has(id)) {
					seen.add(id);
					merged.push(id);
				}
			}
			return merged;
		});
		anchorIdRef.current = shownIds[0] ?? null;
	};
	const deleteSelected = () => deleteProjects(selectedIds, clearSelection);

	useEffect(() => {
		const validIds = projects.map((project) => project.id);
		setSelectedIds((current) => {
			const next = pruneSelectedProjects(current, validIds);
			return next.length === current.length ? current : next;
		});
		if (projects.length === 0) {
			setSelecting(false);
			anchorIdRef.current = null;
		}
	}, [projects]);

	// On web, an image pasted or dropped here opens like a chosen one. Only
	// while this screen is in front: it stays mounted under the editor.
	const focused = useIsFocused();
	const active =
		focused &&
		status === "idle" &&
		newCanvas === null &&
		!startOpen &&
		!templatePickerOpen;
	const { dragging } = usePhotoDrop({
		// Still listening while something opens, so the browser doesn't open a
		// file dropped meanwhile in place of the app. The drop is ignored.
		enabled: active || (focused && status === "opening"),
		onPhotos: openImages,
		onTuckFile: async (bytes) => {
			if (await importProjectBytes(bytes)) {
				setScrollTopKey((count) => count + 1);
			}
		},
	});
	useHomeShortcuts(active, {
		openPhoto: choosePhoto,
		focusSearch:
			wide && hasProjects && !renaming
				? () => searchInputRef.current?.focus()
				: undefined,
		selectAll:
			shownIds.length > 0 && !renaming
				? () => {
						setSelecting(true);
						setSelectedIds(shownIds);
						anchorIdRef.current = shownIds[0] ?? null;
					}
				: undefined,
		clearSelection: isSelecting ? clearSelection : undefined,
		delete: selectedIds.length > 0 ? deleteSelected : undefined,
	});

	// From the editor's New project menu, or an old /create link.
	const sessionOpen = useHasOpenSession();
	useStartParam(
		{ focused, idle: status === "idle", sessionOpen },
		{
			canvas: () => setNewCanvas({ chosen: null }),
			template: () => setTemplatePickerOpen(true),
			imported: () => {
				announceImport();
				setScrollTopKey((count) => count + 1);
			},
		},
	);

	// Empty-only chrome waits until `listed` so returning users don't see a
	// flash of hero actions before their projects mount.
	const showEmpty = !hasProjects && (listed || prerendering);
	const blocked = status !== "idle";
	const options: HomeOptions = {
		sort,
		onSort: setSort,
		view,
		onView: setView,
		selectDisabled: shownIds.length === 0 || blocked || isSelecting,
		onSelect: () => setSelecting(true),
	};

	const handleDuplicate = async (id: string) => {
		if (await duplicateProject(id)) {
			setScrollTopKey((count) => count + 1);
		}
	};
	const handleImportProject = async () => {
		if (await importProjectFile()) {
			setScrollTopKey((count) => count + 1);
		}
	};
	const openEmptyCanvas = () => {
		setStartOpen(false);
		setNewCanvas({ chosen: null });
	};
	const openTemplatePicker = () => {
		setStartOpen(false);
		setTemplatePickerOpen(true);
	};
	const closeTemplatePicker = () => setTemplatePickerOpen(false);
	const afterTemplatePicker = (action: () => void) => {
		closeTemplatePicker();
		// Wait for the sheet's dismissal before presenting a picker or alert on iOS.
		if (!wide && Platform.OS === "ios") afterSheet.current = action;
		else action();
	};
	const closeSheets = () => {
		setStartOpen(false);
		setNewCanvas(null);
		setTemplatePickerOpen(false);
	};
	const fromStartSheet = (action: () => void) => {
		setStartOpen(false);
		// iOS presents the photo picker and alerts from the topmost view
		// controller, which is the sheet's until it's dismissed.
		if (Platform.OS === "ios") afterSheet.current = action;
		else action();
	};
	const cancelSearch = () => {
		setSearching(false);
		setSearch("");
	};
	const onBack = useEffectEvent(() => {
		if (isSelecting) {
			clearSelection();
			return;
		}
		cancelSearch();
	});
	const backHandled = focused && (isSelecting || (searching && !wide));
	useEffect(() => {
		if (!backHandled || Platform.OS !== "android") return;
		const subscription = BackHandler.addEventListener(
			"hardwareBackPress",
			() => {
				onBack();
				return true;
			},
		);
		return () => subscription.remove();
	}, [backHandled]);
	const createCanvas = (size: Size, fill: CanvasFill) => {
		setNewCanvas(null);
		setCustomSize(size);
		setCanvasFill(fill);
		void startBlankCanvas(size, "custom", fill);
	};

	const notices = (
		<>
			{status === "saveFailed" && (
				<Notice
					icon="warning-outline"
					color={colors.danger}
					urgent
					message="Edits couldn't be saved."
				>
					<Button label="Retry save" size="small" onPress={finishSession} />
					<Button
						label="Return to editor"
						size="small"
						onPress={() => router.push(editorHref(openSessionKey()))}
					/>
				</Notice>
			)}
			{applyUpdate && (
				<Notice
					icon="arrow-up-circle-outline"
					color={colors.textPrimary}
					message="Update ready."
				>
					<Button label="Reload" size="small" onPress={applyUpdate} />
				</Notice>
			)}
		</>
	);

	return (
		<View role="main" style={styles.screen}>
			<PageHead path="/" />
			<Announcement message={announcement} />

			<HomeHeader
				count={hasProjects ? projects.length : undefined}
				showPlus={wide && hasProjects}
				showSettings={!wide}
				newProject={{
					busyAction,
					disabled: blocked,
					onChoosePhoto: choosePhoto,
					onPaste: pasteImage,
					onEmptyCanvas: openEmptyCanvas,
					onFromTemplate: openTemplatePicker,
					onImportProject: handleImportProject,
				}}
				inlineSearch={
					wide && hasProjects
						? {
								value: search,
								onChange: setSearch,
								inputRef: searchInputRef,
							}
						: undefined
				}
				options={!wide && hasProjects ? options : undefined}
				search={
					!wide && hasProjects
						? {
								open: searching,
								value: search,
								onChange: setSearch,
								onOpen: () => setSearching(true),
								onCancel: cancelSearch,
							}
						: undefined
				}
			/>

			<View style={[styles.mat, matGrid]}>
				{notices}
				{hasProjects && isSelecting && (
					<ProjectsSelectionBar
						selectedCount={selectedIds.length}
						allSelected={allSelected}
						canSelect={shownIds.length > 0}
						disabled={blocked}
						onToggleAll={toggleSelectAll}
						onDelete={deleteSelected}
						onDone={clearSelection}
					/>
				)}
				{hasProjects && !isSelecting && (
					<HomeFilterStrip
						filter={filter}
						onFilter={setFilter}
						options={wide ? options : undefined}
					/>
				)}
				{hasProjects ? (
					shown.length > 0 ? (
						<ProjectList
							projects={shown}
							wide={wide}
							disabled={blocked}
							keysEnabled={active}
							openingProjectId={openingProjectId}
							scrollTopKey={scrollTopKey}
							bottomInset={bottom + (wide ? 0 : NEW_PROJECT_CLEARANCE)}
							view={view}
							selecting={isSelecting}
							selectedIds={selectedIds}
							onOpen={openProject}
							onRename={renameProject}
							onDuplicate={handleDuplicate}
							onExport={exportProject}
							onDelete={deleteProject}
							onUseAsTemplate={openAsTemplate}
							onToggleTemplate={setProjectTemplate}
							onToggleSelect={toggleSelect}
							onRangeSelect={rangeSelect}
							onEnterSelect={enterSelect}
							onDeleteSelected={deleteSelected}
							onRenamingChange={setRenaming}
						/>
					) : filter === "template" ? (
						<View style={styles.emptyTemplates}>
							<Text style={styles.noMatch}>
								{activeSearch.trim()
									? `No templates match “${activeSearch.trim()}”.`
									: "No templates yet."}
							</Text>
							<Button
								label="Browse starter templates"
								icon="layers-outline"
								onMat
								onPress={openTemplatePicker}
							/>
						</View>
					) : (
						<Text style={styles.noMatch}>
							{activeSearch.trim()
								? `No projects match “${activeSearch.trim()}”.`
								: filter === "photo"
									? "No photos yet."
									: filter === "canvas"
										? "No canvases yet."
										: "No projects."}
						</Text>
					)
				) : (
					showEmpty && (
						<HomeHero
							wide={wide}
							busyAction={busyAction}
							blocked={blocked}
							onChoosePhoto={choosePhoto}
							onPaste={pasteImage}
							onEmptyCanvas={openEmptyCanvas}
							onFromTemplate={openTemplatePicker}
							onImportProject={handleImportProject}
						/>
					)
				)}
				{!wide &&
					hasProjects &&
					!renaming &&
					!searching &&
					!isSelecting &&
					!keyboardShown && (
						<NewProjectButton
							busyAction={busyAction}
							disabled={blocked}
							onChoosePhoto={choosePhoto}
							onOpenMore={() => setStartOpen(true)}
						/>
					)}
			</View>

			{wide ? (
				<>
					<NewCanvasDialog
						open={newCanvas !== null}
						chosen={newCanvas?.chosen ?? null}
						onClose={() => setNewCanvas(null)}
						onCreate={createCanvas}
					/>
					<TemplatePickerDialog
						open={templatePickerOpen}
						savedTemplates={savedTemplates}
						onClose={closeTemplatePicker}
						onUseSavedTemplate={(id) =>
							afterTemplatePicker(() => void openAsTemplate(id))
						}
						onSelectStarter={(template) =>
							afterTemplatePicker(() => void startStarterTemplate(template))
						}
					/>
				</>
			) : (
				<HomeSheet
					open={startOpen || newCanvas !== null || templatePickerOpen}
					onClose={closeSheets}
					onDismiss={() => {
						const action = afterSheet.current;
						afterSheet.current = null;
						action?.();
					}}
				>
					{newCanvas ? (
						<NewCanvasSheet
							key="canvas"
							chosen={newCanvas.chosen}
							onClose={closeSheets}
							onCreate={createCanvas}
						/>
					) : templatePickerOpen ? (
						<TemplatePickerSheet
							key="template"
							savedTemplates={savedTemplates}
							onClose={closeTemplatePicker}
							onUseSavedTemplate={(id) =>
								afterTemplatePicker(() => void openAsTemplate(id))
							}
							onSelectStarter={(template) =>
								afterTemplatePicker(() => void startStarterTemplate(template))
							}
						/>
					) : (
						<StartSheet
							key="start"
							busyAction={busyAction}
							blocked={blocked}
							onClose={closeSheets}
							onPaste={() => fromStartSheet(pasteImage)}
							onEmptyCanvas={openEmptyCanvas}
							onFromTemplate={openTemplatePicker}
							onImportProject={() =>
								fromStartSheet(() => void handleImportProject())
							}
						/>
					)}
				</HomeSheet>
			)}
			{active && dragging && <DropOverlay label="Drop to open" />}
		</View>
	);
}

// The editor's faint minor grid on the mat. Web only: CSS draws it for free.
const matGrid =
	Platform.OS === "web"
		? ({
				backgroundImage: `linear-gradient(${colors.gridMinor} 1px, transparent 1px), linear-gradient(90deg, ${colors.gridMinor} 1px, transparent 1px)`,
				backgroundSize: "16px 16px",
			} as unknown as ViewStyle)
		: null;

const styles = StyleSheet.create({
	screen: {
		flex: 1,
		backgroundColor: colors.canvasWell,
	},
	mat: {
		flex: 1,
		backgroundColor: colors.canvasWell,
	},
	noMatch: {
		...typography.body,
		color: colors.textOnMat,
		textAlign: "center",
		marginTop: space.xl,
		paddingHorizontal: space.md,
	},
	emptyTemplates: {
		alignItems: "center",
		gap: space.sm,
	},
});
