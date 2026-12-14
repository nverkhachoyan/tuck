export type DeferFn = (callback: () => void) => void;

/**
 * Manages a `useMemo`-owned disposable resource across React Strict Mode
 * remounts, dependency replacements, and real unmounts without ever disposing
 * a live `useMemo` value.
 */
export function createResourceLifecycle<T>(
	dispose: (resource: T) => void,
	deferUnmount: DeferFn,
) {
	let active: T | null = null;
	let mounted = false;

	return {
		mount(current: T | null): () => void {
			mounted = true;
			if (active !== null && active !== current) {
				const previous = active;
				active = current;
				dispose(previous);
			} else {
				active = current;
			}
			const mountedResource = current;
			return () => {
				mounted = false;
				if (mountedResource === null) return;
				deferUnmount(() => {
					if (!mounted && active === mountedResource) {
						active = null;
						dispose(mountedResource);
					}
				});
			};
		},
	};
}
