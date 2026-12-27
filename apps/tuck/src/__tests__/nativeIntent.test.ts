import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { router } from "expo-router";
import { editorHref } from "@/projects/projectRoute";
import { setRootStateReader } from "@/screens/editor/projectLink";
import { redirectSystemPath } from "../app/+native-intent";

const mockFiles = new Set<string>();

jest.mock("expo-file-system", () => ({
	File: class {
		name: string;
		constructor(_folder: unknown, name: string) {
			this.name = name;
		}
		get exists() {
			return mockFiles.has(this.name);
		}
	},
	Directory: class {},
	Paths: { cache: "", appleSharedContainers: { group: "file:///group" } },
}));
jest.mock("expo-linking", () => ({
	parse: (url: string) => {
		const { hostname, searchParams } = new URL(url);
		return { hostname, queryParams: Object.fromEntries(searchParams) };
	},
}));
jest.mock("expo-router", () => ({
	router: { dismissTo: jest.fn(), push: jest.fn() },
}));
jest.mock("@/photos/photoImport", () => ({ importPhoto: jest.fn() }));
jest.mock("@/ui/overlays/Modal", () => ({ dismissOpenModals: jest.fn() }));

const link = "tuck://share?file=photo-1.png";

describe("redirectSystemPath", () => {
	beforeEach(() => {
		mockFiles.clear();
		setRootStateReader(null);
		jest.mocked(router.dismissTo).mockClear();
		jest.mocked(router.push).mockClear();
	});

	test("opens a photo whose share started the app", () => {
		mockFiles.add("photo-1.png");
		expect(redirectSystemPath({ path: link, initial: true })).toBe(
			"/?shared=photo-1.png",
		);
	});

	test("opens home when Android restarts the app with a link already used", () => {
		expect(redirectSystemPath({ path: link, initial: true })).toBe("/");
	});

	test("sends a photo shared to the running app to home", () => {
		expect(redirectSystemPath({ path: link, initial: false })).toBe(null);
		expect(router.dismissTo).toHaveBeenCalledWith({
			pathname: "/",
			params: { shared: "photo-1.png" },
		});
	});

	test("passes a cold-start project link through so the anchored stack seeds Home behind it", () => {
		const project = "tuck://projects/abc";
		expect(redirectSystemPath({ path: project, initial: true })).toBe(project);
		expect(router.dismissTo).not.toHaveBeenCalled();
		expect(router.push).not.toHaveBeenCalled();
	});

	test("handles a warm project link directly without stacking editors", () => {
		setRootStateReader(
			() =>
				({
					index: 0,
					routes: [
						{
							name: "__root",
							state: {
								index: 1,
								routes: [
									{ name: "index" },
									{ name: "projects/[id]/index", params: { id: "first" } },
								],
							},
						},
					],
				}) as never,
		);
		expect(
			redirectSystemPath({ path: "tuck://projects/second", initial: false }),
		).toBe(null);
		expect(router.dismissTo).toHaveBeenCalledWith(editorHref("second"));
		expect(router.push).not.toHaveBeenCalled();
	});

	test("leaves non-project, non-share links alone", () => {
		const settings = "tuck://settings";
		expect(redirectSystemPath({ path: settings, initial: false })).toBe(
			settings,
		);
	});
});
