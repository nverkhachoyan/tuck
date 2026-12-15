import {
	canFillHoles,
	canSelectObjects,
	closeHoleFiller,
	fillHole,
	type ImageBox,
	type ImagePoint,
	isAvailable,
	type ObjectMasks,
	type ObjectPrompt,
	objectMasks,
	prepareObjects,
	releaseHoleFiller,
	releaseObjects,
	type SubjectMask,
	subjectMask,
} from "image-analysis";
import { Platform } from "react-native";

export type { ImageBox, ImagePoint, ObjectPrompt };
export { canFillHoles, closeHoleFiller };

export function isCutOutAvailable(): boolean {
	return isAvailable("background");
}

// A new file of its own, or null when there's no subject. With `at` it's only
// the subject there, and without it every salient one.
export function findSubjectMask(
	uri: string,
	at?: ImagePoint,
): Promise<SubjectMask | null> {
	return subjectMask(uri, at);
}

// The image the open tool selects objects in. Fill can still be working after
// it closes, when another tool may have the model.
let wanted: string | null = null;

// Until this is done, taps pick subjects and boxes wait. If it fails, both pick
// subjects.
export function prepareObjectSelection(uri: string) {
	if (!canSelectObjects()) return;
	wanted = uri;
	prepareObjects(uri).catch((error: unknown) => {
		console.warn("Couldn't get ready to select objects", error);
	});
}

// For a tool that closes. `inUse` leaves the model to a search that hasn't
// finished, which then calls `settleObjectSelection`.
export function releaseObjectSelection({ inUse = false } = {}) {
	wanted = null;
	if (!inUse) releaseObjects();
}

// For a fill that ends after its tool closed: the tool open by then gets the
// model back, or it's let go of if there's none.
export function settleObjectSelection() {
	if (wanted === null) releaseObjects();
	else prepareObjectSelection(wanted);
}

/**
 * Runs `task` with the model that paints in holes, and lets go of it after.
 * The one that selects objects goes first: a phone may not have the memory for
 * both. `stayReady` is for more fills to come, whose caller lets go of both
 * once they're done. The object one is then kept too, as reading the photo again
 * takes an old phone seconds, and Safari frees an ended worker's memory so late
 * that a few strokes could reload the page. iOS is quick to read it, and the
 * model is far larger there.
 */
export async function withHoleFiller<T>(
	task: (paint: typeof fillHole) => Promise<T>,
	{ stayReady = false } = {},
): Promise<T> {
	if (!stayReady || Platform.OS === "ios") releaseObjects();
	try {
		return await task(fillHole);
	} finally {
		releaseHoleFiller();
		if (!stayReady) closeHoleFiller();
	}
}

// A mask file of the object in `box`, or null where there's none or it can't be
// looked for. Waits for the image to be read, reading it first if need be.
export async function findBoxedObject(
	uri: string,
	box: ImageBox,
): Promise<string | null> {
	if (!canSelectObjects()) return null;
	try {
		await prepareObjects(uri);
		return (await objectMasks(uri, { box }))?.masks[0]?.uri ?? null;
	} catch (error) {
		console.warn("Couldn't look for an object", error);
		return null;
	}
}

// Until the image is ready a point gets the one subject there. A box waits, and
// gets the subject at its center only where that failed or can't be done.
export async function findObjectMasks(
	uri: string,
	prompt: ObjectPrompt,
): Promise<ObjectMasks> {
	const objects = await objectMasks(uri, prompt);
	if (objects) return objects;
	const subject = await subjectMask(uri, promptCenter(prompt));
	return { masks: subject ? [subject] : [], likeliest: 0 };
}

export function promptCenter(prompt: ObjectPrompt): ImagePoint {
	if ("point" in prompt) return prompt.point;
	const { box } = prompt;
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

// Android reports this while Play services fetches an install-time model.
export function isSubjectModelDownloading(error: unknown): boolean {
	return (
		error instanceof Error &&
		/still being downloaded|try again in a moment/i.test(error.message)
	);
}
