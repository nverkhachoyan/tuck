import ImageAnalysisModule from "./ImageAnalysisModule";

export function canFillHoles(): boolean {
	return true;
}

/**
 * Paints in a hole with MI-GAN. `pixels` is a 512-pixel square of RGBA whose
 * alpha is 0 in the hole. Resolves to the square as the model paints it, hole
 * and all. The model stays loaded until `releaseHoleFiller`.
 */
export function fillHole(pixels: Uint8Array): Promise<Uint8Array> {
	return ImageAnalysisModule.fillHole(pixels);
}

export function releaseHoleFiller() {
	ImageAnalysisModule.releaseHoleFiller().catch(() => {});
}

// Only web has more to let go of than the model.
export function closeHoleFiller() {}
