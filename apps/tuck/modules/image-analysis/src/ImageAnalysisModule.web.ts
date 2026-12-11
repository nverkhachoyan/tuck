import { NativeModule, registerWebModule } from "expo";
import type {
	Feature,
	ImagePoint,
	Rect,
	Size,
	SubjectMask,
	TextRegion,
} from "./ImageAnalysis.types";
import { imageSize, mediaPipeFaces } from "./web/mediaPipeFaces";
import { mediaPipeSubject } from "./web/mediaPipeSubject";
import { salientSubject } from "./web/salientSubject";
import { tesseractText } from "./web/tesseractText";

class ImageAnalysisModule extends NativeModule {
	isAvailable(feature: Feature): boolean {
		if (typeof WebAssembly !== "object") return false;
		switch (feature) {
			case "faces":
				return (
					typeof createImageBitmap === "function" &&
					typeof OffscreenCanvas === "function"
				);
			case "text":
				return typeof Worker === "function";
			case "background":
				return (
					typeof Worker === "function" &&
					typeof createImageBitmap === "function" &&
					typeof OffscreenCanvas === "function"
				);
		}
	}

	imageSize(uri: string): Promise<Size> {
		return imageSize(uri);
	}

	detectFaces(uri: string, tiles: Rect[]): Promise<Rect[][]> {
		return mediaPipeFaces(uri, tiles);
	}

	detectText(uri: string): Promise<TextRegion[]> {
		return tesseractText(uri);
	}

	subjectMask(uri: string, at: ImagePoint | null): Promise<SubjectMask | null> {
		return at ? mediaPipeSubject(uri, at) : salientSubject(uri);
	}
}

export default registerWebModule(ImageAnalysisModule, "ImageAnalysis");
