import { parseOpenableProject } from "./projectContract";
import {
	imageFiles,
	isImageFile,
	PROJECT_VERSION,
	type SavedProject,
} from "./projectFile";
import { decodeUtf8, encodeUtf8, packZip, unpackZip } from "./storedZip";

export const TUCK_ARCHIVE_FORMAT = "tuck-project";
export const TUCK_ARCHIVE_VERSION = 1;

export type TuckArchiveManifest = {
	format: typeof TUCK_ARCHIVE_FORMAT;
	archiveVersion: number;
	projectVersion: number;
};

export type TuckArchiveContents = {
	project: SavedProject;
	files: Map<string, Uint8Array>;
};

const MANIFEST_FILE = "manifest.json";
const PROJECT_FILE = "project.json";
const INVALID_ARCHIVE_MESSAGE = "This file isn't a valid Tuck project.";
const NEWER_VERSION_MESSAGE =
	"This Tuck project was created by a newer version of Tuck.";
const MISSING_PHOTO_MESSAGE = "This Tuck project is missing one of its photos.";

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function packTuckArchive(
	project: SavedProject,
	files: ReadonlyMap<string, Uint8Array>,
): Uint8Array {
	const referenced = [...imageFiles(project.document)].sort();
	for (const name of referenced) {
		if (!isImageFile(name)) {
			throw new Error(`Invalid image file name: ${name}`);
		}
		const data = files.get(name);
		if (!data) {
			throw new Error(`Missing image file: ${name}`);
		}
		if (data.byteLength === 0) {
			throw new Error(`Image file is empty: ${name}`);
		}
	}
	const manifest: TuckArchiveManifest = {
		format: TUCK_ARCHIVE_FORMAT,
		archiveVersion: TUCK_ARCHIVE_VERSION,
		projectVersion: PROJECT_VERSION,
	};
	const serialized = {
		version: PROJECT_VERSION,
		createdAt: project.createdAt,
		updatedAt: project.updatedAt,
		document: project.document,
		...(project.name !== undefined && { name: project.name }),
		...(project.template === true && { template: true }),
	};
	const entries = [
		{ name: MANIFEST_FILE, data: encodeUtf8(JSON.stringify(manifest)) },
		{ name: PROJECT_FILE, data: encodeUtf8(JSON.stringify(serialized)) },
		...referenced.map((name) => {
			const data = files.get(name);
			if (!data) throw new Error(`Missing image file: ${name}`);
			return { name, data };
		}),
	];
	return packZip(entries);
}

export function unpackTuckArchive(bytes: Uint8Array): TuckArchiveContents {
	let archive: Map<string, Uint8Array>;
	try {
		archive = unpackZip(bytes);
	} catch {
		throw new Error(INVALID_ARCHIVE_MESSAGE);
	}
	const manifestBytes = archive.get(MANIFEST_FILE);
	if (!manifestBytes) throw new Error(INVALID_ARCHIVE_MESSAGE);
	let manifestValue: unknown;
	try {
		manifestValue = JSON.parse(decodeUtf8(manifestBytes));
	} catch {
		throw new Error(INVALID_ARCHIVE_MESSAGE);
	}
	if (!isRecord(manifestValue)) throw new Error(INVALID_ARCHIVE_MESSAGE);
	if (manifestValue.format !== TUCK_ARCHIVE_FORMAT) {
		throw new Error(INVALID_ARCHIVE_MESSAGE);
	}
	const archiveVersion = manifestValue.archiveVersion;
	if (
		typeof archiveVersion !== "number" ||
		!Number.isInteger(archiveVersion) ||
		archiveVersion < 1
	) {
		throw new Error(INVALID_ARCHIVE_MESSAGE);
	}
	if (archiveVersion > TUCK_ARCHIVE_VERSION) {
		throw new Error(NEWER_VERSION_MESSAGE);
	}
	const projectBytes = archive.get(PROJECT_FILE);
	if (!projectBytes) throw new Error(INVALID_ARCHIVE_MESSAGE);
	let projectJson: string;
	try {
		projectJson = decodeUtf8(projectBytes);
	} catch {
		throw new Error(INVALID_ARCHIVE_MESSAGE);
	}
	let projectValue: unknown;
	try {
		projectValue = JSON.parse(projectJson);
	} catch {
		throw new Error(INVALID_ARCHIVE_MESSAGE);
	}
	if (
		isRecord(projectValue) &&
		typeof projectValue.version === "number" &&
		projectValue.version > PROJECT_VERSION
	) {
		throw new Error(NEWER_VERSION_MESSAGE);
	}
	const saved = parseOpenableProject(projectJson);
	if (!saved) throw new Error(INVALID_ARCHIVE_MESSAGE);
	const referenced = new Set(imageFiles(saved.document));
	for (const name of archive.keys()) {
		if (
			name !== MANIFEST_FILE &&
			name !== PROJECT_FILE &&
			!referenced.has(name)
		) {
			throw new Error(INVALID_ARCHIVE_MESSAGE);
		}
	}
	const files = new Map<string, Uint8Array>();
	for (const name of [...referenced].sort()) {
		const data = archive.get(name);
		if (!isImageFile(name) || !data || data.byteLength === 0) {
			throw new Error(MISSING_PHOTO_MESSAGE);
		}
		files.set(name, data);
	}
	const { thumbnail: _thumbnail, ...project } = saved;
	return { project, files };
}

export function tuckArchiveFileName(label: string): string {
	const trimmed = label
		.trim()
		.replace(/\.tuck$/i, "")
		.trim();
	const forbidden = '/\\:*?"<>|';
	const sanitized = [...trimmed]
		.map((char) => {
			const code = char.codePointAt(0) ?? 0;
			return code < 0x20 || code === 0x7f || forbidden.includes(char)
				? " "
				: char;
		})
		.join("")
		.replace(/\s+/g, " ")
		.replace(/-+/g, "-")
		.replace(/^[. ]+|[. ]+$/g, "");
	const maxBaseLength = 60 - ".tuck".length;
	const base = [...sanitized]
		.slice(0, maxBaseLength)
		.join("")
		.replace(/[. ]+$/g, "");
	return base ? `${base}.tuck` : "tuck-project.tuck";
}
