import { Platform } from "react-native";
import { faceTiles, mergeFaces } from "./faceTiles";
import type { Rect } from "./ImageAnalysis.types";
import ImageAnalysisModule from "./ImageAnalysisModule";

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
