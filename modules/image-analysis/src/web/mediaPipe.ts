import type * as Vision from "@mediapipe/tasks-vision";

// Served from `public/mediapipe/` via `scripts/copy-web-assets.mjs`.
export const ASSETS = "/mediapipe";

let vision: Promise<typeof Vision> | undefined;

// Metro rejects MediaPipe's computed `import()`, so load its script build that
// sets global `Vision`. Failed loads clear the cache so later calls retry.
function loadVision(): Promise<typeof Vision> {
	if (!vision) {
		demoteInfoLogs();
		const loading = new Promise<typeof Vision>((resolve, reject) => {
			const script = document.createElement("script");
			script.src = `${ASSETS}/vision_bundle.js`;
			script.onload = () => {
				const loaded = (globalThis as { Vision?: typeof Vision }).Vision;
				if (loaded) resolve(loaded);
				else reject(new Error("MediaPipe didn't load"));
			};
			script.onerror = () => {
				script.remove();
				reject(new Error("Couldn't load MediaPipe"));
			};
			document.head.append(script);
		});
		loading.catch(() => {
			if (vision === loading) vision = undefined;
		});
		vision = loading;
	}
	return vision;
}

type WasmFileset = Awaited<
	ReturnType<typeof Vision.FilesetResolver.forVisionTasks>
>;

// Create a MediaPipe task on first use and retry after any failed start.
export function lazyTask<T>(
	create: (vision: typeof Vision, fileset: WasmFileset) => Promise<T>,
): () => Promise<T> {
	let task: Promise<T> | undefined;
	return () => {
		if (!task) {
			const starting = loadVision().then(async (loaded) =>
				create(loaded, await loaded.FilesetResolver.forVisionTasks(ASSETS)),
			);
			starting.catch(() => {
				if (task === starting) task = undefined;
			});
			task = starting;
		}
		return task;
	};
}

// MediaPipe writes `INFO:` lines to stderr, which triggers the dev error overlay
// unless demoted to `console.info`.
let infoLogsDemoted = false;
function demoteInfoLogs() {
	if (infoLogsDemoted) return;
	infoLogsDemoted = true;
	const error = console.error;
	console.error = (...args: unknown[]) => {
		if (typeof args[0] === "string" && args[0].startsWith("INFO: ")) {
			console.info(...args);
		} else {
			error(...args);
		}
	};
}

// Decode with EXIF orientation applied before MediaPipe reads the pixels.
export async function decode(uri: string): Promise<ImageBitmap> {
	const response = await fetch(uri);
	if (!response.ok) throw new Error(`Couldn't read the image at ${uri}`);
	return createImageBitmap(await response.blob(), {
		imageOrientation: "from-image",
	});
}
