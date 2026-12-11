import { useFocusEffect, useIsFocused, useRouter } from "expo-router";
import { type ReactNode, useCallback, useState } from "react";
import {
	Platform,
	StyleSheet,
	useWindowDimensions,
	View,
	type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useUpdateReady } from "@/platform/serviceWorker";
import { usePhotoDrop } from "@/platform/usePhotoDrop";
import { editorHref } from "@/projects/projectRoute";
import { openSessionKey } from "@/session/useProjectSession";
import { PageHead } from "@/site/PageHead";
import { Button } from "@/ui/controls/Button";
import { Announcement } from "@/ui/overlays/Announcement";
import { DropOverlay } from "@/ui/overlays/DropOverlay";
import { colors, space } from "@/ui/theme";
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
import { ProjectList } from "./ProjectList";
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

	// On web, an image pasted or dropped here opens like a chosen one. Only
	// while this screen is in front: it stays mounted under the editor.
	const focused = useIsFocused();
	const { dragging } = usePhotoDrop({
		enabled: focused && status === "idle",
		onPhoto: async (uri) => {
			await openImage(uri);
		},
	});
	useHomeShortcuts({
		enabled: focused && status === "idle",
		onChoosePhoto: choosePhoto,
	});

	useSharedPhotos({ focused, status, openSharedPhoto });

	const hasProjects = projects.length > 0;
	// Empty-only chrome waits until `listed` so returning users don't see a
	// flash of hero actions or footer links before their projects mount.
	const showEmpty = !hasProjects && (listed || prerendering);
	const blocked = status !== "idle";
	// Editing names, which leaving the screen ends.
	const [editing, setEditing] = useState(false);
	const [scrollTopKey, setScrollTopKey] = useState(0);
	useFocusEffect(useCallback(() => () => setEditing(false), []));

	const handleDuplicate = async (id: string) => {
		if (await duplicateProject(id)) {
			setScrollTopKey((count) => count + 1);
		}
	};
	const openCustomSize = () => router.push("/create");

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
			projects={projects}
			editing={editing}
			disabled={blocked}
			openingProjectId={openingProjectId}
			scrollTopKey={scrollTopKey}
			bottomInset={panel ? bottom : 0}
			spanColumn={panel}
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

			<HomeHeader
				editing={editing}
				onToggleEditing={
					hasProjects ? () => setEditing((on) => !on) : undefined
				}
			/>

			{panel ? (
				<View style={styles.body}>
					<StartPanel
						busyAction={busyAction}
						blocked={blocked}
						onChoosePhoto={choosePhoto}
						onPaste={pasteImage}
						onPreset={startBlankCanvas}
						onCustomSize={openCustomSize}
					/>
					<View style={[styles.mat, matGrid]}>
						{notices}
						{hasProjects ? projectList() : showEmpty && <DropSlot />}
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
