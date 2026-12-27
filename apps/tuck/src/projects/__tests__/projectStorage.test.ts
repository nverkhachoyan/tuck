/// <reference types="node" />
import assert from "node:assert/strict";
import { beforeEach, describe, jest, test } from "@jest/globals";
import storage from "../projectStorage";

// Files by path -> contents; a folder exists while something is in it.
const mockFiles = new Map<string, string>();
const mockDirs = new Set<string>();
const ops: string[] = [];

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
		get size() {
			return mockFiles.get(this.uri)?.length ?? 0;
		}
		get modificationTime() {
			return 12345;
		}
		delete() {
			mockFiles.delete(this.uri);
		}
		async write(content: string) {
			const parent = this.uri.slice(0, this.uri.lastIndexOf("/"));
			if (
				!mockDirs.has(parent) &&
				![...mockFiles.keys()].some((p) => p.startsWith(`${parent}/`))
			) {
				throw new Error(`Missing directory ${parent}`);
			}
			ops.push(`write:${this.name}:${content.length}`);
			mockFiles.set(this.uri, content);
		}
		async text() {
			const content = mockFiles.get(this.uri);
			if (content === undefined) throw new Error("Missing file");
			return content;
		}
		async move(to: File) {
			ops.push(`move:${this.name}->${to.name}`);
			const content = mockFiles.get(this.uri) ?? "";
			mockFiles.delete(this.uri);
			mockFiles.set(to.uri, content);
		}
		async copy(to: File) {
			mockFiles.set(to.uri, mockFiles.get(this.uri) ?? "");
		}
	}
	class Directory extends File {
		get exists() {
			return mockDirs.has(this.uri) || this.inside().length > 0;
		}
		inside() {
			return [...mockFiles.keys()].filter((path) =>
				path.startsWith(`${this.uri}/`),
			);
		}
		create() {
			ops.push(`mkdir:${this.uri}`);
			mockDirs.add(this.uri);
		}
		delete() {
			mockDirs.delete(this.uri);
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

beforeEach(() => {
	mockFiles.clear();
	mockDirs.clear();
	ops.length = 0;
});

describe("native previews", () => {
	test("one kept by an older build is made again, and its folder removed", async () => {
		mockFiles.set("document/projects/a/original.jpg", "img");
		mockFiles.set("cache/previews/a/original.jpg", "img");
		mockFiles.set("cache/previews/gone/original.jpg", "img");
		assert.equal(await storage.previewUrl("a", "original.jpg"), null);

		assert.deepEqual(await storage.listProjectIds(), ["a"]);
		assert.deepEqual(
			[...mockFiles.keys()],
			["document/projects/a/original.jpg"],
		);
	});

	test("follow their photo when it's copied, listed, and removed", async () => {
		mockFiles.set("document/projects/a/x.jpg", "img");
		mockFiles.set("cache/made.jpg", "img");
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
		assert.deepEqual([...mockFiles.keys()], []);
	});
});

describe("native project writes", () => {
	test("writes draft and empties summary before moving asynchronously, and skips repeat mkdir", async () => {
		await storage.writeProjectFile("p1", '{"a":1}', '{"s":1}');
		assert.equal(mockFiles.get("document/projects/p1/project.json"), '{"a":1}');
		assert.equal(await storage.readSummary("p1"), '{"s":1}');
		assert.deepEqual(ops, [
			"mkdir:document/projects/p1",
			"write:project.json.tmp:7",
			"write:summary.txt:0",
			"move:project.json.tmp->project.json",
			"write:summary.txt:15",
		]);

		ops.length = 0;
		await storage.writeProjectFile("p1", '{"a":22}', '{"s":2}');
		assert.equal(
			mockFiles.get("document/projects/p1/project.json"),
			'{"a":22}',
		);
		assert.equal(await storage.readSummary("p1"), '{"s":2}');
		assert.deepEqual(ops, [
			"write:project.json.tmp:8",
			"write:summary.txt:0",
			"move:project.json.tmp->project.json",
			"write:summary.txt:15",
		]);

		// Recreates directory if removed externally.
		mockDirs.delete("document/projects/p1");
		mockFiles.clear();
		ops.length = 0;
		await storage.writeProjectFile("p1", '{"a":333}', '{"s":3}');
		assert.equal(
			mockFiles.get("document/projects/p1/project.json"),
			'{"a":333}',
		);
		assert.equal(ops[0], "mkdir:document/projects/p1");
		await storage.removeProject("p1");
	});
});
