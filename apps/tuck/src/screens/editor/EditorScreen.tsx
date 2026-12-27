import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { Suspense, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
	Editor,
	type EditorHost,
	LoadDocumentFonts,
	LoadFonts,
} from "@/editor";
import type { EditorDocument } from "@/editor/core";
import {
	importPhoto,
	pasteClipboardImage,
	pickPhoto,
	pickPhotos,
} from "@/photos/photoImport";
import { PREVIEW_LONG_SIDE } from "@/photos/photoScale";
import { gesturesLanded } from "@/platform/gesturesLanded";
import { deleteTemporaryFile } from "@/platform/temporaryFile";
import { NAME_MAX_LENGTH, projectName } from "@/projects/projectFile";
import { editorHref, exportHref, type homeHref } from "@/projects/projectRoute";
import { projects } from "@/projects/projectService";
import { exportTuckFile, pickTuckFile } from "@/projects/projectTransfer";
import {
	addImage,
	end,
	exportArchive,
	previewUri,
	rename,
	save,
	title as sessionTitle,
	startFromPhoto,
} from "@/session/appSession";
import { useAutosave } from "@/session/useAutosave";
import {
	latestSessionDocument,
	useProjectSession,
	useSessionProjectId,
} from "@/session/useProjectSession";
import { Button } from "@/ui/controls/Button";
import { ScreenHeader } from "@/ui/controls/ScreenHeader";
import { errorMessage } from "@/ui/errorMessage";
import { showAlert } from "@/ui/overlays/showAlert";
import { colors, space, typography } from "@/ui/theme";
import { EditorOpening, leaveEditor } from "./EditorOpening";
import { importTuckProject, leaveForHome } from "./newProjectFromEditor";
import { useLeaveProject } from "./useLeaveProject";

export default function EditorScreen() {
	const router = useRouter();
	const { id } = useLocalSearchParams<{ id: string }>();
	const session = useProjectSession(id);

	if (session.status === "open") {
		// Text is laid out as the editor renders, so it waits for the fonts.
		return (
			<Suspense fallback={<EditorOpening />}>
				<LoadFonts />
				<LoadDocumentFonts document={session.document} />
				<OpenProject key={id} document={session.document} />
			</Suspense>
		);
	}

	if (session.status === "opening") return <EditorOpening />;

	return (
		<View role="main" style={styles.container}>
			<ScreenHeader
				backLabel="Back to projects"
				onBack={() => leaveEditor(router)}
			/>
			<View style={styles.status}>
				<Text style={styles.statusTitle}>
					{session.gone ? "Project not found" : "Couldn't open project"}
				</Text>
				<Text style={styles.statusMessage}>
					{session.gone
						? "This project was deleted, or it was an empty canvas."
						: session.message}
				</Text>
				<View style={styles.statusActions}>
					{session.openElsewhere || session.gone ? (
						<Button
							label="Back to projects"
							onPress={() => leaveEditor(router)}
						/>
					) : null}
					{!session.gone && (
						<Button label="Try again" onPress={session.retry} />
					)}
				</View>
			</View>
		</View>
	);
}

// The open project, saved as it's edited.
function OpenProject({ document }: { document: EditorDocument }) {
	const router = useRouter();
	const focused = useIsFocused();
	const projectId = useSessionProjectId();
	const { error, retry } = useAutosave(
		projectId,
		document,
		latestSessionDocument,
	);
	// Bumped by a rename, which changes the title without changing the document.
	const [named, setNamed] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `named` stands for the project's name, which the session holds.
	const title = useMemo(
		() => sessionTitle(projectId, document),
		[projectId, document, named],
	);
	const leave = useLeaveProject(router, focused);
	const startNewPhoto = async (
		failure: string,
		load: () => Promise<Awaited<ReturnType<typeof importPhoto>> | null>,
	) => {
		try {
			const photo = await load();
			if (!photo) return;
			await end();
			const opened = await startFromPhoto(photo);
			if (opened) router.replace(editorHref(opened.id));
		} catch (error) {
			showAlert(failure, errorMessage(error));
		}
	};

	const homeExit = {
		dismissTo: (href: ReturnType<typeof homeHref>) => router.dismissTo(href),
		end,
	};

	const host: EditorHost = {
		pickPhoto,
		pickPhotos,
		importPhoto,
		addImage: (uri, opaque, preview) =>
			addImage(projectId, uri, opaque, preview),
		title,
		rename:
			projectId !== null
				? {
						apply: (text) => {
							rename(projectId, text).catch((error) =>
								console.warn("Couldn't rename the project", error),
							);
							setNamed((count) => count + 1);
						},
						normalize: projectName,
						maxLength: NAME_MAX_LENGTH,
					}
				: undefined,
		saveProblem: projectId === null ? "Changes can't be saved." : error,
		retrySave: projectId !== null ? retry : undefined,
		focused,
		leave: () => void leave(),
		openExport: () => router.push(exportHref(projectId)),
		exportProject:
			projectId !== null
				? () => {
						void gesturesLanded()
							.then(() =>
								exportArchive(projectId, latestSessionDocument() ?? document),
							)
							.then(async ({ fileName, bytes }) => {
								const exported = await exportTuckFile(fileName, bytes);
								if (!exported) {
									showAlert(
										"Couldn't export project",
										"Sharing isn't available on this device.",
									);
								}
							})
							.catch((error: unknown) => {
								showAlert("Couldn't export project", errorMessage(error));
							});
					}
				: undefined,
		newProject: {
			photo: () =>
				void startNewPhoto("Couldn't open photo", async () => {
					const result = await pickPhoto();
					return result.status === "picked" ? result.photo : null;
				}),
			clipboard: () =>
				void startNewPhoto("Couldn't paste image", async () => {
					const uri = await pasteClipboardImage();
					if (!uri) {
						showAlert("No image to paste", "Copy an image first.");
						return null;
					}
					try {
						return await importPhoto(uri);
					} finally {
						deleteTemporaryFile(uri);
					}
				}),
			canvas: () =>
				void gesturesLanded().then(() => leaveForHome(homeExit, "canvas")),
			template: () =>
				void gesturesLanded().then(() => leaveForHome(homeExit, "template")),
			importProject: () => {
				importTuckProject({
					...homeExit,
					pick: pickTuckFile,
					save,
					importArchive: projects.importProjectArchive,
				}).catch((error: unknown) => {
					showAlert("Couldn't import project", errorMessage(error));
				});
			},
		},
		openSettings: () => router.push("/settings"),
		help: {
			support: () => router.push("/support"),
			privacy: () => router.push("/privacy"),
			licenses: () => router.push("/licenses"),
		},
		previewUri:
			projectId !== null
				? (uri: string) => previewUri(projectId, uri)
				: undefined,
		previewLongSide: PREVIEW_LONG_SIDE,
	};
	return <Editor document={document} host={host} />;
}

const styles = StyleSheet.create({
	container: {
		flex: 1,
	},
	status: {
		flex: 1,
		alignItems: "center",
		justifyContent: "center",
		gap: 12,
		padding: 24,
	},
	statusTitle: {
		...typography.title,
		color: colors.textPrimary,
	},
	statusMessage: {
		...typography.body,
		color: colors.textSecondary,
		textAlign: "center",
		maxWidth: 320,
	},
	statusActions: {
		flexDirection: "row",
		flexWrap: "wrap",
		justifyContent: "center",
		gap: space.sm,
		marginTop: space.sm,
	},
});
