import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

// `projectTransfer.web.ts` implements the same API for browsers.

export async function exportTuckFile(
	fileName: string,
	bytes: Uint8Array,
): Promise<boolean> {
	if (!(await Sharing.isAvailableAsync())) return false;
	const transferDirectory = new Directory(Paths.cache, "tuck-exports");
	transferDirectory.create({ intermediates: true, idempotent: true });
	for (const entry of transferDirectory.list()) {
		if (entry instanceof File) entry.delete();
	}
	const file = new File(transferDirectory, fileName);
	file.create({ overwrite: true });
	file.writeSync(bytes);
	try {
		await Sharing.shareAsync(file.uri, {
			mimeType: "application/octet-stream",
			dialogTitle: fileName,
		});
		return true;
	} finally {
		if (file.exists) file.delete();
	}
}

export async function pickTuckFile(): Promise<Uint8Array | null> {
	const picked = await File.pickFileAsync({
		mimeTypes: ["application/octet-stream", "*/*"],
	});
	if (picked.canceled || !picked.result) return null;
	return new Uint8Array(await picked.result.arrayBuffer());
}
