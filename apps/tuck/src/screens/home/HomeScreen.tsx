import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
	BackHandler,
	Platform,
	StyleSheet,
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
import { editorHref } from "@/projects/projectRoute";
import { openSessionKey } from "@/session/useProjectSession";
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
import { ProjectsBar } from "./ProjectsBar";
import {
	HOME_SORT_PREFERENCE,
	HOME_VIEW_PREFERENCE,
	parseHomeSort,
	parseHomeView,
	queryProjects,
} from "./projectGrid";
import {
	NEW_PROJECT_CLEARANCE,
	NewProjectButton,
	StartSheet,
} from "./StartPanel";
import { useHomeProjects } from "./useHomeProjects";
import { useHomeShortcuts } from "./useHomeShortcuts";

// From here Home shows the header + menu and inline search; narrower, a
// floating + opens the Start sheet and search expands in the header.
const WIDE_MIN_WIDTH = 768;

export default function HomeScreen() {
	const router = useRouter();
	const {
		status,
		busyAction,
		openingProjectId,
		announcement,
		projects,
		listed,
		finishSession,
		choosePhoto,
		openImage,
		pasteImage,
		startBlankCanvas,
		openProject,
		renameProject,
		duplicateProject,
		deleteProject,
	} = useHomeProjects();
	const applyUpdate = useUpdateReady();
	const { width } = useWindowDimensions();
	const wide = width >= WIDE_MIN_WIDTH;
	const { bottom } = useSafeAreaInsets();
	const [sort, setSort] = usePreference(HOME_SORT_PREFERENCE, parseHomeSort);
	const [view, setView] = usePreference(HOME_VIEW_PREFERENCE, parseHomeView);
	const [search, setSearch] = useState("");
	const [searching, setSearching] = useState(false);
	const shown = queryProjects(projects, {
		search: wide || searching ? search : "",
		sort,
	});
	const [newCanvas, setNewCanvas] = useState<{ chosen: Size | null } | null>(
		null,
	);
	const [startOpen, setStartOpen] = useState(false);
	const [renaming, setRenaming] = useState(false);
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

	// On web, an image pasted or dropped here opens like a chosen one. Only
	// while this screen is in front: it stays mounted under the editor.
	const focused = useIsFocused();
	const active =
		focused && status === "idle" && newCanvas === null && !startOpen;
	const { dragging } = usePhotoDrop({
		enabled: active,
		onPhoto: async (uri) => {
			await openImage(uri);
		},
	});
	useHomeShortcuts(active, { openPhoto: choosePhoto });

	// `/?new=canvas`, from the editor's Empty canvas… or an old /create link.
	const { new: openNew } = useLocalSearchParams<{ new?: string }>();
	useEffect(() => {
		if (openNew !== "canvas" || !focused || status !== "idle") return;
		setNewCanvas({ chosen: null });
		router.setParams({ new: undefined });
	}, [openNew, focused, status, router]);

	const hasProjects = projects.length > 0;
	// Empty-only chrome waits until `listed` so returning users don't see a
	// flash of hero actions before their projects mount.
	const showEmpty = !hasProjects && (listed || prerendering);
	const blocked = status !== "idle";
	const [scrollTopKey, setScrollTopKey] = useState(0);

	const handleDuplicate = async (id: string) => {
		if (await duplicateProject(id)) {
			setScrollTopKey((count) => count + 1);
		}
	};
	const openEmptyCanvas = () => {
		setStartOpen(false);
		setNewCanvas({ chosen: null });
	};
	const closeSheets = () => {
		setStartOpen(false);
		setNewCanvas(null);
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
	const onBack = useEffectEvent(cancelSearch);
	const backClosesSearch = focused && searching && !wide;
	useEffect(() => {
		if (!backClosesSearch || Platform.OS !== "android") return;
		const subscription = BackHandler.addEventListener(
			"hardwareBackPress",
			() => {
				onBack();
				return true;
			},
		);
		return () => subscription.remove();
	}, [backClosesSearch]);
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
					<Button label="Retry save" onPress={finishSession} />
					<Button
						label="Return to editor"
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
					<Button label="Reload" onPress={applyUpdate} />
				</Notice>
			)}
		</>
	);

	return (
		<View role="main" style={styles.screen}>
			<PageHead path="/" />
			<Announcement message={announcement} />

			<HomeHeader
				showPlus={wide}
				newProject={{
					disabled: blocked,
					onChoosePhoto: choosePhoto,
					onPaste: pasteImage,
					onEmptyCanvas: openEmptyCanvas,
				}}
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
				{hasProjects && (
					<ProjectsBar
						count={projects.length}
						search={search}
						onSearch={wide ? setSearch : undefined}
						sort={sort}
						onSort={setSort}
						view={view}
						onView={setView}
					/>
				)}
				{hasProjects ? (
					shown.length > 0 ? (
						<ProjectList
							projects={shown}
							disabled={blocked}
							keysEnabled={active}
							openingProjectId={openingProjectId}
							scrollTopKey={scrollTopKey}
							bottomInset={bottom + (wide ? 0 : NEW_PROJECT_CLEARANCE)}
							view={view}
							onOpen={openProject}
							onRename={renameProject}
							onDuplicate={handleDuplicate}
							onDelete={deleteProject}
							onRenamingChange={setRenaming}
						/>
					) : (
						<Text style={styles.noMatch}>
							No projects match “{search.trim()}”.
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
						/>
					)
				)}
				{!wide && hasProjects && !renaming && !searching && !keyboardShown && (
					<NewProjectButton
						disabled={blocked}
						onPress={() => setStartOpen(true)}
					/>
				)}
			</View>

			{wide ? (
				<NewCanvasDialog
					open={newCanvas !== null}
					chosen={newCanvas?.chosen ?? null}
					onClose={() => setNewCanvas(null)}
					onCreate={createCanvas}
				/>
			) : (
				<HomeSheet
					open={startOpen || newCanvas !== null}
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
					) : (
						<StartSheet
							key="start"
							busyAction={busyAction}
							blocked={blocked}
							onClose={closeSheets}
							onChoosePhoto={() => fromStartSheet(choosePhoto)}
							onPaste={() => fromStartSheet(pasteImage)}
							onEmptyCanvas={openEmptyCanvas}
						/>
					)}
				</HomeSheet>
			)}
			{dragging && <DropOverlay label="Drop to open" />}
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
});
