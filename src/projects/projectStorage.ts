import { Directory, File, Paths } from "expo-file-system";
import {
	MISSING_IMAGE_MESSAGE,
	type ProjectStorage,
} from "./projectContract.ts";

// Native counterpart to projectStorage.web.ts. Previews live in cache so the OS
// can purge them; openProjects rebuilds any missing preview on open.

const PROJECT = "project.json";
const PROJECT_DRAFT = "project.json.tmp";

const projectsDirectory = () => new Directory(Paths.document, "projects");
const projectDirectory = (id: string) => new Directory(projectsDirectory(), id);
const previewDirectory = (id: string) =>
	new Directory(Paths.cache, "previews", id);

// Native has one app instance; web holds a cross-tab lock.
export async function claimProject(_id: string): Promise<boolean> {
	return true;
}

export async function releaseProject(_id: string) {}

export async function storeImage(
	id: string,
	file: string,
	uri: string,
): Promise<string> {
	const directory = projectDirectory(id);
	directory.create({ intermediates: true, idempotent: true });
	const image = new File(directory, file);
	await new File(uri).move(image, { overwrite: true });
	return image.uri;
}

export async function storePreview(
	id: string,
	file: string,
	uri: string,
): Promise<string> {
	const directory = previewDirectory(id);
	directory.create({ intermediates: true, idempotent: true });
	const preview = new File(directory, file);
	await new File(uri).move(preview, { overwrite: true });
	return preview.uri;
}

export async function copyImage(fromId: string, file: string, toId: string) {
	const directory = projectDirectory(toId);
	directory.create({ intermediates: true, idempotent: true });
	await new File(projectDirectory(fromId), file).copy(
		new File(directory, file),
		{ overwrite: true },
	);
	const preview = new File(previewDirectory(fromId), file);
	if (!preview.exists) return;
	// A missing preview is rebuilt on open, so a failed copy costs only time.
	try {
		const previews = previewDirectory(toId);
		previews.create({ intermediates: true, idempotent: true });
		await preview.copy(new File(previews, file), { overwrite: true });
	} catch (error) {
		console.warn("Couldn't copy the photo's preview", error);
	}
}

export async function imageUrl(id: string, file: string): Promise<string> {
	const image = new File(projectDirectory(id), file);
	if (!image.exists) {
		throw new Error(MISSING_IMAGE_MESSAGE);
	}
	return image.uri;
}

export async function previewUrl(
	id: string,
	file: string,
): Promise<string | null> {
	const preview = new File(previewDirectory(id), file);
	return preview.exists ? preview.uri : null;
}

export function releaseImage(_url: string) {}

// Includes orphan cache previews from older builds so close-time cleanup removes them.
export async function listImages(id: string): Promise<string[]> {
	const names = (directory: Directory) =>
		directory.exists
			? directory
					.list()
					.filter((entry) => entry instanceof File)
					.map((entry) => entry.name)
			: [];
	const images = names(projectDirectory(id)).filter(
		(name) => name !== PROJECT && name !== PROJECT_DRAFT,
	);
	return [...new Set([...images, ...names(previewDirectory(id))])];
}

export async function removeImage(id: string, file: string) {
	for (const directory of [projectDirectory(id), previewDirectory(id)]) {
		const image = new File(directory, file);
		if (image.exists) image.delete();
	}
}

export async function readProjectFile(id: string): Promise<string | null> {
	const directory = projectDirectory(id);
	// A draft outlives the saved file only if saving stopped between the two.
	for (const name of [PROJECT, PROJECT_DRAFT]) {
		const file = new File(directory, name);
		if (file.exists) return file.text();
	}
	return null;
}

// Write to a draft first so an interrupted save can't leave a half-written file.
export async function writeProjectFile(id: string, json: string) {
	const directory = projectDirectory(id);
	directory.create({ intermediates: true, idempotent: true });
	const draft = new File(directory, PROJECT_DRAFT);
	draft.create({ overwrite: true });
	await draft.write(json);
	draft.moveSync(new File(directory, PROJECT), { overwrite: true });
}

export async function removeProject(id: string) {
	for (const directory of [projectDirectory(id), previewDirectory(id)]) {
		if (directory.exists) directory.delete();
	}
}

export async function removeInactiveProject(
	id: string,
	shouldRemove: (json: string | null) => boolean,
) {
	if (shouldRemove(await readProjectFile(id))) await removeProject(id);
}

// Includes preview-only folders left by older builds so listProjects cleans them up.
export async function listProjectIds(): Promise<string[]> {
	const names = (directory: Directory) =>
		directory.exists
			? directory
					.list()
					.filter((entry) => entry instanceof Directory)
					.map((entry) => entry.name)
			: [];
	return [
		...new Set([
			...names(projectsDirectory()),
			...names(new Directory(Paths.cache, "previews")),
		]),
	];
}

const storage: ProjectStorage = {
	claimProject,
	releaseProject,
	storeImage,
	storePreview,
	copyImage,
	imageUrl,
	previewUrl,
	releaseImage,
	listImages,
	removeImage,
	readProjectFile,
	writeProjectFile,
	removeProject,
	removeInactiveProject,
	listProjectIds,
};

export default storage;
