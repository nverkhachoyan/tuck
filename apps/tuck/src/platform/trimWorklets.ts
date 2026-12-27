type WorkletsTrimProxy = {
	collectGarbageOnUI?: (cause: string) => void;
};

/**
 * Schedules a full GC on the Worklets UI runtime so unmounted closures release
 * their SerializableRemoteFunction roots in the main JS runtime before OS
 * memory pressure arrives.
 */
export function trimWorkletsUI(cause = "editor-close"): void {
	const proxy = (globalThis as { __workletsModuleProxy?: WorkletsTrimProxy })
		.__workletsModuleProxy;
	proxy?.collectGarbageOnUI?.(cause);
}
