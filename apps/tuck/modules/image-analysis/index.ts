import type {
	Feature,
	ImagePoint,
	SubjectMask,
	TextRegion,
} from "./src/ImageAnalysis.types";
import ImageAnalysisModule from "./src/ImageAnalysisModule";

export { detectFaces } from "./src/faces";
export {
	canFillHoles,
	closeHoleFiller,
	fillHole,
	releaseHoleFiller,
} from "./src/holeFill";
export type {
	Feature,
	ImageBox,
	ImagePoint,
	ObjectMasks,
	ObjectPrompt,
	Rect,
	SubjectMask,
} from "./src/ImageAnalysis.types";
export {
	canSelectObjects,
	objectMasks,
	prepareObjects,
	releaseObjects,
} from "./src/objectSelection";

// Android needs Google Play services, which some phones don't have, and iOS
// needs version 17 to find the background.
export function isAvailable(feature: Feature): boolean {
	return ImageAnalysisModule.isAvailable(feature);
}

export function detectText(uri: string): Promise<TextRegion[]> {
	return ImageAnalysisModule.detectText(uri);
}

// Finds the subject `at` a point, or every subject in the image without one.
// It's null if there's none.
export function subjectMask(
	uri: string,
	at?: ImagePoint,
): Promise<SubjectMask | null> {
	return ImageAnalysisModule.subjectMask(uri, at ?? null);
}
