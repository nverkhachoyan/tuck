// In an image's pixels from its top left, with its EXIF orientation applied.
export type Rect = { x: number; y: number; width: number; height: number };

export type TextRegion = { line: Rect; words: Rect[] };

// Fractions of an image's width and height from its top left, with its EXIF
// orientation applied, as an `ImageBox` is too.
export type ImagePoint = { x: number; y: number };

export type ImageBox = { x: number; y: number; width: number; height: number };

export type ObjectPrompt = { point: ImagePoint } | { box: ImageBox };

// With the EXIF orientation applied.
export type Size = { width: number; height: number };

// A grayscale file, white on the subject and gray along soft edges. It covers
// the whole image, though it may have fewer pixels.
export type SubjectMask = { uri: string; width: number; height: number };

// From a part of the object to the whole, smallest first, with the index of the
// one likeliest meant. A box says which object it means, so it gets only one.
export type ObjectMasks = { masks: SubjectMask[]; likeliest: number };

export type Feature = "faces" | "text" | "background";
