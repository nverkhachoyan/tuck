import type { Rect } from "./ImageAnalysis.types";
import { mediaPipeFaces } from "./web/mediaPipeFaces";

export function detectFaces(uri: string): Promise<Rect[]> {
	return mediaPipeFaces(uri);
}
