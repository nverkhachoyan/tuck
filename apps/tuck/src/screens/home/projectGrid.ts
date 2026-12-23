import type { ProjectSummary } from "@/projects/projectFile";

// The home screen's content column on a phone-sized layout.
export const HOME_MAX_WIDTH = 1080;
export const GRID_PADDING = 16;
export const GRID_GAP = 16;

// Eight across in a 1280 pt window, two on a phone.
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
	return { columns, cardWidth: masonryCardWidth(width, columns) };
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

const MASONRY_COLUMNS = 2;
export const MIN_PRINT_ASPECT = 0.55;
export const MAX_PRINT_ASPECT = 1.65;
// Caption + vertical gap estimate for balancing masonry column heights.
const MASONRY_CAPTION_HEIGHT = 60;

/** Aspect ratio (width / height) clamped so tall screenshots stay recognizable without dominating. */
export function printAspectRatio(project: ProjectSummary): number {
	if (project.status !== "ready") return 1;
	return Math.min(
		MAX_PRINT_ASPECT,
		Math.max(MIN_PRINT_ASPECT, project.width / project.height),
	);
}

export function printHeight(
	project: ProjectSummary,
	cardWidth: number,
): number {
	return Math.round(cardWidth / printAspectRatio(project));
}

export function masonryCardWidth(
	width: number,
	columns = MASONRY_COLUMNS,
): number {
	const inner = Math.max(0, width - GRID_PADDING * 2);
	const count = Math.max(1, columns);
	const available = Math.max(0, inner - GRID_GAP * (count - 1) - 0.5);
	return available / count;
}

/** Column count and card width for masonry: 2 on phone, responsive up to MAX_COLUMNS on wide. */
export function masonryLayout(
	width: number,
	wide: boolean,
): { columns: number; cardWidth: number } {
	if (wide) return gridLayout(width);
	return {
		columns: MASONRY_COLUMNS,
		cardWidth: masonryCardWidth(width, MASONRY_COLUMNS),
	};
}

/** Places projects into columns greedily by shortest running height. */
export function masonryColumns(
	projects: readonly ProjectSummary[],
	cardWidth: number,
	columnCount = MASONRY_COLUMNS,
): ProjectSummary[][] {
	const count = Math.max(1, columnCount);
	const columns: ProjectSummary[][] = Array.from({ length: count }, () => []);
	const heights = Array.from({ length: count }, () => 0);
	for (const project of projects) {
		let shortest = 0;
		for (let i = 1; i < count; i++) {
			if (heights[i] < heights[shortest]) shortest = i;
		}
		columns[shortest].push(project);
		heights[shortest] +=
			printHeight(project, cardWidth) + MASONRY_CAPTION_HEIGHT;
	}
	return columns;
}

export type HomeFilter = "all" | "photo" | "canvas" | "template";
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

export function isTemplate(project: ProjectSummary): boolean {
	return project.status === "ready" && project.template === true;
}

/**
 * The projects matching `search` by name (ignoring case and accents) and `filter`
 * by kind, in the chosen order: newest edit or creation first, or by name. Projects
 * this version can't open have no name or kind, so they go last and are left out
 * while searching or filtering.
 */
export function queryProjects(
	projects: readonly ProjectSummary[],
	{
		search,
		sort,
		filter = "all",
	}: { search: string; sort: HomeSort; filter?: HomeFilter },
): ProjectSummary[] {
	const query = foldText(search.trim());
	const ready = projects.filter(
		(project) =>
			project.status === "ready" &&
			(filter === "all" ||
				(filter === "photo" && project.kind === "Photo") ||
				(filter === "canvas" && project.kind === "Canvas") ||
				(filter === "template" && project.template === true)) &&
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
	const unavailable =
		query || filter !== "all"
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
