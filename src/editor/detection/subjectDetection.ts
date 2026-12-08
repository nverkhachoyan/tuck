import {
	canSelectObjects,
	type ImageBox,
	type ImagePoint,
	isAvailable,
	type ObjectMasks,
	type ObjectPrompt,
	objectMasks,
	prepareObjects,
	releaseObjects,
	type SubjectMask,
	subjectMask,
} from "image-analysis";

export type { ImageBox, ImagePoint, ObjectPrompt };

export function isCutOutAvailable(): boolean {
	return isAvailable("background");
}

// Each mask is a new file of its own, or null when no subject is found. With
// `at` it's only the subject there; otherwise every salient subject.
export function findSubjectMask(
	uri: string,
	at?: ImagePoint,
): Promise<SubjectMask | null> {
	return subjectMask(uri, at);
}

// Until object selection is ready, taps pick subjects and boxes wait. If it
// fails, both fall back to picking subjects.
export function prepareObjectSelection(uri: string) {
	if (!canSelectObjects()) return;
	prepareObjects(uri).catch((error: unknown) => {
		console.warn("Couldn't get ready to select objects", error);
	});
}

export function releaseObjectSelection() {
	releaseObjects();
}

// Each mask is a new file, or empty when nothing is there. Falls back to the
// subject at the point or box center when object selection isn't ready.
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
