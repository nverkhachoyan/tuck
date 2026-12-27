import type { router as expoRouter, NavigationState } from "expo-router";
import {
	editorHref,
	exportHref,
	type ProjectLink,
} from "@/projects/projectRoute";
import { dismissOpenModals } from "@/ui/overlays/Modal";

const EDITOR_ROUTE = "projects/[id]/index";
const EXPORT_ROUTE = "projects/[id]/export";

type ActiveRoute = {
	name: string;
	params?: Record<string, unknown>;
};

type ProjectLinkRouter = Pick<typeof expoRouter, "dismissTo" | "push">;

let readRootState: (() => NavigationState | undefined) | null = null;

/** Lets `+native-intent.ts` read the root stack without importing router internals. */
export function setRootStateReader(
	reader: (() => NavigationState | undefined) | null,
) {
	readRootState = reader;
}

export function activeRootStackRoutes(
	rootState: NavigationState | undefined,
): ActiveRoute[] {
	if (!rootState || rootState.routes.length === 0) return [];
	const rootRoute =
		rootState.routes[rootState.index ?? rootState.routes.length - 1];
	const stack =
		rootRoute?.state && "routes" in rootRoute.state
			? rootRoute.state
			: rootState;
	const index = stack.index ?? stack.routes.length - 1;
	return stack.routes.slice(0, index + 1) as ActiveRoute[];
}

/**
 * Navigates to a project deep link so history always settles to
 * `Home -> Editor` (or `Home -> Editor -> Export` when linking to Export for
 * the project that is already open), never stacking multiple editors.
 */
export function navigateToProjectLink(
	link: ProjectLink,
	router: ProjectLinkRouter,
	rootState: NavigationState | undefined = readRootState?.(),
): void {
	const routes = activeRootStackRoutes(rootState);
	const editorIndex = routes.findIndex((route) => route.name === EDITOR_ROUTE);
	const hasHomeFirst = routes[0]?.name === "index";

	if (link.export) {
		const editorId =
			editorIndex >= 0 ? routes[editorIndex]?.params?.id : undefined;
		const top = routes.at(-1);
		if (
			hasHomeFirst &&
			top?.name === EXPORT_ROUTE &&
			top.params?.id === link.id &&
			editorId === link.id
		) {
			return;
		}
		if (hasHomeFirst && editorIndex >= 0 && editorId === link.id) {
			dismissOpenModals();
			if (routes.length - 1 > editorIndex) {
				router.dismissTo(editorHref(link.id));
			}
			router.push(exportHref(link.id));
			return;
		}
	}

	dismissOpenModals();

	if (hasHomeFirst && editorIndex >= 0) {
		// Reuses the editor slot above Home and pops anything over it (Export, info
		// pages), keeping the live editor untouched when the link names the project
		// already open and avoiding stacked editors when it names another.
		router.dismissTo(editorHref(link.id));
		return;
	}

	// From Home or info pages over Home: pop to Home (no-op on Home) and push in
	// one routing batch so two quick links never stack.
	router.dismissTo("/");
	router.push(editorHref(link.id));
}
