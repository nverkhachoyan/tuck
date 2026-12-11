import type { ProjectSummary } from "@/projects/projectFile";

// The home screen's content column on a phone-sized layout.
export const HOME_MAX_WIDTH = 1080;
export const START_PANEL_WIDTH = 264;
export const GRID_PADDING = 16;
export const GRID_GAP = 16;

// Six across beside the start panel in a 1280 pt window, two on a phone.
const MIN_CARD_WIDTH = 136;
const MAX_COLUMNS = 8;

/**
 * Column count and card width for a measured grid container width.
 * - Measures the inner grid view (excluding any outer scrollbar).
 * - Leaves a half-pixel slack across the row so fractional browser zoom never wraps the last card.
 */
export function gridLayout(width: number): {
	columns: number;
	cardWidth: number;
} {
	const inner = Math.max(0, width - GRID_PADDING * 2);
	const columns = Math.max(
		1,
		Math.min(
			MAX_COLUMNS,
			Math.floor((inner + GRID_GAP) / (MIN_CARD_WIDTH + GRID_GAP)),
		),
	);
	const available = Math.max(0, inner - GRID_GAP * (columns - 1) - 0.5);
	return { columns, cardWidth: available / columns };
}

/**
 * A project listed by its text shows it in sentence case: meme text is
 * usually all capitals, which shouts in a list.
 */
export function displayLabel(label: string) {
	if (label !== label.toUpperCase() || label === label.toLowerCase()) {
		return label;
	}
	return label.charAt(0) + label.slice(1).toLowerCase();
}

/** Today's time, "Yesterday", or the date, with the year once it's past. */
export function formatDate(time: number, now = new Date()) {
	const date = new Date(time);
	const days = Math.round(
		(startOfDay(now) - startOfDay(date)) / (24 * 60 * 60 * 1000),
	);
	if (days === 0) {
		return `Today, ${date.toLocaleTimeString(undefined, {
			hour: "numeric",
			minute: "2-digit",
		})}`;
	}
	if (days === 1) return "Yesterday";
	return date.toLocaleDateString(undefined, {
		month: "short",
		day: "numeric",
		year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
	});
}

function startOfDay(date: Date) {
	return new Date(
		date.getFullYear(),
		date.getMonth(),
		date.getDate(),
	).getTime();
}

export type HomeSort = "edited" | "created" | "name";
export type HomeView = "grid" | "list";
export const HOME_SORT_PREFERENCE = "homeSort";
export const HOME_VIEW_PREFERENCE = "homeView";

export function parseHomeSort(saved: unknown): HomeSort {
	return saved === "created" || saved === "name" ? saved : "edited";
}

export function parseHomeView(saved: unknown): HomeView {
	return saved === "list" ? "list" : "grid";
}

/**
 * The projects matching `search` by name, ignoring case and accents, in the
 * chosen order: newest edit or creation first, or by name. Projects this
 * version can't open have no name, so they go last, and a search leaves them out.
 */
export function queryProjects(
	projects: readonly ProjectSummary[],
	{ search, sort }: { search: string; sort: HomeSort },
): ProjectSummary[] {
	const query = foldText(search.trim());
	const ready = projects.filter(
		(project) =>
			project.status === "ready" &&
			(!query || foldText(displayLabel(project.label)).includes(query)),
	) as Extract<ProjectSummary, { status: "ready" }>[];
	// Hermes has no `toSorted`; `filter` already made a copy.
	ready.sort((a, b) => {
		if (sort === "name") {
			const byName = displayLabel(a.label).localeCompare(
				displayLabel(b.label),
				undefined,
				{ numeric: true, sensitivity: "base" },
			);
			if (byName !== 0) return byName;
		} else if (sort === "created" && a.createdAt !== b.createdAt) {
			return b.createdAt - a.createdAt;
		}
		return b.updatedAt - a.updatedAt;
	});
	const unavailable = query
		? []
		: projects.filter((project) => project.status === "unavailable");
	return [...ready, ...unavailable];
}

function foldText(text: string) {
	return text
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase();
}
