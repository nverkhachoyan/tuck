// No-ops outside dev or when User Timing methods are missing (e.g. Hermes).
function isDevEnabled(): boolean {
	return typeof __DEV__ !== "undefined"
		? Boolean(__DEV__)
		: process.env.NODE_ENV !== "production";
}

let nextSpanId = 0;

const noop = () => {};

export function startPerfSpan(name: string): () => void {
	if (!isDevEnabled()) return noop;
	const perf = typeof performance !== "undefined" ? performance : undefined;
	if (!perf || typeof perf.mark !== "function") return noop;

	const id = ++nextSpanId;
	const startMark = `${name}:${id}:start`;
	const endMark = `${name}:${id}:end`;

	try {
		perf.mark(startMark);
	} catch {
		return noop;
	}

	let ended = false;
	return () => {
		if (ended) return;
		ended = true;
		try {
			perf.mark(endMark);
			if (typeof perf.measure === "function") {
				perf.measure(name, startMark, endMark);
			}
			if (typeof perf.clearMarks === "function") {
				perf.clearMarks(startMark);
				perf.clearMarks(endMark);
			}
		} catch {
			// Ignore missing or failing User Timing methods in Hermes.
		}
	};
}

export function measurePerfSpan<T>(
	name: string,
	fn: () => Promise<T>,
): Promise<T>;
export function measurePerfSpan<T>(name: string, fn: () => T): T;
export function measurePerfSpan<T>(
	name: string,
	fn: () => T | Promise<T>,
): T | Promise<T> {
	if (!isDevEnabled()) return fn();
	const end = startPerfSpan(name);
	try {
		const result = fn();
		if (result && typeof (result as PromiseLike<unknown>).then === "function") {
			return (result as Promise<unknown>).finally(end) as Promise<T>;
		}
		end();
		return result;
	} catch (error) {
		end();
		throw error;
	}
}

/** The preference behind Settings' "Debug info", read only in development. */
export const DEBUG_INFO_PREFERENCE = "debugInfo";

export function parseDebugInfo(saved: unknown): boolean {
	return saved === true;
}
