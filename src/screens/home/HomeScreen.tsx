import { useFocusEffect, useIsFocused, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useUpdateReady } from "@/platform/serviceWorker";
import { usePhotoDrop } from "@/platform/usePhotoDrop";
import { editorHref } from "@/projects/projectRoute";
import { openSessionKey } from "@/session/useProjectSession";
import { PageHead } from "@/site/PageHead";
import { Button } from "@/ui/controls/Button";
import { IconButton } from "@/ui/controls/IconButton";
import { Announcement } from "@/ui/overlays/Announcement";
import { DropOverlay } from "@/ui/overlays/DropOverlay";
import { colors, HEADER_HEIGHT, space } from "@/ui/theme";
import { AboutLinks } from "./AboutLinks";
import { HomeHeader } from "./HomeHeader";
import {
	HomeHero,
	Notice,
	PasteHint,
	prerendering,
	StartActions,
} from "./HomeHero";
import { HOME_MAX_WIDTH, ProjectList } from "./ProjectList";
import { useHomeProjects } from "./useHomeProjects";
import { useSharedPhotos } from "./useSharedPhotos";

// Wide enough to be used with a mouse, where reach doesn't matter: the ways
// to start head the projects, or sit with the wordmark when there are none.
// Narrower, they sit at the bottom, under the thumb.
const START_ON_TOP_MIN_WIDTH = 1024;
// Matches the editor dock's max width so bottom-bar buttons don't stretch
// across a tablet or medium window.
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
		openProject,
		renameProject,
		duplicateProject,
		deleteProject,
	} = useHomeProjects();
	const applyUpdate = useUpdateReady();
	const { width } = useWindowDimensions();
	// Room for the hint about pasting and dropping.
	const wide = width >= 560;
	const startOnTop = width >= START_ON_TOP_MIN_WIDTH;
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

	const start = (
		<StartActions
			busyAction={busyAction}
			blocked={blocked}
			row={startOnTop}
			inHeader={startOnTop && hasProjects}
			onChoosePhoto={choosePhoto}
			onPaste={pasteImage}
			onBlankCanvas={() => router.push("/create")}
		/>
	);

	return (
		<View
			role="main"
			style={[
				styles.screen,
				hasProjects && listed && styles.screenWithProjects,
			]}
		>
			<PageHead path="/" />
			<Announcement message={announcement} />

			{hasProjects ? (
				<HomeHeader
					editing={editing}
					onToggleEditing={() => setEditing((on) => !on)}
					onSettings={() => router.push("/settings")}
				>
					{startOnTop && start}
				</HomeHeader>
			) : (
				showEmpty && (
					<View style={styles.emptyHeader}>
						<View style={[styles.column, styles.emptyHeaderRow]}>
							<IconButton
								icon="settings-outline"
								label="Settings"
								onPress={() => router.push("/settings")}
							/>
						</View>
					</View>
				)
			)}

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

			{hasProjects ? (
				<ProjectList
					projects={projects}
					editing={editing}
					disabled={blocked}
					openingProjectId={openingProjectId}
					scrollTopKey={scrollTopKey}
					bottomInset={startOnTop ? bottom : 0}
					onOpen={openProject}
					onRename={renameProject}
					onDuplicate={handleDuplicate}
					onDelete={deleteProject}
					footer={<AboutLinks />}
				/>
			) : (
				<HomeHero showWordmark={showEmpty}>
					{startOnTop && showEmpty && (
						<View style={styles.heroActions}>
							{start}
							{Platform.OS === "web" && <PasteHint />}
							<AboutLinks />
						</View>
					)}
				</HomeHero>
			)}

			{!startOnTop && (
				<View
					style={[
						styles.bottomBar,
						hasProjects && styles.bottomBarOverProjects,
						{ paddingBottom: space.md + bottom },
					]}
				>
					<View style={[styles.column, styles.bottomColumn]}>
						{start}
						{showEmpty && Platform.OS === "web" && wide && <PasteHint />}
						{showEmpty && <AboutLinks />}
					</View>
				</View>
			)}
			{dragging && <DropOverlay label="Drop to open" />}
		</View>
	);
}

const styles = StyleSheet.create({
	// Paper, or with projects, the table they lie on between the bars.
	screen: {
		flex: 1,
		backgroundColor: colors.background,
	},
	screenWithProjects: {
		backgroundColor: colors.canvasWell,
	},
	column: {
		width: "100%",
		maxWidth: HOME_MAX_WIDTH,
		alignSelf: "center",
		paddingHorizontal: space.md,
	},
	emptyHeader: {
		backgroundColor: colors.background,
	},
	emptyHeaderRow: {
		minHeight: HEADER_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "flex-end",
		paddingVertical: space.xs,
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
		maxWidth: BOTTOM_BAR_MAX_WIDTH,
		gap: space.sm,
	},
	// With the wordmark on a wide empty home: the actions, the hint, the links.
	heroActions: {
		width: "100%",
		maxWidth: 640,
		alignSelf: "center",
		gap: space.sm,
		marginTop: space.lg,
	},
});
