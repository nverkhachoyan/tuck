export type OnnxOwner = "objects" | "holeFill" | "salient";

export type OnnxReply = { id: number; error?: string };

type Pending = {
	owner: OnnxOwner;
	resolve: (reply: OnnxReply) => void;
};

let worker: Worker | null = null;
let nextId = 0;
const activeOwners = new Set<OnnxOwner>();
const waiting = new Map<number, Pending>();

function terminateWorker(error: string) {
	worker?.terminate();
	worker = null;
	activeOwners.clear();
	for (const { resolve } of waiting.values()) resolve({ id: -1, error });
	waiting.clear();
}

function ensureWorker(): Worker {
	if (!worker) {
		worker = new Worker("/onnx-worker.js", { type: "module" });
		worker.addEventListener("message", ({ data }: MessageEvent<OnnxReply>) => {
			const pending = waiting.get(data.id);
			if (!pending) return;
			waiting.delete(data.id);
			pending.resolve(data);
		});
		worker.addEventListener("error", (event) => {
			terminateWorker(event.message || "The model worker stopped working.");
		});
	}
	return worker;
}

/**
 * Sends a request to the shared ONNX worker and marks `owner` active so the
 * worker stays alive until every active owner releases it.
 */
export function askOnnx<T extends OnnxReply>(
	owner: OnnxOwner,
	message: object,
	transfer: Transferable[] = [],
): Promise<T> {
	activeOwners.add(owner);
	const current = ensureWorker();
	const id = nextId++;
	const reply = new Promise<OnnxReply>((resolve) =>
		waiting.set(id, { owner, resolve }),
	);
	current.postMessage({ ...message, id }, transfer);
	return reply.then((answer) => {
		if (answer.error !== undefined) throw new Error(answer.error);
		return answer as T;
	});
}

/** Sends a fire-and-forget message when the shared worker is already running. */
export function postOnnx(message: object) {
	worker?.postMessage(message);
}

/**
 * Releases `owner`'s hold on the shared worker. Terminates the worker once no
 * owner remains (unless `keepWorker` hands it straight to the next owner);
 * otherwise frees only `owner`'s sessions inside the running worker.
 */
export function releaseOnnx(
	owner: OnnxOwner,
	releaseMessage: object,
	{
		keepWorker = false,
		cancelMessage = "Model work was stopped.",
	}: { keepWorker?: boolean; cancelMessage?: string } = {},
) {
	activeOwners.delete(owner);
	if (!worker) return;
	if (activeOwners.size === 0 && !keepWorker) {
		terminateWorker(cancelMessage);
		return;
	}
	for (const [id, pending] of waiting) {
		if (pending.owner !== owner) continue;
		waiting.delete(id);
		pending.resolve({ id: -1, error: cancelMessage });
	}
	worker.postMessage(releaseMessage);
}
