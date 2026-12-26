import type { EditorDocument } from "@/editor/core";
import {
	addImageLayers,
	closeDocument,
	finishOpenTools,
	getOpenDocument,
	openDocument,
} from "@/editor/openDocument";
import { PREVIEW_LONG_SIDE } from "@/photos/photoScale";
import { gesturesLanded } from "@/platform/gesturesLanded";
import { loadSkia } from "@/platform/skia";
import { deleteTemporaryFile } from "@/platform/temporaryFile";
import { projects } from "@/projects/projectService";
import { createProjectSession } from "./projectSession";

// Loaded dynamically once CanvasKit is ready, so Home and the other non-drawing
// pages never evaluate Skia statically.
async function renderThumbnail(
	document: EditorDocument,
	previewUri: (uri: string) => string | null,
): Promise<string> {
	await loadSkia();
	const { renderThumbnail: render } = await import("@/editor");
	return render(document, previewUri, PREVIEW_LONG_SIDE);
}

/** The app's one project session controller, shared by every screen. */
export const appSession = createProjectSession({
	projects,
	editor: {
		getOpenDocument,
		openDocument,
		gesturesLanded,
		finishOpenTools,
		closeDocument,
		addImageLayers,
	},
	renderThumbnail,
	getPreviewUri: projects.previewUri,
	deleteTemporaryFile,
});

/** The canvas preview for an open project's image URL, if it has one. */
export const previewUri = projects.previewUri;

export const {
	hasOpenSession,
	hasSavedSession,
	startFromPhoto,
	startFromPhotos,
	startBlank,
	startFromTemplate,
	open,
	openCopy,
	useProjectAsTemplate,
	save,
	end,
	updateThumbnail,
	addImage,
	title,
	rename,
	exportArchive,
} = appSession;
