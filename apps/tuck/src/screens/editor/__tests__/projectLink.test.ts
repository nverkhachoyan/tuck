import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import type { NavigationState } from "expo-router";
import { editorHref, exportHref } from "@/projects/projectRoute";
import { dismissOpenModals } from "@/ui/overlays/Modal";
import {
	activeRootStackRoutes,
	navigateToProjectLink,
	setRootStateReader,
} from "../projectLink";

jest.mock("@/ui/overlays/Modal", () => ({ dismissOpenModals: jest.fn() }));

type RouteSpec = { name: string; params?: Record<string, unknown> };

function stackState(routes: RouteSpec[], index = routes.length - 1) {
	return {
		key: "root",
		index: 0,
		routeNames: ["__root"],
		type: "stack",
		stale: false,
		routes: [
			{
				key: "__root-1",
				name: "__root",
				state: {
					key: "stack",
					index,
					routeNames: [
						"index",
						"settings",
						"privacy",
						"projects/[id]/index",
						"projects/[id]/export",
					],
					type: "stack",
					stale: false,
					routes: routes.map((route, i) => ({
						key: `${route.name}-${i}`,
						...route,
					})),
				},
			},
		],
	} as unknown as NavigationState;
}

describe("navigateToProjectLink", () => {
	let calls: Array<[string, unknown]>;
	let router: {
		dismissTo: jest.Mock;
		push: jest.Mock;
	};

	beforeEach(() => {
		calls = [];
		jest.mocked(dismissOpenModals).mockClear();
		setRootStateReader(null);
		router = {
			dismissTo: jest.fn((href: unknown) => calls.push(["dismissTo", href])),
			push: jest.fn((href: unknown) => calls.push(["push", href])),
		};
	});

	test("reuses the editor slot when linking from one editor to another", () => {
		const state = stackState([
			{ name: "index" },
			{ name: "projects/[id]/index", params: { id: "alpha" } },
		]);

		navigateToProjectLink({ id: "beta", export: false }, router, state);

		expect(dismissOpenModals).toHaveBeenCalledTimes(1);
		expect(calls).toEqual([["dismissTo", editorHref("beta")]]);
	});

	test("keeps the live editor route when linking to the already-open project", () => {
		const state = stackState([
			{ name: "index" },
			{ name: "projects/[id]/index", params: { id: "alpha" } },
		]);

		navigateToProjectLink({ id: "alpha", export: false }, router, state);

		expect(dismissOpenModals).toHaveBeenCalledTimes(1);
		expect(calls).toEqual([["dismissTo", editorHref("alpha")]]);
	});

	test("pops Export or an info page over an editor back to the single editor slot", () => {
		const overExport = stackState([
			{ name: "index" },
			{ name: "projects/[id]/index", params: { id: "alpha" } },
			{ name: "projects/[id]/export", params: { id: "alpha" } },
		]);
		navigateToProjectLink({ id: "beta", export: false }, router, overExport);
		expect(calls).toEqual([["dismissTo", editorHref("beta")]]);

		calls = [];
		const overInfo = stackState([
			{ name: "index" },
			{ name: "projects/[id]/index", params: { id: "alpha" } },
			{ name: "settings" },
		]);
		navigateToProjectLink({ id: "alpha", export: false }, router, overInfo);
		expect(calls).toEqual([["dismissTo", editorHref("alpha")]]);
	});

	test("dismisses to Home and pushes from Home or info pages over Home", () => {
		const onHome = stackState([{ name: "index" }]);
		navigateToProjectLink({ id: "alpha", export: false }, router, onHome);
		expect(calls).toEqual([
			["dismissTo", "/"],
			["push", editorHref("alpha")],
		]);

		calls = [];
		const onInfoOverHome = stackState([
			{ name: "index" },
			{ name: "settings" },
			{ name: "privacy" },
		]);
		navigateToProjectLink(
			{ id: "beta", export: false },
			router,
			onInfoOverHome,
		);
		expect(calls).toEqual([
			["dismissTo", "/"],
			["push", editorHref("beta")],
		]);
	});

	test("restores Home underneath if the stack somehow had no index route", () => {
		const withoutHome = stackState([
			{ name: "projects/[id]/index", params: { id: "alpha" } },
		]);
		navigateToProjectLink({ id: "beta", export: false }, router, withoutHome);
		expect(calls).toEqual([
			["dismissTo", "/"],
			["push", editorHref("beta")],
		]);
	});

	test("handles /export links without stacking editors", () => {
		const alreadyOnExport = stackState([
			{ name: "index" },
			{ name: "projects/[id]/index", params: { id: "alpha" } },
			{ name: "projects/[id]/export", params: { id: "alpha" } },
		]);
		navigateToProjectLink(
			{ id: "alpha", export: true },
			router,
			alreadyOnExport,
		);
		expect(calls).toEqual([]);
		expect(dismissOpenModals).not.toHaveBeenCalled();

		const onSameEditor = stackState([
			{ name: "index" },
			{ name: "projects/[id]/index", params: { id: "alpha" } },
		]);
		navigateToProjectLink({ id: "alpha", export: true }, router, onSameEditor);
		expect(calls).toEqual([["push", exportHref("alpha")]]);

		calls = [];
		const onOtherEditor = stackState([
			{ name: "index" },
			{ name: "projects/[id]/index", params: { id: "alpha" } },
		]);
		navigateToProjectLink({ id: "beta", export: true }, router, onOtherEditor);
		expect(calls).toEqual([["dismissTo", editorHref("beta")]]);
	});

	test("reads stack state from the registered reader and ignores preloaded routes", () => {
		const state = stackState(
			[
				{ name: "index" },
				{ name: "projects/[id]/index", params: { id: "alpha" } },
				{ name: "settings" },
			],
			1,
		);
		expect(activeRootStackRoutes(state).map((r) => r.name)).toEqual([
			"index",
			"projects/[id]/index",
		]);
		setRootStateReader(() => state);
		navigateToProjectLink({ id: "beta", export: false }, router);
		expect(calls).toEqual([["dismissTo", editorHref("beta")]]);
	});
});
