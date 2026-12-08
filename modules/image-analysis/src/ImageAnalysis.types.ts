// Upright pixels after EXIF orientation is applied, with origin at the top left.
export type Rect = { x: number; y: number; width: number; height: number };

export type TextRegion = { line: Rect; words: Rect[] };

// Fractions of upright width and height after EXIF orientation, from the top left.
export type ImagePoint = { x: number; y: number };

export type ImageBox = { x: number; y: number; width: number; height: number };

export type ObjectPrompt = { point: ImagePoint } | { box: ImageBox };

export type Size = { width: number; height: number };

// Grayscale mask with white as the subject; it may have fewer pixels than the photo.
export type SubjectMask = { uri: string; width: number; height: number };

// Masks come smallest first; a box prompt always returns only one mask.
export type ObjectMasks = { masks: SubjectMask[]; likeliest: number };

export type Feature = "faces" | "text" | "background";
