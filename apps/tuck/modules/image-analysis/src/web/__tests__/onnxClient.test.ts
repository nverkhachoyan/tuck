/// <reference types="node" />
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "@jest/globals";
import { askOnnx, type OnnxReply, postOnnx, releaseOnnx } from "../onnxClient";

class FakeWorker {
	static instances: FakeWorker[] = [];
	readonly url: string;
	readonly posted: object[] = [];
	terminated = false;
	private listeners = new Map<string, ((event: unknown) => void)[]>();

	constructor(url: string) {
		this.url = url;
		FakeWorker.instances.push(this);
	}

	addEventListener(type: string, listener: (event: unknown) => void) {
		const list = this.listeners.get(type) ?? [];
		list.push(listener);
		this.listeners.set(type, list);
	}

	postMessage(message: object) {
		this.posted.push(message);
	}

	terminate() {
		this.terminated = true;
	}

	emit(type: string, event: unknown) {
		for (const listener of this.listeners.get(type) ?? []) listener(event);
	}
}

const originalWorker = globalThis.Worker;

beforeEach(() => {
	FakeWorker.instances = [];
	globalThis.Worker = FakeWorker as unknown as typeof Worker;
});

afterEach(() => {
	releaseOnnx("objects", { type: "releaseObjects" });
	releaseOnnx("holeFill", { type: "releaseHoleFill" });
	releaseOnnx("salient", { type: "releaseSalient" });
	globalThis.Worker = originalWorker;
});

describe("onnxClient", () => {
	test("shares one worker across owners and terminates only after the last releases", async () => {
		const objectsPromise = askOnnx<OnnxReply>("objects", { type: "encode" });
		const fillPromise = askOnnx<OnnxReply>("holeFill", { type: "fill" });

		assert.equal(FakeWorker.instances.length, 1);
		const worker = FakeWorker.instances[0];
		assert.equal(worker.url, "/onnx-worker.js");
		assert.equal(worker.posted.length, 2);

		const [first, second] = worker.posted as { id: number }[];
		worker.emit("message", { data: { id: first.id } });
		worker.emit("message", { data: { id: second.id } });
		await Promise.all([objectsPromise, fillPromise]);

		// Releasing one owner frees only its session and leaves the worker alive.
		releaseOnnx("objects", { type: "releaseObjects" });
		assert.equal(worker.terminated, false);
		assert.deepEqual(worker.posted.at(-1), { type: "releaseObjects" });

		// Releasing the last owner terminates the shared worker.
		releaseOnnx("holeFill", { type: "releaseHoleFill" });
		assert.equal(worker.terminated, true);
	});

	test("keepWorker frees the owner's session without terminating until the next owner finishes", async () => {
		const encode = askOnnx<OnnxReply>("objects", { type: "encode" });
		const worker = FakeWorker.instances[0];
		const [{ id }] = worker.posted as { id: number }[];
		worker.emit("message", { data: { id } });
		await encode;

		releaseOnnx("objects", { type: "releaseObjects" }, { keepWorker: true });
		assert.equal(worker.terminated, false);
		assert.deepEqual(worker.posted.at(-1), { type: "releaseObjects" });

		const fill = askOnnx<OnnxReply>("holeFill", { type: "fill" });
		assert.equal(FakeWorker.instances.length, 1);
		const fillId = (worker.posted.at(-1) as { id: number }).id;
		worker.emit("message", { data: { id: fillId } });
		await fill;

		releaseOnnx("holeFill", { type: "releaseHoleFill" });
		assert.equal(worker.terminated, true);
	});

	test("releasing an owner cancels only its pending requests while another owner stays active", async () => {
		const encode = askOnnx<OnnxReply>("objects", { type: "encode" });
		const fill = askOnnx<OnnxReply>("holeFill", { type: "fill" });
		const worker = FakeWorker.instances[0];
		const [, fillMsg] = worker.posted as { id: number }[];

		releaseOnnx(
			"objects",
			{ type: "releaseObjects" },
			{ cancelMessage: "Stopped objects" },
		);

		await assert.rejects(encode, /Stopped objects/);
		assert.equal(worker.terminated, false);

		worker.emit("message", { data: { id: fillMsg.id } });
		await fill;

		postOnnx({ type: "releaseHoleFill" });
		assert.deepEqual(worker.posted.at(-1), { type: "releaseHoleFill" });
	});

	test("worker error terminates the worker and rejects every pending request", async () => {
		const encode = askOnnx<OnnxReply>("objects", { type: "encode" });
		const fill = askOnnx<OnnxReply>("holeFill", { type: "fill" });
		const worker = FakeWorker.instances[0];

		worker.emit("error", { message: "WASM crashed" });

		await assert.rejects(encode, /WASM crashed/);
		await assert.rejects(fill, /WASM crashed/);
		assert.equal(worker.terminated, true);

		// A later call starts a fresh worker.
		const next = askOnnx<OnnxReply>("holeFill", { type: "fill" });
		assert.equal(FakeWorker.instances.length, 2);
		const nextWorker = FakeWorker.instances[1];
		const [{ id }] = nextWorker.posted as { id: number }[];
		nextWorker.emit("message", { data: { id } });
		await next;
	});
});
