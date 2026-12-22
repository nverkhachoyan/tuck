/// <reference types="node" />
import assert from "node:assert/strict";
import { beforeEach, describe, jest, test } from "@jest/globals";
import storage from "../projectStorage";

// Files by path; a folder exists while something is in it.
const mockFiles = new Set<string>();

jest.mock("expo-file-system", () => {
	const join = (parts: (string | { uri: string })[]) =>
		parts.map((part) => (typeof part === "string" ? part : part.uri)).join("/");
	class File {
		uri: string;
		constructor(...parts: (string | { uri: string })[]) {
			this.uri = join(parts);
		}
		get name() {
			return this.uri.slice(this.uri.lastIndexOf("/") + 1);
		}
		get exists() {
			return mockFiles.has(this.uri);
		}
		delete() {
			mockFiles.delete(this.uri);
		}
		async move(to: File) {
			mockFiles.delete(this.uri);
			mockFiles.add(to.uri);
		}
		async copy(to: File) {
			mockFiles.add(to.uri);
		}
	}
	class Directory extends File {
		get exists() {
			return this.inside().length > 0;
		}
		inside() {
			return [...mockFiles].filter((path) => path.startsWith(`${this.uri}/`));
		}
		create() {}
		delete() {
			for (const path of this.inside()) mockFiles.delete(path);
		}
		list() {
			const names = new Map<string, boolean>();
			for (const path of this.inside()) {
				const [name, ...rest] = path.slice(this.uri.length + 1).split("/");
				names.set(name, rest.length > 0);
			}
			return [...names].map(([name, folder]) =>
				folder ? new Directory(this, name) : new File(this, name),
			);
		}
	}
	return { Directory, File, Paths: { cache: "cache", document: "document" } };
});

beforeEach(() => mockFiles.clear());

describe("native previews", () => {
	test("one kept by an older build is made again, and its folder removed", async () => {
		mockFiles.add("document/projects/a/original.jpg");
		mockFiles.add("cache/previews/a/original.jpg");
		mockFiles.add("cache/previews/gone/original.jpg");
		assert.equal(await storage.previewUrl("a", "original.jpg"), null);

		assert.deepEqual(await storage.listProjectIds(), ["a"]);
		assert.deepEqual([...mockFiles], ["document/projects/a/original.jpg"]);
	});

	test("follow their photo when it's copied, listed, and removed", async () => {
		mockFiles.add("document/projects/a/x.jpg");
		mockFiles.add("cache/made.jpg");
		const kept = "cache/previews-1280/a/x.jpg";
		assert.equal(
			await storage.storePreview("a", "x.jpg", "cache/made.jpg"),
			kept,
		);
		assert.equal(await storage.previewUrl("a", "x.jpg"), kept);

		await storage.copyImage("a", "x.jpg", "b");
		assert.equal(
			await storage.previewUrl("b", "x.jpg"),
			"cache/previews-1280/b/x.jpg",
		);
		await storage.removeProject("b");

		// Left without its photo, it's still listed, so it gets cleaned up.
		mockFiles.delete("document/projects/a/x.jpg");
		assert.deepEqual(await storage.listImages("a"), ["x.jpg"]);
		assert.deepEqual(await storage.listProjectIds(), ["a"]);
		await storage.removeImage("a", "x.jpg");
		assert.deepEqual([...mockFiles], []);
	});
});
