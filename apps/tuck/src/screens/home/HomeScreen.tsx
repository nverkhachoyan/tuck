import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { type ReactNode, useEffect, useState } from "react";
import {
	Platform,
	StyleSheet,
	Text,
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
import { PageHead } from "@/site/PageHead";
import { Button } from "@/ui/controls/Button";
import { Announcement } from "@/ui/overlays/Announcement";
import { DropOverlay } from "@/ui/overlays/DropOverlay";
import { colors, space, typography } from "@/ui/theme";
import { AboutLinks } from "./AboutLinks";
import { HomeHeader } from "./HomeHeader";
import {
	DropSlot,
	HomeHero,
	Notice,
	PasteHint,
	prerendering,
	StartActions,
} from "./HomeHero";
import { NewCanvas } from "./NewCanvas";
import { ProjectList } from "./ProjectList";
import { ProjectsBar } from "./ProjectsBar";
import {
	HOME_SORT_PREFERENCE,
	HOME_VIEW_PREFERENCE,
	parseHomeSort,
	parseHomeView,
	queryProjects,
} from "./projectGrid";
import { StartPanel } from "./StartPanel";
import { useHomeProjects } from "./useHomeProjects";
import { useHomeShortcuts } from "./useHomeShortcuts";
import { useSharedPhotos } from "./useSharedPhotos";

// From here the ways to start sit in a panel beside the projects, so iPad
// portrait and mid-size windows get it too. Narrower, they sit under the thumb.
const PANEL_MIN_WIDTH = 768;
// Matches the editor dock's max width so bottom-bar buttons don't stretch
// across a medium window.
const BOTTOM_BAR_MAX_WIDTH = 520;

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
		openSharedPhoto,
		pasteImage,
		startBlankCanvas,
		openProject,
		renameProject,
		duplicateProject,
		deleteProject,
	} = useHomeProjects();
	const applyUpdate = useUpdateReady();
	const { width } = useWindowDimensions();
	// Room for the hint about pasting and dropping.
	const roomForHint = width >= 560;
	const panel = width >= PANEL_MIN_WIDTH;
	const { bottom } = useSafeAreaInsets();
	const [sort, setSort] = usePreference(HOME_SORT_PREFERENCE, parseHomeSort);
	const [view, setView] = usePreference(HOME_VIEW_PREFERENCE, parseHomeView);
	const [search, setSearch] = useState("");
	const shown = queryProjects(projects, { search: panel ? search : "", sort });
	const [newCanvas, setNewCanvas] = useState<{ chosen: Size | null } | null>(
		null,
	);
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
	const active = focused && status === "idle" && newCanvas === null;
	const { dragging } = usePhotoDrop({
		enabled: active,
		onPhoto: async (uri) => {
			await openImage(uri);
		},
	});
	useHomeShortcuts(active, { openPhoto: choosePhoto });

	// `/?new=canvas`, from the editor's New project or an old /create link.
	const { new: openNew } = useLocalSearchParams<{ new?: string }>();
	useEffect(() => {
		if (openNew !== "canvas" || !focused || status !== "idle") return;
		setNewCanvas({ chosen: null });
		router.setParams({ new: undefined });
	}, [openNew, focused, status, router]);

	useSharedPhotos({ focused, status, openSharedPhoto });

	const hasProjects = projects.length > 0;
	// Empty-only chrome waits until `listed` so returning users don't see a
	// flash of hero actions or footer links before their projects mount.
	const showEmpty = !hasProjects && (listed || prerendering);
	const blocked = status !== "idle";
	const [scrollTopKey, setScrollTopKey] = useState(0);

	const handleDuplicate = async (id: string) => {
		if (await duplicateProject(id)) {
			setScrollTopKey((count) => count + 1);
		}
	};
	const openCustomSize = () => setNewCanvas({ chosen: null });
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
					message="Your edits are still open. Retry saving or return to the editor."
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
					message="A new version of Tuck is ready."
				>
					<Button label="Reload" onPress={applyUpdate} />
				</Notice>
			)}
		</>
	);

	const projectList = (footer?: ReactNode) => (
		<ProjectList
			projects={shown}
			disabled={blocked}
			keysEnabled={active}
			openingProjectId={openingProjectId}
			scrollTopKey={scrollTopKey}
			bottomInset={panel ? bottom : 0}
			view={view}
			onOpen={openProject}
			onRename={renameProject}
			onDuplicate={handleDuplicate}
			onDelete={deleteProject}
			footer={footer}
		/>
	);

	return (
		<View
			role="main"
			style={[
				styles.screen,
				(panel || (hasProjects && listed)) && styles.screenOnMat,
			]}
		>
			<PageHead path="/" />
			<Announcement message={announcement} />

			<HomeHeader />

			{panel ? (
				<View style={styles.body}>
					<StartPanel
						busyAction={busyAction}
						blocked={blocked}
						onChoosePhoto={choosePhoto}
						onPaste={pasteImage}
						onPreset={startBlankCanvas}
						onPresetSettings={(size) => setNewCanvas({ chosen: size })}
						onCustomSize={openCustomSize}
					/>
					<View style={[styles.mat, matGrid]}>
						{notices}
						{hasProjects && (
							<ProjectsBar
								count={projects.length}
								search={search}
								onSearch={setSearch}
								sort={sort}
								onSort={setSort}
								view={view}
								onView={setView}
							/>
						)}
						{hasProjects ? (
							shown.length > 0 ? (
								projectList()
							) : (
								<Text style={styles.noMatch}>
									No projects match “{search.trim()}”.
								</Text>
							)
						) : (
							showEmpty && <DropSlot />
						)}
					</View>
				</View>
			) : (
				<>
					{notices}
					{hasProjects ? (
						projectList(<AboutLinks />)
					) : (
						<HomeHero showWordmark={showEmpty} />
					)}
					<View
						style={[
							styles.bottomBar,
							hasProjects && styles.bottomBarOverProjects,
							{ paddingBottom: space.md + bottom },
						]}
					>
						<View style={styles.bottomColumn}>
							<StartActions
								busyAction={busyAction}
								blocked={blocked}
								onChoosePhoto={choosePhoto}
								onPaste={pasteImage}
								onBlankCanvas={openCustomSize}
							/>
							{showEmpty && Platform.OS === "web" && roomForHint && (
								<PasteHint />
							)}
							{showEmpty && <AboutLinks />}
						</View>
					</View>
				</>
			)}
			<NewCanvas
				open={newCanvas !== null}
				wide={panel}
				chosen={newCanvas?.chosen ?? null}
				onClose={() => setNewCanvas(null)}
				onCreate={createCanvas}
			/>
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
		backgroundColor: colors.background,
	},
	screenOnMat: {
		backgroundColor: colors.canvasWell,
	},
	body: {
		flex: 1,
		flexDirection: "row",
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
	bottomBar: {
		backgroundColor: colors.background,
		paddingTop: space.md,
	},
	bottomBarOverProjects: {
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: colors.border,
	},
	bottomColumn: {
		width: "100%",
		maxWidth: BOTTOM_BAR_MAX_WIDTH,
		alignSelf: "center",
		paddingHorizontal: space.md,
		gap: space.sm,
	},
});
