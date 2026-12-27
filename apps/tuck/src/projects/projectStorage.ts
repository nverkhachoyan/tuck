import { Directory, File, Paths } from "expo-file-system";
import { PREVIEW_LONG_SIDE } from "../photos/photoScale";
import { MISSING_IMAGE_MESSAGE, type ProjectStorage } from "./projectContract";

// Native counterpart to projectStorage.web.ts. Previews live in cache so the OS
// can purge them; openProjects rebuilds any missing preview on open.

const PROJECT = "project.json";
const PROJECT_DRAFT = "project.json.tmp";
const SUMMARY = "summary.txt";
const PROJECT_FILES = [PROJECT, PROJECT_DRAFT, SUMMARY];

const projectsDirectory = new Directory(Paths.document, "projects");
const projectDirectory = (id: string) => new Directory(projectsDirectory, id);
// Named for the size of what it holds. A kept preview is never remade, so
// previews of another size need a folder of their own.
const previewsDirectory = new Directory(
	Paths.cache,
	`previews-${PREVIEW_LONG_SIDE}`,
);
const previewDirectory = (id: string) => new Directory(previewsDirectory, id);

// Asking the disk again on every autosave would hold up the JS thread.
const createdDirectories = new Set<string>();

function ensureProjectDirectory(id: string): Directory {
	const directory = projectDirectory(id);
	if (!createdDirectories.has(id)) {
		directory.create({ intermediates: true, idempotent: true });
		createdDirectories.add(id);
	}
	return directory;
}

// Native has one app instance; web holds a cross-tab lock.
async function claimProject(_id: string): Promise<boolean> {
	return true;
}

async function releaseProject(_id: string) {}

