export type PickedImage = {
	uri: string;
	width: number;
	height: number;
	// JPEG when every pixel is opaque, otherwise PNG.
	opaque: boolean;
	// Downscaled canvas copy when the image exceeds `PREVIEW_LONG_SIDE`.
	preview?: string;
};

type PickedImageResult =
	| { status: "picked"; photo: PickedImage }
	| { status: "canceled" };

type ImageSizeLimits = {
	maxShortSide?: number;
	maxLongSide?: number;
};

export type EditorHost = {
	pickPhoto: (limits: ImageSizeLimits) => Promise<PickedImageResult>;
	importPhoto: (uri: string, limits: ImageSizeLimits) => Promise<PickedImage>;
	// Stores a new image (and optional canvas preview), returning the document URI.
	addImage: (uri: string, opaque: boolean, preview?: string) => Promise<string>;
	title: string;
	// Non-null when edits aren't persisting.
	saveProblem: string | null;
	retrySave?: () => void;
	// Whether the editor is the front screen.
	focused: boolean;
	// Both are called after any active text edit commits.
	leave: () => void;
	openExport: () => void;
	// Downscaled URI for canvas decoding while export uses the full file.
	previewUri?: (uri: string) => string | null;
};
