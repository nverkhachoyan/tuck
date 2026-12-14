import { Platform } from "react-native";
import { faceTiles, mergeFaces } from "./src/faceTiles";
import type {
	Feature,
	ImagePoint,
	Rect,
	SubjectMask,
	TextRegion,
} from "./src/ImageAnalysis.types";
import ImageAnalysisModule from "./src/ImageAnalysisModule";

export { canFillHoles, fillHole, releaseHoleFiller } from "./src/holeFill";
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
	refineBoxMask,
	releaseObjects,
} from "./src/objectSelection";

// Android needs Google Play services, which some phones don't have, and iOS
// needs version 17 to find the background.
export function isAvailable(feature: Feature): boolean {
	return ImageAnalysisModule.isAvailable(feature);
}

export async function detectFaces(uri: string): Promise<Rect[]> {
	const { width, height } = await ImageAnalysisModule.imageSize(uri);
	// ML Kit looks at the image at every scale itself, so tiles only slow it.
	const tiles =
		Platform.OS === "android"
			? [{ x: 0, y: 0, width, height }]
			: faceTiles(width, height);
	const found = await ImageAnalysisModule.detectFaces(uri, tiles);
	return mergeFaces(tiles, found, width, height);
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
