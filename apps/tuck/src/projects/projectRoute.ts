/**
 * Where an editing session that couldn't be saved lives in the URL. No saved
 * project has this id: theirs always hold a dash.
 */
export const UNSAVED_PROJECT = "unsaved";

/** The id a project's routes use: its own, or `UNSAVED_PROJECT` for none. */
export function projectRouteId(projectId: string | null): string {
	return projectId ?? UNSAVED_PROJECT;
}

export function editorHref(projectId: string | null) {
	return {
		pathname: "/projects/[id]",
		params: { id: projectRouteId(projectId) },
	} as const;
}

export function exportHref(projectId: string | null) {
	return {
		pathname: "/projects/[id]/export",
		params: { id: projectRouteId(projectId) },
	} as const;
}

/** What Home does on arrival, as `/?new=…` in its URL. */
export type HomeStart = "canvas" | "template" | "imported";

export function homeHref(start: HomeStart) {
	return `/?new=${start}` as const;
}

export type ProjectLink = { id: string; export: boolean };

/**
 * The project a link points to (`/projects/<id>` or `/projects/<id>/export`),
 * or null for any other URL. Parses without `URL` because React Native's
 * polyfill only extracts hostnames for `http(s):`.
 */
export function parseProjectLink(url: string): ProjectLink | null {
	const path = linkPath(url);
	if (!path) return null;
	const segments = path.split("/").filter(Boolean);
	if (
		segments[0] !== "projects" ||
		segments.length < 2 ||
		segments.length > 3
	) {
		return null;
	}
	if (segments.length === 3 && segments[2] !== "export") return null;
	const id = decodeSegment(segments[1]);
	if (!id) return null;
	return { id, export: segments.length === 3 };
}

function linkPath(url: string): string | null {
	const withoutQuery = url.split(/[?#]/, 1)[0] ?? "";
	if (!withoutQuery) return null;
	if (withoutQuery.startsWith("/")) return withoutQuery;
	const schemeEnd = withoutQuery.indexOf("://");
	if (schemeEnd === -1) return null;
	const scheme = withoutQuery.slice(0, schemeEnd).toLowerCase();
	const rest = withoutQuery.slice(schemeEnd + 3);
	if (scheme === "http" || scheme === "https") {
		const slash = rest.indexOf("/");
		return slash === -1 ? "/" : rest.slice(slash);
	}
	return rest.startsWith("/") ? rest : `/${rest}`;
}

function decodeSegment(segment: string): string | null {
	try {
		return decodeURIComponent(segment);
	} catch {
		return null;
	}
}