async function storeImage(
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

async function storePreview(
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

async function copyImage(fromId: string, file: string, toId: string) {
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

async function readImageBytes(id: string, file: string): Promise<Uint8Array> {
	const image = new File(projectDirectory(id), file);
	if (!image.exists) throw new Error(MISSING_IMAGE_MESSAGE);
	return new Uint8Array(await image.arrayBuffer());
}

async function writeImageBytes(id: string, file: string, bytes: Uint8Array) {
	const directory = projectDirectory(id);
	directory.create({ intermediates: true, idempotent: true });
	const image = new File(directory, file);
	image.create({ overwrite: true });
	image.writeSync(bytes);
}

async function imageUrl(id: string, file: string): Promise<string> {
	const image = new File(projectDirectory(id), file);
	if (!image.exists) {
		throw new Error(MISSING_IMAGE_MESSAGE);
	}
	return image.uri;
}

async function previewUrl(id: string, file: string): Promise<string | null> {
	const preview = new File(previewDirectory(id), file);
	return preview.exists ? preview.uri : null;
}

function releaseImage(_url: string) {}

// Includes orphan cache previews from older builds so close-time cleanup removes them.
async function listImages(id: string): Promise<string[]> {
	const names = (directory: Directory) =>
		directory.exists
			? directory
					.list()
					.filter((entry) => entry instanceof File)
					.map((entry) => entry.name)
			: [];
	const images = names(projectDirectory(id)).filter(
		(name) => !PROJECT_FILES.includes(name),
	);
	return [...new Set([...images, ...names(previewDirectory(id))])];
}

async function removeImage(id: string, file: string) {
	for (const directory of [projectDirectory(id), previewDirectory(id)]) {
		const image = new File(directory, file);
		if (image.exists) image.delete();
	}
}

async function readProjectFile(id: string): Promise<string | null> {
	const directory = projectDirectory(id);
	// A draft outlives the saved file only if saving stopped between the two.
	for (const name of [PROJECT, PROJECT_DRAFT]) {
		const file = new File(directory, name);
		if (file.exists) return file.text();
	}
	return null;
}

// Write to a draft first so an interrupted save can't leave a half-written file.
// File writes and move run off the JS thread so periodic autosaves don't hitch drawing.
async function writeProjectFile(id: string, json: string, summary: string) {
	const directory = ensureProjectDirectory(id);
	const draft = new File(directory, PROJECT_DRAFT);
	const summaryFile = new File(directory, SUMMARY);
	// Emptied before moving the draft: file times can be whole seconds, too coarse
	// for the stamp to tell an interrupted save from the one before it.
	try {
		await Promise.all([draft.write(json), summaryFile.write("")]);
	} catch (error) {
		if (directory.exists) throw error;
		createdDirectories.delete(id);
		ensureProjectDirectory(id);
		await Promise.all([draft.write(json), summaryFile.write("")]);
	}
	await draft.move(new File(directory, PROJECT), { overwrite: true });
	await writeSummary(id, projectStamp(id), summary);
}

// Tells one save of the project file from the next without reading it. Listing
// makes a file from its path at once, as each native object it makes costs time.
function projectStamp(id: string): string | null {
	const file = new File(projectsDirectory, id, PROJECT);
	const { size } = file;
	return size > 0 ? `${size} ${file.modificationTime}` : null;
}

// A summary that can't be written, or is cut short, is made again by the next list.
async function writeSummary(id: string, stamp: string | null, summary: string) {
	if (stamp === null) return;
	try {
		const file = new File(projectsDirectory, id, SUMMARY);
		await file.write(`${stamp}\n${summary}`);
	} catch (error) {
		console.warn("Couldn't keep the project's summary", error);
	}
}

async function readSummary(id: string): Promise<string | null> {
	const stamp = projectStamp(id);
	if (stamp === null) return null;
	try {
		const text = await new File(projectsDirectory, id, SUMMARY).text();
		return text.startsWith(`${stamp}\n`) ? text.slice(stamp.length + 1) : null;
	} catch {
		return null;
	}
}

async function remakeSummary(
	id: string,
	summarize: (json: string) => string | null,
) {
	// Read first, so a save that lands meanwhile leaves the summary out of date.
	const stamp = projectStamp(id);
	const json = await readProjectFile(id);
	if (json === null) return null;
	const summary = summarize(json);
	if (summary !== null) await writeSummary(id, stamp, summary);
	return { summary };
}

async function removeProject(id: string) {
	createdDirectories.delete(id);
	for (const directory of [projectDirectory(id), previewDirectory(id)]) {
		if (directory.exists) directory.delete();
	}
}

async function removeInactiveProject(
	id: string,
	shouldRemove: (json: string | null) => boolean,
) {
	if (shouldRemove(await readProjectFile(id))) await removeProject(id);
}

// Older builds kept previews of up to 4096 px here.
function removeOldPreviews() {
	try {
		const old = new Directory(Paths.cache, "previews");
		if (old.exists) old.delete();
	} catch (error) {
		console.warn("Couldn't remove old previews", error);
	}
}

// Includes preview-only folders left by older builds so listProjects cleans them up.
async function listProjectIds(): Promise<string[]> {
	removeOldPreviews();
	const names = (directory: Directory) =>
		directory.exists
			? directory
					.list()
					.filter((entry) => entry instanceof Directory)
					.map((entry) => entry.name)
			: [];
	return [
		...new Set([...names(projectsDirectory), ...names(previewsDirectory)]),
	];
}

// Native has no other tabs.
function announceSaving(_id: string) {}

function subscribeElsewhere() {
	return () => {};
}

const storage: ProjectStorage = {
	claimProject,
	releaseProject,
	storeImage,
	storePreview,
	copyImage,
	readImageBytes,
	writeImageBytes,
	imageUrl,
	previewUrl,
	releaseImage,
	listImages,
	removeImage,
	readProjectFile,
	writeProjectFile,
	readSummary,
	remakeSummary,
	removeProject,
	removeInactiveProject,
	listProjectIds,
	announceSaving,
	subscribeElsewhere,
};

export default storage;
