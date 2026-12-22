import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { router } from "expo-router";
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
jest.mock("expo-router", () => ({ router: { dismissTo: jest.fn() } }));
jest.mock("@/photos/photoImport", () => ({ importPhoto: jest.fn() }));

const link = "tuck://share?file=photo-1.png";

describe("redirectSystemPath", () => {
	beforeEach(() => {
		mockFiles.clear();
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

	test("leaves other links alone", () => {
		const other = "tuck://projects/abc";
		expect(redirectSystemPath({ path: other, initial: true })).toBe(other);
	});
});
