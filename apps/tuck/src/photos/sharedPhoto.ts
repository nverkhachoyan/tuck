import { Directory, File, Paths } from "expo-file-system";
import * as Linking from "expo-linking";
import { Platform } from "react-native";
import { importPhoto, type PickedPhoto } from "./photoImport";

// Where the share extension (iOS) or share activity (Android) in
// `modules/share-target` leaves a photo shared from another app.
const FOLDER = "shared-photos";

// A name those pick, so a link can't reach any other file.
const NAME = /^[\w-]+\.\w+$/;

// The photo that a <scheme>://share?file=<name> link names, or null.
export function sharedPhotoName(url: string): string | null {
	const { hostname, queryParams } = Linking.parse(url);
	const file = queryParams?.file;
	return hostname === "share" && typeof file === "string" && NAME.test(file)
		? file
		: null;
}

// The shared copy is deleted either way. Throws if it's gone or can't be read.
export async function importSharedPhoto(name: string): Promise<PickedPhoto> {
	const folder = sharedFolder();
	const file = folder && NAME.test(name) ? new File(folder, name) : null;
	if (!file?.exists) {
		throw new Error("The photo is no longer there. Try sharing it again.");
	}
	try {
		return await importPhoto(file.uri);
	} finally {
		try {
			file.delete();
		} catch (error) {
			console.warn("Couldn't delete the shared photo", error);
		}
	}
}

// On iOS, the app group's folder: the app has only the one, which it shares
// with its extension.
function sharedFolder(): Directory | null {
	if (Platform.OS === "android") return new Directory(Paths.cache, FOLDER);
	if (Platform.OS !== "ios") return null;
	const [container] = Object.values(Paths.appleSharedContainers);
	return container ? new Directory(container, FOLDER) : null;
}

// On web, the installed app can be opened with a photo. Native apps are only
// shared to.
export function listenForLaunchedPhotos(
	_listener: (name: string) => void,
): () => void {
	return () => {};
}
