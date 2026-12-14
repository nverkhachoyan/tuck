import { NativeModule, requireNativeModule } from "expo";
import type {
	Feature,
	ImageBox,
	ImagePoint,
	ObjectMasks,
	ObjectPrompt,
	Rect,
	Size,
	SubjectMask,
	TextRegion,
} from "./ImageAnalysis.types";

declare class ImageAnalysisModule extends NativeModule {
	isAvailable(feature: Feature): boolean;
	imageSize(uri: string): Promise<Size>;
	/** The faces in each of `tiles`, in the whole image's pixels. */
	detectFaces(uri: string, tiles: Rect[]): Promise<Rect[][]>;
	detectText(uri: string): Promise<TextRegion[]>;
	subjectMask(uri: string, at: ImagePoint | null): Promise<SubjectMask | null>;
	canSelectObjects(): boolean;
	prepareObjects(uri: string): Promise<void>;
	objectMasks(uri: string, prompt: ObjectPrompt): Promise<ObjectMasks | null>;
	refineBoxMask(uri: string, box: ImageBox): Promise<SubjectMask | null>;
	releaseObjects(): Promise<void>;
	fillHole(pixels: Uint8Array): Promise<Uint8Array>;
	releaseHoleFiller(): Promise<void>;
}

export default requireNativeModule<ImageAnalysisModule>("ImageAnalysis");
