import { File, Paths } from "expo-file-system";

// `temporaryFile.web.ts` does the same in browsers.

/**
 * A PNG's bytes as a new file in the cache, to hand on: a project moves it
 * into its own folder.
 */
export function writeTemporaryPng(bytes: Uint8Array): string {
	const file = temporaryFile(".png");
	file.create({ overwrite: true });
	file.writeSync(bytes);
	return file.uri;
}

/** Deletes a file nothing needs any more, if it's still there. */
export function deleteTemporaryFile(uri: string) {
	const file = new File(uri);
	if (file.exists) file.delete();
}

/** A copy of a file in the cache, which outlives the original. */
export async function copyToTemporaryFile(uri: string): Promise<string> {
	const source = new File(uri);
	const copy = temporaryFile(source.extension);
	await source.copy(copy, { overwrite: true });
	return copy.uri;
}

function temporaryFile(extension: string) {
	return new File(
		Paths.cache,
		`${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}${extension}`,
	);
}
