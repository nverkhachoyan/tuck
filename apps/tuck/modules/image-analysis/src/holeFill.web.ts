type Reply = { id: number; error?: string; pixels?: Uint8Array };

let worker: Worker | null = null;
let nextId = 0;
const waiting = new Map<number, (reply: Reply) => void>();

function stop(error: string) {
	worker?.terminate();
	worker = null;
	for (const resolve of waiting.values()) resolve({ id: -1, error });
	waiting.clear();
}

export function canFillHoles(): boolean {
	return typeof Worker === "function" && typeof WebAssembly === "object";
}

export async function fillHole(pixels: Uint8Array): Promise<Uint8Array> {
	if (!worker) {
		worker = new Worker("/hole-fill-worker.js", { type: "module" });
		worker.addEventListener("message", ({ data }: MessageEvent<Reply>) => {
			waiting.get(data.id)?.(data);
			waiting.delete(data.id);
		});
		worker.addEventListener("error", (event) =>
			stop(event.message || "The fill stopped working."),
		);
	}
	const id = nextId++;
	const reply = new Promise<Reply>((resolve) => waiting.set(id, resolve));
	worker.postMessage({ type: "fill", id, pixels });
	const { error, pixels: filled } = await reply;
	if (error !== undefined || !filled) {
		throw new Error(error ?? "The fill came back empty.");
	}
	return filled;
}

// Frees the model but keeps its worker, which takes far longer to start than
// the model does to load.
export function releaseHoleFiller() {
	worker?.postMessage({ type: "release" });
}

export function closeHoleFiller() {
	stop("Filling was stopped.");
}
