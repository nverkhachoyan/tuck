/// <reference types="node" />
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
	existsSync,
	mkdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import http from "node:http";
import { join, resolve } from "node:path";
import type { Duplex } from "node:stream";
import { promisify } from "node:util";
import vm from "node:vm";
import { describe, test } from "@jest/globals";

const execFileAsync = promisify(execFile);
const REPO_ROOT = resolve(__dirname, "../../../..");
const VERIFY_WEB = join(REPO_ROOT, "scripts/verify-web.mjs");
const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

interface CdpMessage {
	id?: number;
	method?: string;
	params?: Record<string, unknown>;
}

interface MockWsClient {
	socket: Duplex;
	sendJson: (payload: unknown) => void;
	close: () => void;
}

function encodeWsFrame(opcode: number, payload: Buffer): Buffer {
	const len = payload.length;
	let header: Buffer;
	if (len < 126) {
		header = Buffer.from([0x80 | opcode, len]);
	} else if (len < 65536) {
		header = Buffer.alloc(4);
		header[0] = 0x80 | opcode;
		header[1] = 126;
		header.writeUInt16BE(len, 2);
	} else {
		header = Buffer.alloc(10);
		header[0] = 0x80 | opcode;
		header[1] = 127;
		header.writeBigUInt64BE(BigInt(len), 2);
	}
	return Buffer.concat([header, payload]);
}

