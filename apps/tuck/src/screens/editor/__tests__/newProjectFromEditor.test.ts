import { describe, expect, jest, test } from "@jest/globals";
import { importTuckProject, leaveForHome } from "../newProjectFromEditor";

function harness(file: Uint8Array | null = new Uint8Array([1])) {
	const calls: string[] = [];
	const env = {
		pick: jest.fn(async () => {
			calls.push("pick");
			return file;
		}),
		save: jest.fn(async () => {
			calls.push("save");
		}),
		importArchive: jest.fn(async () => {
			calls.push("import");
		}),
		dismissTo: jest.fn((href: string) => {
			calls.push(`leave ${href}`);
		}),
		end: jest.fn(async () => {
			calls.push("end");
		}),
	};
	return { calls, env };
}

describe("importTuckProject", () => {
	test("picks in the same click, then saves, imports and leaves", async () => {
		const { calls, env } = harness();
		const done = importTuckProject(env);
		expect(calls).toEqual(["pick"]);
		await done;
		expect(calls).toEqual([
			"pick",
			"save",
			"import",
			"leave /?new=imported",
			"end",
		]);
	});

	test("a canceled file dialog leaves the editor as it was", async () => {
		const { calls, env } = harness(null);
		await importTuckProject(env);
		expect(calls).toEqual(["pick"]);
	});

	test("a file that can't be read stays in the editor", async () => {
		const { calls, env } = harness();
		env.importArchive.mockRejectedValue(new Error("Not a .tuck file"));
		await expect(importTuckProject(env)).rejects.toThrow("Not a .tuck file");
		expect(calls).toEqual(["pick", "save"]);
	});
});

test("From template… leaves for Home's picker, then ends the session", () => {
	const { calls, env } = harness();
	leaveForHome(env, "template");
	expect(calls).toEqual(["leave /?new=template", "end"]);
});
