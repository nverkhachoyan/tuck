import { useMemo, useSyncExternalStore } from "react";
import { fallbackFontsVersion, onFallbackFonts } from "./fallbackFonts";

/**
 * A new copy of `value` each time fallback fonts load, so what's memoized from
 * it measures its text again. The store's document stays the same object, since
 * undo and saving would take a new one for an edit.
 */
export function useRedrawn<T extends object>(value: T): T {
	const version = useSyncExternalStore(
		onFallbackFonts,
		fallbackFontsVersion,
		fallbackFontsVersion,
	);
	return useMemo(() => {
		if (version === 0) return value;
		return (Array.isArray(value) ? [...value] : { ...value }) as T;
	}, [value, version]);
}
