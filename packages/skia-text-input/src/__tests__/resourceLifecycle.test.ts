/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createResourceLifecycle } from "../resourceLifecycle.ts";

describe("createResourceLifecycle", () => {
	test("does not dispose a live useMemo resource across React Strict Mode double-mount", () => {
		const disposed: string[] = [];
		const pending: (() => void)[] = [];
		const lifecycle = createResourceLifecycle<string>(
			(r) => disposed.push(r),
			(cb) => pending.push(cb),
		);

		// Strict Mode: mount(R1) -> cleanup -> synchronous remount(R1)
		const cleanup1 = lifecycle.mount("R1");
		cleanup1();
		const cleanup2 = lifecycle.mount("R1");

		// Even after deferred unmount callbacks flush, R1 must stay alive
		for (const cb of pending.splice(0)) cb();
		assert.deepEqual(disposed, []);

		// Real unmount disposes R1 once deferred check runs
		cleanup2();
		assert.deepEqual(disposed, []);
		for (const cb of pending.splice(0)) cb();
		assert.deepEqual(disposed, ["R1"]);
	});

	test("disposes replaced resources once each and handles replacement to null", () => {
		const disposed: string[] = [];
		const pending: (() => void)[] = [];
		const lifecycle = createResourceLifecycle<string>(
			(r) => disposed.push(r),
			(cb) => pending.push(cb),
		);

		const cleanup1 = lifecycle.mount("R1");
		cleanup1();
		const cleanup2 = lifecycle.mount("R2");
		assert.deepEqual(disposed, ["R1"]);

		cleanup2();
		const cleanup3 = lifecycle.mount("R3");
		assert.deepEqual(disposed, ["R1", "R2"]);

		// Flushing deferred checks from earlier cleanups must not double-dispose
		for (const cb of pending.splice(0)) cb();
		assert.deepEqual(disposed, ["R1", "R2"]);

		// Replacing with null disposes R3 immediately
		cleanup3();
		const cleanup4 = lifecycle.mount(null);
		assert.deepEqual(disposed, ["R1", "R2", "R3"]);

		cleanup4();
		for (const cb of pending.splice(0)) cb();
		assert.deepEqual(disposed, ["R1", "R2", "R3"]);
	});
});
