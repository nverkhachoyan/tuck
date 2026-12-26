import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";
import type { ChangeElsewhere } from "@/projects/projectContract";
import type { ProjectSummary } from "@/projects/projectFile";
import { useHomeProjects } from "../useHomeProjects";

const mockStored = new Map<string, ProjectSummary>();
const mockListeners = new Set<(change: ChangeElsewhere) => void>();
const mockListProjects = jest.fn(async () => [...mockStored.values()]);
const mockListProject = jest.fn(
	async (id: string) => mockStored.get(id) ?? null,
);
let mockSessionOpen = false;

jest.mock("@/projects/projectService", () => ({
	projects: {
		listProjects: () => mockListProjects(),
		listProject: (id: string) => mockListProject(id),
		subscribeThumbnailWithheld: () => () => {},
		subscribeElsewhere: (listener: (change: ChangeElsewhere) => void) => {
			mockListeners.add(listener);
			return () => mockListeners.delete(listener);
		},
	},
}));
jest.mock("@/session/appSession", () => ({
	end: async () => {},
	hasSavedSession: () => false,
	hasOpenSession: () => mockSessionOpen,
	updateThumbnail: async () => null,
}));
const mockEditListeners = new Set<(id: string) => void>();
jest.mock("@/session/useProjectSession", () => ({
	subscribeToSessionEdits: (listener: (id: string) => void) => {
		mockEditListeners.add(listener);
		return () => mockEditListeners.delete(listener);
	},
	useHasOpenSession: () => false,
}));
jest.mock("@/photos/photoImport", () => ({}));
jest.mock("@/photos/sharedPhoto", () => ({
	listenForLaunchedPhotos: () => () => {},
}));
jest.mock("@/projects/projectTransfer", () => ({}));
jest.mock("expo-router", () => {
	const { useEffect } = jest.requireActual<typeof import("react")>("react");
	return {
		useFocusEffect: (effect: () => () => void) => useEffect(effect, [effect]),
		useIsFocused: () => true,
		useLocalSearchParams: () => ({}),
		useRouter: () => ({}),
	};
});

function project(id: string, updatedAt: number, thumbnail: string | null) {
	return {
		id,
		status: "ready" as const,
		createdAt: 0,
		updatedAt,
		width: 100,
		height: 100,
		kind: "Photo" as const,
		layerCount: 1,
		label: id,
		thumbnail,
		thumbnailOutdated: thumbnail === null,
	};
}

const tell = (...changes: ChangeElsewhere[]) =>
	act(async () => {
		for (const change of changes) {
			for (const listener of mockListeners) listener(change);
		}
	});

async function renderHome() {
	const hook = await renderHook(
		(props: { renaming: boolean }) => useHomeProjects(props),
		{ initialProps: { renaming: false } },
	);
	const shown = () =>
		hook.result.current.projects.map((listed) => [
			listed.id,
			listed.status === "ready" ? listed.thumbnail : undefined,
		]);
	return { ...hook, shown };
}

beforeEach(() => {
	mockStored.clear();
	mockSessionOpen = false;
	mockStored.set("b", project("b", 2, "b1"));
	mockStored.set("a", project("a", 1, "a1"));
	jest.clearAllMocks();
});

test("hides an open project's picture at its first edit, before it's saved", async () => {
	const { shown } = await renderHome();
	await act(async () => {
		for (const listener of mockEditListeners) listener("a");
	});
	expect(shown()).toEqual([
		["b", "b1"],
		["a", null],
	]);
	expect(mockListProject).not.toHaveBeenCalled();
});

describe("what another tab changes", () => {
	test("hides a picture as its project is saved, then shows the new one", async () => {
		const { shown } = await renderHome();
		expect(shown()).toEqual([
			["b", "b1"],
			["a", "a1"],
		]);

		await tell({ type: "saving", id: "a" });
		expect(shown()).toEqual([
			["b", "b1"],
			["a", null],
		]);
		expect(mockListProject).not.toHaveBeenCalled();

		mockStored.set("a", project("a", 3, "a2"));
		await tell({ type: "saved", id: "a" });
		expect(shown()).toEqual([
			["a", "a2"],
			["b", "b1"],
		]);
		expect(mockListProjects).toHaveBeenCalledTimes(1);
	});

	test("lists a new project and drops a deleted one", async () => {
		const { shown } = await renderHome();
		mockStored.set("c", project("c", 3, "c1"));
		mockStored.delete("a");
		await tell({ type: "saved", id: "c" }, { type: "saved", id: "a" });
		expect(shown()).toEqual([
			["c", "c1"],
			["b", "b1"],
		]);
	});

	test("reads a project once more after many quick saves, and no other", async () => {
		await renderHome();
		await tell(
			...Array.from(
				{ length: 20 },
				() => ({ type: "saved", id: "a" }) as const,
			),
		);
		expect(mockListProject.mock.calls.map(([id]) => id)).toEqual(["a", "a"]);
		expect(mockListProjects).toHaveBeenCalledTimes(1);
	});

	test("isn't undone by a list that was read before it", async () => {
		const { shown } = await renderHome();
		let finish = () => {};
		const older = [...mockStored.values()];
		mockListProjects.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					finish = () => resolve(older);
				}),
		);
		await tell({ type: "missed" });
		mockStored.set("a", project("a", 3, null));
		await tell({ type: "saving", id: "a" }, { type: "saved", id: "a" });
		await act(async () => finish());
		expect(shown()).toEqual([
			["a", null],
			["b", "b1"],
		]);
	});

	test("moves no card while one is being renamed", async () => {
		const { shown, rerender } = await renderHome();
		await rerender({ renaming: true });
		mockStored.set("a", project("a", 3, null));
		await tell({ type: "saving", id: "a" }, { type: "saved", id: "a" });
		expect(shown()).toEqual([
			["b", "b1"],
			["a", null],
		]);
		await rerender({ renaming: false });
		expect(shown()).toEqual([
			["a", null],
			["b", "b1"],
		]);
	});

	test("is listed again when the tab may have missed some, unless a project is open", async () => {
		const { shown } = await renderHome();
		mockStored.set("a", project("a", 3, "a2"));
		mockSessionOpen = true;
		await tell({ type: "missed" });
		expect(shown()[1]).toEqual(["a", "a1"]);
		mockSessionOpen = false;
		await tell({ type: "missed" });
		expect(shown()).toContainEqual(["a", "a2"]);
	});
});
