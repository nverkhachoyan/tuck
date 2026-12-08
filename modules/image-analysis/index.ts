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

// Android requires Google Play services, and iOS requires version 17 for background.
export function isAvailable(feature: Feature): boolean {
	return ImageAnalysisModule.isAvailable(feature);
}

export async function detectFaces(uri: string): Promise<Rect[]> {
	const { width, height } = await ImageAnalysisModule.imageSize(uri);
	// Android ML Kit searches every scale itself, so tiling only slows it down.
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

export function subjectMask(
	uri: string,
	at?: ImagePoint,
): Promise<SubjectMask | null> {
	return ImageAnalysisModule.subjectMask(uri, at ?? null);
}
