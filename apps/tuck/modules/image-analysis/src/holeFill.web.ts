import {
	askOnnx,
	type OnnxReply,
	postOnnx,
	releaseOnnx,
} from "./web/onnxClient";

type FillReply = OnnxReply & { pixels?: Uint8Array };

export function canFillHoles(): boolean {
	return typeof Worker === "function" && typeof WebAssembly === "object";
}

export async function fillHole(pixels: Uint8Array): Promise<Uint8Array> {
	const { pixels: filled } = await askOnnx<FillReply>("holeFill", {
		type: "fill",
		pixels,
	});
	if (!filled) throw new Error("The fill came back empty.");
	return filled;
}

// Frees MI-GAN inside the shared worker without ending the worker itself.
export function releaseHoleFiller() {
	postOnnx({ type: "releaseHoleFill" });
}

export function closeHoleFiller() {
	releaseOnnx(
		"holeFill",
		{ type: "releaseHoleFill" },
		{ cancelMessage: "Filling was stopped." },
	);
}
