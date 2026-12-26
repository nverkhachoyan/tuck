import {
	afterEach,
	beforeEach,
	describe,
	expect,
	jest,
	test,
} from "@jest/globals";
import type { ChangeElsewhere } from "../projectContract";
import storage from "../projectStorage.web";

const mockRun = jest.fn<(...args: unknown[]) => Promise<unknown>>();
jest.mock("@/platform/indexedDb", () => ({
	createIndexedDatabase: () => ({
		run: (...args: unknown[]) => mockRun(...args),
	}),
}));

type Listener = (event: { data: ChangeElsewhere }) => void;
const posted: ChangeElsewhere[] = [];
const messageListeners = new Set<Listener>();

class FakeBroadcastChannel {
	postMessage(change: ChangeElsewhere) {
		posted.push(change);
	}
	addEventListener(_type: string, listener: Listener) {
		messageListeners.add(listener);
	}
	removeEventListener(_type: string, listener: Listener) {
		messageListeners.delete(listener);
	}
}

const visibilityListeners = new Set<() => void>();
const fakeDocument = {
	visibilityState: "visible",
	addEventListener: (_type: string, listener: () => void) =>
		visibilityListeners.add(listener),
	removeEventListener: (_type: string, listener: () => void) =>
		visibilityListeners.delete(listener),
};
const fakeNavigator = {
	locks: {
		request: (
			_name: string,
			_options: unknown,
			work: (lock: object) => Promise<void>,
		) => work({}),
	},
};

const replaced = ["BroadcastChannel", "document", "navigator"].map(
	(name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const,
);

beforeEach(() => {
	posted.length = 0;
	mockRun.mockReset().mockResolvedValue(undefined);
	for (const [name, value] of [
		["BroadcastChannel", FakeBroadcastChannel],
		["document", fakeDocument],
		["navigator", fakeNavigator],
	] as const) {
		Object.defineProperty(globalThis, name, { value, configurable: true });
	}
});

afterEach(() => {
	for (const [name, descriptor] of replaced) {
		if (descriptor) Object.defineProperty(globalThis, name, descriptor);
		else Reflect.deleteProperty(globalThis, name);
	}
});

test("commits a save at once, as a page being reloaded has no time left", async () => {
	const calls: string[] = [];
	const transaction = {
		objectStore: () => ({ put: (value: string) => calls.push(value) }),
		commit: () => calls.push("commit"),
	};
	mockRun.mockImplementation(async (_stores, _mode, work) =>
		(work as (t: typeof transaction) => unknown)(transaction),
	);
	await storage.writeProjectFile("a", "project", "summary");
	expect(calls).toEqual(["summary", "project", "commit"]);
});

describe("telling other tabs", () => {
	test("says a project was saved only once it is", async () => {
		let commit = () => {};
		mockRun.mockReturnValue(
			new Promise<void>((resolve) => {
				commit = resolve;
			}),
		);
		const writing = storage.writeProjectFile("a", "{}", "{}");
		expect(posted).toEqual([]);
		commit();
		await writing;
		expect(posted).toEqual([{ type: "saved", id: "a" }]);
	});

	test("says so after a failed save too, to undo what was withheld for it", async () => {
		mockRun.mockRejectedValue(new Error("Disk full"));
		await expect(storage.writeProjectFile("a", "{}", "{}")).rejects.toThrow(
			"Disk full",
		);
		expect(posted).toEqual([{ type: "saved", id: "a" }]);
	});

	test("says a project was removed, but not that a leftover was", async () => {
		await storage.removeProject("a");
		expect(posted).toEqual([{ type: "saved", id: "a" }]);
		await storage.removeInactiveProject("b", () => true);
		expect(posted).toHaveLength(1);
	});

	test("passes on what they say, and that some may be missed once shown again", () => {
		const heard: ChangeElsewhere[] = [];
		const stop = storage.subscribeElsewhere((change) => heard.push(change));
		for (const listener of messageListeners) {
			listener({ data: { type: "saving", id: "a" } });
		}
		fakeDocument.visibilityState = "hidden";
		for (const listener of visibilityListeners) listener();
		fakeDocument.visibilityState = "visible";
		for (const listener of visibilityListeners) listener();
		expect(heard).toEqual([{ type: "saving", id: "a" }, { type: "missed" }]);
		stop();
		expect(messageListeners.size + visibilityListeners.size).toBe(0);
	});
});