function createMockCdpServer(options: {
	targetId: string;
	onCommand: (
		method: string,
		params: Record<string, unknown>,
		client: MockWsClient,
	) => Record<string, unknown>;
}) {
	const clients = new Set<MockWsClient>();
	let port = 0;

	const server = http.createServer((req, res) => {
		if (req.url === "/json/list") {
			res.writeHead(200, { "Content-Type": "application/json" });
			res.end(
				JSON.stringify([
					{
						id: options.targetId,
						type: "page",
						webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/page/${options.targetId}`,
					},
				]),
			);
			return;
		}
		res.writeHead(404);
		res.end();
	});

	server.on("upgrade", (req, socket) => {
		const key = req.headers["sec-websocket-key"];
		if (!key) {
			socket.destroy();
			return;
		}
		const accept = createHash("sha1")
			.update(`${key}${WS_GUID}`)
			.digest("base64");
		socket.write(
			[
				"HTTP/1.1 101 Switching Protocols",
				"Upgrade: websocket",
				"Connection: Upgrade",
				`Sec-WebSocket-Accept: ${accept}`,
				"",
				"",
			].join("\r\n"),
		);

		const client: MockWsClient = {
			socket,
			sendJson: (payload: unknown) => {
				if (socket.destroyed) return;
				socket.write(
					encodeWsFrame(0x1, Buffer.from(JSON.stringify(payload), "utf8")),
				);
			},
			close: () => {
				if (socket.destroyed) return;
				socket.write(encodeWsFrame(0x8, Buffer.alloc(0)));
				socket.end();
			},
		};
		clients.add(client);
		socket.on("error", () => {});

		let buffer = Buffer.alloc(0);
		socket.on("data", (chunk: Buffer) => {
			buffer = Buffer.concat([buffer, chunk]);
			while (buffer.length >= 2) {
				const opcode = buffer[0] & 0x0f;
				const masked = (buffer[1] & 0x80) !== 0;
				let payloadLen = buffer[1] & 0x7f;
				let offset = 2;
				if (payloadLen === 126) {
					if (buffer.length < 4) return;
					payloadLen = buffer.readUInt16BE(2);
					offset = 4;
				} else if (payloadLen === 127) {
					if (buffer.length < 10) return;
					payloadLen = Number(buffer.readBigUInt64BE(2));
					offset = 10;
				}
				const maskLen = masked ? 4 : 0;
				if (buffer.length < offset + maskLen + payloadLen) return;
				const mask = masked ? buffer.subarray(offset, offset + 4) : null;
				const payload = Buffer.from(
					buffer.subarray(offset + maskLen, offset + maskLen + payloadLen),
				);
				buffer = buffer.subarray(offset + maskLen + payloadLen);

				if (mask) {
					for (let i = 0; i < payload.length; i++) {
						payload[i] ^= mask[i % 4];
					}
				}
				if (opcode === 0x8) {
					client.close();
					return;
				}
				if (opcode === 0x9) {
					socket.write(encodeWsFrame(0xa, payload));
					continue;
				}
				if (opcode !== 0x1) continue;

				const msg = JSON.parse(payload.toString("utf8")) as CdpMessage;
				if (msg.id !== undefined && msg.method) {
					const result = options.onCommand(
						msg.method,
						msg.params ?? {},
						client,
					);
					client.sendJson({ id: msg.id, result });
				}
			}
		});
		socket.on("close", () => clients.delete(client));
	});

	return {
		start: async () => {
			await new Promise<void>((res) => server.listen(0, "127.0.0.1", res));
			const addr = server.address();
			assert.ok(addr && typeof addr === "object");
			port = addr.port;
			return port;
		},
		clients,
		stop: async () => {
			for (const c of clients) c.close();
			await new Promise<void>((res) => server.close(() => res()));
		},
	};
}

async function runVerify(args: string[]) {
	try {
		const { stdout, stderr } = await execFileAsync(process.execPath, [
			VERIFY_WEB,
			...args,
		]);
		return { code: 0, stdout, stderr };
	} catch (err) {
		const e = err as { code?: number; stdout?: string; stderr?: string };
		return {
			code: typeof e.code === "number" ? e.code : 1,
			stdout: e.stdout ?? "",
			stderr: e.stderr ?? "",
		};
	}
}

async function waitUntil(
	predicate: () => boolean,
	timeoutMs = 5_000,
): Promise<void> {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		if (predicate()) return;
		await new Promise((r) => setTimeout(r, 25));
	}
	throw new Error("Timed out waiting for condition");
}

describe("scripts/verify-web.mjs session watcher and fail-loud tracking", () => {
	test("persists errors across reloads, tracks Closure-minified CanvasKit handles, fails loud when tracker/watcher is missing, and exits on disconnect", async () => {
		const session = `jest-verify-web-${process.pid}-${Date.now()}`;
		const dir = `/tmp/tuck-verify-${session}`;
		const targetId = "TARGET-1";

		let registeredScript = "";
		let watcherClient: MockWsClient | null = null;
		let evalResult: Record<string, unknown> = {};

		const cdp = createMockCdpServer({
			targetId,
			onCommand: (method, params, client) => {
				if (method === "Page.addScriptToEvaluateOnNewDocument") {
					registeredScript = String(params.source ?? "");
					watcherClient = client;
					return { identifier: "1" };
				}
				if (method === "Runtime.evaluate") {
					return { result: { value: evalResult } };
				}
				return {};
			},
		});

		const port = await cdp.start();
		mkdirSync(dir, { recursive: true });
		const watcher = spawn(
			process.execPath,
			[
				VERIFY_WEB,
				"__watch-session",
				session,
				String(port),
				targetId,
				"1",
				"0",
			],
			{ stdio: "ignore" },
		);
		let watcherExited = false;
		watcher.once("exit", () => {
			watcherExited = true;
		});

		try {
			const readyPath = join(dir, "watcher-ready.json");
			await waitUntil(() => existsSync(readyPath));
			const ready = JSON.parse(readFileSync(readyPath, "utf8")) as {
				ok: boolean;
				pid: number;
			};
			assert.equal(ready.ok, true);
			assert.equal(ready.pid, watcher.pid);
			assert.ok(registeredScript.includes("window.__tuckVerify"));
			assert.ok(watcherClient !== null);

			writeFileSync(
				join(dir, "session.json"),
				JSON.stringify({
					session,
					chromePid: process.pid,
					serverPid: null,
					watcherPid: watcher.pid,
					cdpPort: port,
					targetId,
					url: "http://127.0.0.1:8083/",
					width: 1280,
					height: 800,
					dpr: 2,
					mobile: false,
					trackCanvaskit: true,
					profileDir: join(dir, "profile"),
				}),
			);

			// 1. Verify initScript tracks both Closure-minified (Fd) and unminified ($$) CanvasKit handles
			//    and reports errors to __tuckVerifyReport.
			const reported: string[] = [];
			const sandbox: Record<string, unknown> = {
				console: { error: () => {} },
				performance: { now: () => 42 },
				location: { href: "http://127.0.0.1:8083/projects/demo" },
				addEventListener: () => {},
				queueMicrotask,
				__tuckVerifyReport: (payload: string) => reported.push(payload),
			};
			sandbox.window = sandbox;
			vm.runInNewContext(registeredScript, sandbox);

			const verifyObj = sandbox.__tuckVerify as {
				errors: Array<{ id: string; kind: string; msg: string }>;
				handles: Array<{ name: string; count: { value: number } }>;
				trackCanvaskit: boolean;
			};
			assert.equal(verifyObj.trackCanvaskit, true);
			(sandbox.console as { error: (...a: unknown[]) => void }).error(
				"pre-reload-boom",
			);
			assert.equal(reported.length, 1);

			// Exercise Object.create inside the VM context for both Embind layouts.
			vm.runInNewContext(
				`
				function Paint() {}
				Paint.prototype.isDeleted = function() { return false; };
				const liveCount = { value: 1 };
				const freedCount = { value: 0 };
				Object.create(Paint.prototype, { Fd: { value: { count: liveCount }, writable: true } });
				Object.create(Paint.prototype, { Fd: { value: { count: freedCount }, writable: true } });

				function Image() {}
				Image.prototype.$$ = {};
				const unminifiedCount = { value: 1 };
				Object.create(Image.prototype, { $$: { value: { count: unminifiedCount }, writable: true } });
				`,
				sandbox,
			);
			const liveNames = Array.from(
				verifyObj.handles.filter((h) => h.count.value > 0),
				(h) => h.name,
			);
			assert.deepEqual(liveNames, ["Paint", "Image"]);

			// 2. Deliver pre-reload error via CDP bindingCalled; confirm doctor merges pre- and post-reload errors.
			(watcherClient as MockWsClient).sendJson({
				method: "Runtime.bindingCalled",
				params: { name: "__tuckVerifyReport", payload: reported[0] },
			});
			await waitUntil(() => existsSync(join(dir, "errors.jsonl")));

			evalResult = {
				url: "http://127.0.0.1:8083/projects/demo",
				title: "Tuck",
				viewport: { width: 1280, height: 800, dpr: 2 },
				canvas: null,
				tracker: {
					hasVerifyObject: true,
					hasReportBinding: true,
					trackCanvaskit: true,
				},
				liveErrors: [
					{
						id: "doc2:1",
						kind: "error",
						msg: "Error: post-reload-boom",
						t: 99,
						url: "http://127.0.0.1:8083/projects/demo",
					},
				],
			};
			const docMerged = await runVerify(["doctor", "--session", session]);
			assert.equal(docMerged.code, 0);
			const docMergedJson = JSON.parse(docMerged.stdout);
			assert.equal(docMergedJson.ok, false);
			assert.equal(docMergedJson.watcherAlive, true);
			assert.equal(docMergedJson.trackerAttached, true);
			assert.deepEqual(
				docMergedJson.errors.map((e: { msg: string }) => e.msg),
				["pre-reload-boom", "Error: post-reload-boom"],
			);

			// 3. Missing window.__tuckVerify fails loud in doctor, snapshot, and memory --canvaskit.
			evalResult = {
				url: "http://127.0.0.1:8083/projects/demo",
				title: "Tuck",
				viewport: { width: 1280, height: 800, dpr: 2 },
				canvas: null,
				elements: [],
				tracker: {
					hasVerifyObject: false,
					hasReportBinding: false,
					trackCanvaskit: false,
				},
				liveErrors: [],
				gcAvailable: true,
			};
			const docMissing = await runVerify(["doctor", "--session", session]);
			assert.equal(docMissing.code, 0);
			const docMissingJson = JSON.parse(docMissing.stdout);
			assert.equal(docMissingJson.ok, false);
			assert.equal(docMissingJson.trackerAttached, false);
			assert.match(docMissingJson.trackerError, /window\.__tuckVerify/);

			const snapMissing = await runVerify(["snapshot", "--session", session]);
			assert.equal(snapMissing.code, 0);
			const snapMissingJson = JSON.parse(snapMissing.stdout);
			assert.equal(snapMissingJson.ok, false);
			assert.equal(snapMissingJson.trackerAttached, false);

			const memMissing = await runVerify([
				"memory",
				"--canvaskit",
				"--session",
				session,
			]);
			assert.notEqual(memMissing.code, 0);
			const memMissingJson = JSON.parse(memMissing.stderr);
			assert.equal(memMissingJson.ok, false);
			assert.match(
				memMissingJson.error,
				/CanvasKit handle tracking is not active/,
			);

			// 4. Disconnecting the CDP WebSocket causes the watcher to exit automatically (no orphan),
			//    and doctor / memory --canvaskit then fail loud with watcherAlive: false.
			(watcherClient as MockWsClient).close();
			await waitUntil(() => watcherExited);

			evalResult = {
				url: "http://127.0.0.1:8083/projects/demo",
				title: "Tuck",
				viewport: { width: 1280, height: 800, dpr: 2 },
				canvas: null,
				tracker: {
					hasVerifyObject: true,
					hasReportBinding: true,
					trackCanvaskit: true,
				},
				liveErrors: [],
				gcAvailable: true,
				totalLiveHandles: 0,
				byType: {},
				sampleStacks: [],
			};
			const docDeadWatcher = await runVerify(["doctor", "--session", session]);
			assert.equal(docDeadWatcher.code, 0);
			const docDeadWatcherJson = JSON.parse(docDeadWatcher.stdout);
			assert.equal(docDeadWatcherJson.ok, false);
			assert.equal(docDeadWatcherJson.watcherAlive, false);
			assert.match(docDeadWatcherJson.trackerError, /Session watcher/);

			const memDeadWatcher = await runVerify([
				"memory",
				"--canvaskit",
				"--session",
				session,
			]);
			assert.notEqual(memDeadWatcher.code, 0);
		} finally {
			if (!watcherExited && watcher.pid) {
				try {
					process.kill(watcher.pid, "SIGKILL");
				} catch {}
			}
			await cdp.stop();
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
