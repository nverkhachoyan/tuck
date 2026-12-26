export type PickedImage = {
	uri: string;
	width: number;
	height: number;
	// JPEG when every pixel is opaque, otherwise PNG.
	opaque: boolean;
	// Downscaled canvas copy, for an image larger than the host's previews.
	preview?: string;
};

type PickedImageResult =
	| { status: "picked"; photo: PickedImage }
	| { status: "canceled" };

type PickedImagesResult =
	| { status: "picked"; photos: PickedImage[]; failed?: unknown[] }
	| { status: "canceled" };

type ImageSizeLimits = {
	maxShortSide?: number;
	maxLongSide?: number;
};

/** How the host names the document: `normalize` gives the name `apply` would keep, or null for none. */
export type EditorRename = {
	apply: (text: string) => void;
	normalize: (text: string) => string | null;
	maxLength: number;
};

export type EditorNewProject = {
	photo: () => void;
	clipboard: () => void;
	canvas: () => void;
	template: () => void;
	importProject: () => void;
};

export type EditorHelp = {
	support: () => void;
	privacy: () => void;
	licenses: () => void;
};

export type EditorHost = {
	pickPhoto: (limits: ImageSizeLimits) => Promise<PickedImageResult>;
	pickPhotos: (limits: ImageSizeLimits) => Promise<PickedImagesResult>;
	importPhoto: (uri: string, limits: ImageSizeLimits) => Promise<PickedImage>;
	// Stores a new image (and optional canvas preview), returning the document URI.
	addImage: (uri: string, opaque: boolean, preview?: string) => Promise<string>;
	title: string;
	// Renames the document; without it, a wide header shows the title read-only.
	rename?: EditorRename;
	// Non-null when edits aren't persisting.
	saveProblem: string | null;
	retrySave?: () => void;
	// Whether the editor is the front screen.
	focused: boolean;
	// Finishes the open tool itself, with `finishOpenTools`.
	leave: () => void;
	// Called after any active text edit commits.
	openExport: () => void;
	exportProject?: () => void;
	// The wide header's menu offers each one the host gives.
	newProject?: EditorNewProject;
	openSettings?: () => void;
	help?: EditorHelp;
	// Downscaled URI for canvas decoding while export uses the full file.
	previewUri?: (uri: string) => string | null;
	// Long-side pixel cap of `previewUri`'s copies, so the canvas swaps to the
	// full file once zoomed past the preview's resolution.
	previewLongSide?: number;
};
