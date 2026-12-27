#!/usr/bin/env node
/**
 * Zero-dependency headless Chrome / CDP helper for verifying Tuck on web.
 *
 * Uses Node 24's built-in fetch and WebSocket. Never touches port 8081.
 * Run `node scripts/verify-web.mjs --help` for commands and flags.
 */

import { spawn } from "node:child_process";
import {
	appendFileSync,
	existsSync,
	mkdirSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import http from "node:http";
import net from "node:net";
import { extname, join, resolve } from "node:path";

const REPO_ROOT = resolve(import.meta.dirname, "..");
const DIST_DIR = join(REPO_ROOT, "apps/tuck/dist");
const DEFAULT_SESSION = "default";
const WATCHER_BINDING = "__tuckVerifyReport";
const MAX_ERRORS = 200;
const CDP_PORTS = [9333, 9334, 9335, 9336, 9337, 9338, 9339];
const EXPORT_PORTS = [8083, 8084, 8085, 8086, 8087, 8088, 8089];

const HELP = `Usage: node scripts/verify-web.mjs <command> [options]

Commands:
  start         Launch headless Chrome in an isolated profile and open Tuck
                  --url <url>            URL to open (never port 8081)
                  --serve-export         Serve apps/tuck/dist with Vercel rewrites on a free agent port
                  --export-port <port>   Port for --serve-export (default: first free in 8083-8099)
                  --cdp-port <port>      CDP port (default: first free in 9333-9339)
                  --width <px>           Viewport width (default: 1280; use 390 for phone)
                  --height <px>          Viewport height (default: 800; use 844 for phone)
                  --dpr <n>              Device pixel ratio (default: 2)
                  --mobile               Enable mobile touch emulation
                  --track-canvaskit      Launch with --expose-gc and CanvasKit handle tracker
                  --wait-text <text>     Wait up to 30s for text to appear after load
  doctor        Read-only health check (PIDs, watcher, CDP, URL, viewport, canvas, errors)
  navigate      Navigate active target to --url <url> (never port 8081)
  snapshot      List visible interactive elements, canvas bounds, URL, and errors
  click         Click by --label <aria-label> | --text <text> | --selector <css> | --xy <x,y>
  drag          Multi-step trusted mouse drag:
                  --from <x,y> --to <x,y>  OR  --canvas-from <u,v> --canvas-to <u,v> (0..1)
                  --steps <n> (default: 12)  --modifiers <alt,shift,meta,ctrl>
  type          Type --text <str> or press --key <Key> [--modifiers <alt,shift,meta,ctrl>]
  inject-file   Inject local image file(s) into expo-image-picker, or dispatch a drop/paste:
                  --file <path> [--file <path> ...]
                  (--trigger-label <aria-label> | --trigger-text <text> | --drop [--xy <x,y>] | --paste)
  screenshot    Save viewport PNG to --out <path>
  canvas-read   Read full-res Skia canvas pixels (rAF -> setTimeout drawImage):
                  [--sample <u,v> ...]  [--out <path>]
  memory        Capture Chrome memory diagnostics:
                  --webgl                CDP memory-infra dump (webgl/offscreen_context_*, gpu/shared_images)
                  --canvaskit            Force GC and report live CanvasKit handles (needs --track-canvaskit)
  eval          Evaluate JS --expr <js> and print JSON result
  cleanup       Stop ONLY processes started by this session and remove its scratch dir (keeps evidence)

Global options:
  --session <name>   Session name for parallel runs (default: "${DEFAULT_SESSION}")
  --help, -h         Show this help
`;

function sessionDir(session) {
	return `/tmp/tuck-verify-${session.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
}

function sessionFile(session) {
	return join(sessionDir(session), "session.json");
}

function watcherReadyFile(session) {
	return join(sessionDir(session), "watcher-ready.json");
}

function errorsFile(session) {
	return join(sessionDir(session), "errors.jsonl");
}

function writeFileAtomic(filePath, content) {
	const tmp = `${filePath}.${process.pid}.tmp`;
	writeFileSync(tmp, content);
	renameSync(tmp, filePath);
}

function fail(message, hint) {
	const out = { ok: false, error: message, ...(hint ? { hint } : {}) };
	console.error(JSON.stringify(out, null, 2));
	process.exit(1);
}

function parseArgs(argv) {
	const [command, ...rest] = argv;
	const flags = {};
	for (let i = 0; i < rest.length; i++) {
		const arg = rest[i];
		if (!arg.startsWith("--")) {
			if (arg === "-h") flags.help = true;
			continue;
		}
		const key = arg.slice(2);
		const next = rest[i + 1];
		const isValue = next !== undefined && !next.startsWith("--");
		if (key === "sample") {
			if (!isValue)
				fail("--sample requires <u,v>", "Example: --sample 0.5,0.5");
			flags.sample = [...(flags.sample ?? []), next];
			i++;
		} else if (key === "file") {
			if (!isValue) fail("--file requires <path>", "Example: --file photo.jpg");
			flags.file = [...(flags.file ?? []), next];
			i++;
		} else if (isValue) {
			flags[key] = next;
			i++;
		} else {
			flags[key] = true;
		}
	}
	return { command, flags };
}

function assertNotPort8081(urlString) {
	let parsed;
	try {
		parsed = new URL(urlString);
	} catch {
		fail(`Invalid URL: ${urlString}`);
	}
	if (parsed.port === "8081") {
		fail(
			"Refusing to touch port 8081 (reserved for the user's Metro server).",
			"Start Metro on an agent port in 8082-8099 (e.g. `pnpm web --port 8082`) or pass --serve-export.",
		);
	}
}

function findChrome() {
	if (process.env.CHROME_BIN && existsSync(process.env.CHROME_BIN)) {
		return process.env.CHROME_BIN;
	}
	const candidates = [
		"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
		"/Applications/Chromium.app/Contents/MacOS/Chromium",
		"/usr/bin/google-chrome",
		"/usr/bin/chromium",
		"/usr/bin/chromium-browser",
	];
	for (const candidate of candidates) {
		if (existsSync(candidate)) return candidate;
	}
	fail(
		"Could not find Chrome or Chromium binary.",
		"Install Chrome or set CHROME_BIN=/path/to/chrome.",
	);
}

function isPortFree(port) {
	return new Promise((resolveFree) => {
		const server = net.createServer();
		server.once("error", () => resolveFree(false));
		server.once("listening", () => server.close(() => resolveFree(true)));
		server.listen(port, "127.0.0.1");
	});
}

async function pickFreePort(candidates, explicit, label) {
	if (explicit !== undefined) {
		const port = Number(explicit);
		if (!Number.isInteger(port) || port === 8081) {
			fail(`Invalid ${label} port: ${explicit} (never use 8081).`);
		}
		if (!(await isPortFree(port))) {
			fail(`${label} port ${port} is already in use.`);
		}
		return port;
	}
	for (const port of candidates) {
		if (await isPortFree(port)) return port;
	}
	fail(`No free ${label} port found in ${candidates.join(", ")}.`);
}

function isPidAlive(pid) {
	if (!pid) return false;
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

function sleep(ms) {
	return new Promise((r) => setTimeout(r, ms));
}

async function waitForHttp(url, timeoutMs = 15_000) {
	const deadline = Date.now() + timeoutMs;
	let lastError = "";
	while (Date.now() < deadline) {
		try {
			const res = await fetch(url);
			if (res.ok) return res;
			lastError = `HTTP ${res.status}`;
		} catch (err) {
			lastError = String(err?.message ?? err);
		}
		await sleep(150);
	}
	fail(`Timed out waiting for ${url} (${lastError}).`);
}

class CdpClient {
	constructor(wsUrl) {
		this.wsUrl = wsUrl;
		this.id = 0;
		this.pending = new Map();
		this.listeners = new Map();
		this.closeListeners = [];
	}

	async connect() {
		this.ws = new WebSocket(this.wsUrl);
		await new Promise((res, rej) => {
			this.ws.addEventListener("open", res, { once: true });
			this.ws.addEventListener("error", rej, { once: true });
		});
		this.ws.addEventListener("message", (event) => {
			const msg = JSON.parse(String(event.data));
			if (msg.id && this.pending.has(msg.id)) {
				const { resolve: res, reject: rej } = this.pending.get(msg.id);
				this.pending.delete(msg.id);
				if (msg.error) rej(new Error(msg.error.message));
				else res(msg.result);
			} else if (msg.method && this.listeners.has(msg.method)) {
				for (const fn of this.listeners.get(msg.method)) fn(msg.params);
			}
		});
		this.ws.addEventListener("close", (event) => {
			for (const { reject: rej } of this.pending.values()) {
				rej(new Error("CDP connection closed"));
			}
			this.pending.clear();
			for (const fn of this.closeListeners) fn(event);
		});
		this.ws.addEventListener("error", () => {
			for (const { reject: rej } of this.pending.values()) {
				rej(new Error("CDP WebSocket error"));
			}
			this.pending.clear();
		});
	}

	on(method, fn) {
		const list = this.listeners.get(method) ?? [];
		list.push(fn);
		this.listeners.set(method, list);
	}

	onClose(fn) {
		this.closeListeners.push(fn);
	}

	send(method, params = {}) {
		const id = ++this.id;
		return new Promise((res, rej) => {
			this.pending.set(id, { resolve: res, reject: rej });
			this.ws.send(JSON.stringify({ id, method, params }));
		});
	}

	async eval(expression) {
		const result = await this.send("Runtime.evaluate", {
			expression,
			awaitPromise: true,
			returnByValue: true,
		});
		if (result.exceptionDetails) {
			throw new Error(
				result.exceptionDetails.exception?.description ??
					result.exceptionDetails.text ??
					"Runtime.evaluate failed",
			);
		}
		return result.result?.value;
	}

	close() {
		try {
			this.ws?.close();
		} catch {}
	}
}

function readSession(session) {
	const file = sessionFile(session);
	if (!existsSync(file)) {
		fail(
			`No active verify session "${session}".`,
			`Run \`node scripts/verify-web.mjs start --url http://127.0.0.1:8082\` (or \`--serve-export\`) first.`,
		);
	}
	return JSON.parse(readFileSync(file, "utf8"));
}

async function connectPage(session) {
	const state = readSession(session);
	if (!isPidAlive(state.chromePid)) {
		fail(
			`Chrome process ${state.chromePid} for session "${session}" is not running.`,
			"Run `cleanup` and `start` again.",
		);
	}
	const res = await fetch(`http://127.0.0.1:${state.cdpPort}/json/list`);
	const targets = await res.json();
	const target =
		targets.find((t) => t.id === state.targetId) ??
		targets.find((t) => t.type === "page");
	if (!target?.webSocketDebuggerUrl) {
		fail(
			`Could not find page target ${state.targetId} on CDP port ${state.cdpPort}.`,
		);
	}
	const client = new CdpClient(target.webSocketDebuggerUrl);
	await client.connect();
	await client.send("Runtime.enable");
	await client.send("Page.enable");
	// CDP emulation overrides are scoped to the active WebSocket session, so
	// re-apply them on each command to preserve exact phone/wide dimensions.
	await client.send("Emulation.setDeviceMetricsOverride", {
		width: state.width,
		height: state.height,
		deviceScaleFactor: state.dpr,
		mobile: state.mobile,
	});
	return { state, target, client };
}

function modifierBitmask(spec) {
	if (!spec) return 0;
	let mask = 0;
	for (const part of String(spec).toLowerCase().split(",")) {
		if (part === "alt") mask |= 1;
		else if (part === "ctrl" || part === "control") mask |= 2;
		else if (part === "meta" || part === "cmd") mask |= 4;
		else if (part === "shift") mask |= 8;
	}
	return mask;
}

const MIME_TYPES = {
	".html": "text/html; charset=utf-8",
	".js": "application/javascript; charset=utf-8",
	".mjs": "application/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".wasm": "application/wasm",
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".webp": "image/webp",
	".svg": "image/svg+xml",
	".ttf": "font/ttf",
	".woff2": "font/woff2",
	".ico": "image/x-icon",
	".onnx": "application/octet-stream",
	".gz": "application/gzip",
};

// Minimal detached static server matching vercel.json cleanUrls & dynamic route rewrites.
function runExportServer(port) {
	const server = http.createServer((req, res) => {
		const pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
		let filePath = join(DIST_DIR, pathname === "/" ? "index.html" : pathname);
		if (!existsSync(filePath) || filePath.endsWith("/")) {
			if (/^\/projects\/[^/]+\/export\/?$/.test(pathname)) {
				filePath = join(DIST_DIR, "projects/[id]/export.html");
			} else if (/^\/projects\/[^/]+\/?$/.test(pathname)) {
				filePath = join(DIST_DIR, "projects/[id].html");
			} else if (existsSync(`${filePath}.html`)) {
				filePath = `${filePath}.html`;
			} else {
				filePath = join(DIST_DIR, "404.html");
			}
		}
		if (!existsSync(filePath)) {
			res.writeHead(404);
			res.end("Not found");
			return;
		}
		const contentType =
			MIME_TYPES[extname(filePath).toLowerCase()] ?? "application/octet-stream";
		res.writeHead(200, { "Content-Type": contentType });
		res.end(readFileSync(filePath));
	});
	server.listen(port, "127.0.0.1");
}

function initScript(trackCanvaskit) {
	return `(() => {
		if (window.__tuckVerify) return;
		const docId = Math.random().toString(36).slice(2, 10) + "-" + Date.now().toString(36);
		let seq = 0;
		const errors = [];
		const formatVal = (v) => {
			if (v instanceof Error) return v.stack || v.message;
			try { return String(v); } catch { return "[unprintable]"; }
		};
		const push = (kind, msg) => {
			const entry = {
				id: docId + ":" + (++seq),
				kind,
				msg: formatVal(msg),
				t: Math.round(performance.now()),
				url: location.href,
			};
			errors.push(entry);
			if (errors.length > ${MAX_ERRORS}) errors.shift();
			try {
				if (typeof window.${WATCHER_BINDING} === "function") {
					window.${WATCHER_BINDING}(JSON.stringify(entry));
				}
			} catch {}
		};
		const origError = console.error.bind(console);
		console.error = (...args) => {
			push("console.error", args.map(formatVal).join(" "));
			return origError(...args);
		};
		window.addEventListener("error", (e) => push("error", e.error?.stack || e.message));
		window.addEventListener("unhandledrejection", (e) => push("unhandledrejection", e.reason?.stack || e.reason));
		const handles = [];
		if (${Boolean(trackCanvaskit)}) {
			const origCreate = Object.create;
			const findCount = (obj, props) => {
				if (obj && obj.$$ && obj.$$.count && typeof obj.$$.count.value === "number") {
					return obj.$$.count;
				}
				if (props && typeof props === "object") {
					for (const key of Object.keys(props)) {
						const c = props[key]?.value?.count;
						if (c && typeof c.value === "number") return c;
					}
				}
				return null;
			};
			Object.create = function(proto, props) {
				const obj = arguments.length > 1 ? origCreate.call(this, proto, props) : origCreate.call(this, proto);
				if (
					proto &&
					(proto.$$ || typeof proto.isDeleted === "function") &&
					proto.constructor?.name &&
					proto.constructor.name !== "Canvas"
				) {
					const name = proto.constructor.name;
					const stack = new Error().stack?.split("\\n").slice(2, 6).join(" | ") ?? "";
					const immediateCount = findCount(obj, props);
					if (immediateCount) {
						handles.push({ name, count: immediateCount, stack });
					} else {
						queueMicrotask(() => {
							const count = findCount(obj, props);
							if (count) handles.push({ name, count, stack });
						});
					}
				}
				return obj;
			};
		}
		window.__tuckVerify = {
			docId,
			errors,
			handles,
			trackCanvaskit: ${Boolean(trackCanvaskit)},
		};
	})();`;
}

// Holds a persistent CDP session on the page target so addScriptToEvaluateOnNewDocument
// and Runtime.addBinding survive reloads and navigations, and persists reported errors
// across document unloads. Exits automatically when Chrome or the target disconnects.
async function runSessionWatcher(
	session,
	cdpPort,
	targetId,
	trackCanvaskit,
	chromePid,
) {
	const readyPath = watcherReadyFile(session);
	const errPath = errorsFile(session);
	let client = null;
	const captured = [];

	const persistEntry = (entry) => {
		captured.push(entry);
		try {
			if (captured.length > MAX_ERRORS) {
				captured.splice(0, captured.length - MAX_ERRORS);
				writeFileAtomic(
					errPath,
					`${captured.map((e) => JSON.stringify(e)).join("\n")}\n`,
				);
				return;
			}
			appendFileSync(errPath, `${JSON.stringify(entry)}\n`);
		} catch {}
	};

	const shutdown = (code = 0) => {
		client?.close();
		process.exit(code);
	};

	process.on("SIGTERM", () => shutdown(0));
	process.on("SIGINT", () => shutdown(0));

	try {
		const res = await fetch(`http://127.0.0.1:${cdpPort}/json/list`);
		const targets = await res.json();
		const target = targets.find((t) => t.id === targetId);
		if (!target?.webSocketDebuggerUrl) {
			throw new Error(
				`Watcher could not find page target ${targetId} on CDP port ${cdpPort}.`,
			);
		}

		client = new CdpClient(target.webSocketDebuggerUrl);
		await client.connect();
		client.onClose(() => shutdown(0));
		client.on("Inspector.detached", () => shutdown(0));
		client.on("Target.targetDestroyed", (params) => {
			if (params?.targetId === targetId) shutdown(0);
		});
		client.on("Runtime.bindingCalled", (params) => {
			if (params?.name !== WATCHER_BINDING) return;
			try {
				const entry = JSON.parse(params.payload);
				if (entry && typeof entry === "object") {
					persistEntry(entry);
				}
			} catch {}
		});

		await client.send("Runtime.enable");
		await client.send("Page.enable");
		await client.send("Runtime.addBinding", { name: WATCHER_BINDING });
		await client.send("Page.addScriptToEvaluateOnNewDocument", {
			source: initScript(trackCanvaskit),
		});

		writeFileAtomic(
			readyPath,
			JSON.stringify({
				ok: true,
				pid: process.pid,
				targetId,
				trackCanvaskit,
				readyAt: new Date().toISOString(),
			}),
		);

		const liveness = setInterval(() => {
			if (chromePid && !isPidAlive(chromePid)) shutdown(0);
		}, 2000);
		liveness.unref();
	} catch (err) {
		try {
			writeFileAtomic(
				readyPath,
				JSON.stringify({
					ok: false,
					error: String(err?.message ?? err),
				}),
			);
		} catch {}
		shutdown(1);
	}
}

async function waitForWatcherReady(session, watcherPid, timeoutMs = 10_000) {
	const readyPath = watcherReadyFile(session);
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		if (existsSync(readyPath)) {
			const status = JSON.parse(readFileSync(readyPath, "utf8"));
			if (!status.ok) {
				fail(
					`Session watcher failed to start: ${status.error ?? "unknown error"}`,
					`Run \`node scripts/verify-web.mjs cleanup --session ${session}\` to clean up.`,
				);
			}
			return status;
		}
		if (!isPidAlive(watcherPid)) {
			fail(
				`Session watcher (PID ${watcherPid}) exited before becoming ready.`,
				`Run \`node scripts/verify-web.mjs cleanup --session ${session}\` to clean up.`,
			);
		}
		await sleep(50);
	}
	fail(
		`Timed out waiting for session watcher (PID ${watcherPid}) to attach.`,
		`Run \`node scripts/verify-web.mjs cleanup --session ${session}\` to clean up.`,
	);
}

function readPersistedErrors(session) {
	const file = errorsFile(session);
	if (!existsSync(file)) return [];
	const out = [];
	for (const line of readFileSync(file, "utf8").split("\n")) {
		const trimmed = line.trim();
		if (!trimmed) continue;
		try {
			out.push(JSON.parse(trimmed));
		} catch {}
	}
	return out;
}

function mergeErrors(persisted, live) {
	const seen = new Set();
	const merged = [];
	for (const entry of [...persisted, ...live]) {
		if (!entry || typeof entry !== "object") continue;
		const key = entry.id ?? `${entry.kind}|${entry.t}|${entry.msg}`;
		if (seen.has(key)) continue;
		seen.add(key);
		merged.push({
			kind: entry.kind,
			msg: entry.msg,
			t: entry.t,
			...(entry.url ? { url: entry.url } : {}),
		});
	}
	return merged.slice(-MAX_ERRORS);
}

function evaluateTrackerStatus(state, tracker) {
	const watcherAlive = isPidAlive(state.watcherPid);
	const trackerAttached = Boolean(
		tracker?.hasVerifyObject &&
			tracker?.hasReportBinding &&
			(!state.trackCanvaskit || tracker?.trackCanvaskit),
	);
	const reasons = [];
	if (!watcherAlive) {
		reasons.push(
			state.watcherPid
				? `Session watcher (PID ${state.watcherPid}) is not running.`
				: "Session watcher PID is missing.",
		);
	}
	if (!tracker?.hasVerifyObject) {
		reasons.push("Page tracker (window.__tuckVerify) is not attached.");
	} else if (!tracker?.hasReportBinding) {
		reasons.push(
			`Watcher binding (window.${WATCHER_BINDING}) is not attached.`,
		);
	} else if (state.trackCanvaskit && !tracker?.trackCanvaskit) {
		reasons.push(
			"CanvasKit handle tracker is not attached on the current document.",
		);
	}
	return {
		watcherAlive,
		trackerAttached,
		trackerError: reasons.length > 0 ? reasons.join(" ") : null,
	};
}

async function cmdStart(session, flags) {
	const dir = sessionDir(session);
	if (existsSync(sessionFile(session))) {
		const prev = JSON.parse(readFileSync(sessionFile(session), "utf8"));
		if (isPidAlive(prev.chromePid)) {
			fail(
				`Session "${session}" is already running (Chrome PID ${prev.chromePid}, CDP ${prev.cdpPort}).`,
				`Run \`node scripts/verify-web.mjs cleanup --session ${session}\` or use a different \`--session\`.`,
			);
		}
	}

	const chromeBin = findChrome();
	let url = flags.url;
	let serverPid = null;
	if (flags["serve-export"]) {
		if (!existsSync(join(DIST_DIR, "index.html"))) {
			fail(
				"apps/tuck/dist/index.html does not exist.",
				"Run `pnpm build:web` first.",
			);
		}
		const exportPort = await pickFreePort(
			EXPORT_PORTS,
			flags["export-port"],
			"export server",
		);
		const child = spawn(
			process.execPath,
			[import.meta.filename, "__serve-export", String(exportPort)],
			{ detached: true, stdio: "ignore" },
		);
		child.unref();
		serverPid = child.pid;
		url = `http://127.0.0.1:${exportPort}/`;
		await waitForHttp(url, 10_000);
	} else {
		if (!url) {
			fail(
				"Specify --url <url> or --serve-export.",
				"Example: `node scripts/verify-web.mjs start --url http://127.0.0.1:8082`",
			);
		}
		assertNotPort8081(url);
		await waitForHttp(url, 15_000);
	}

	const cdpPort = await pickFreePort(CDP_PORTS, flags["cdp-port"], "CDP");
	const width = Number(flags.width ?? 1280);
	const height = Number(flags.height ?? 800);
	const dpr = Number(flags.dpr ?? 2);
	const mobile = Boolean(flags.mobile);
	const trackCanvaskit = Boolean(flags["track-canvaskit"]);

	rmSync(dir, { recursive: true, force: true });
	const profileDir = join(dir, "profile");
	mkdirSync(profileDir, { recursive: true });

	const chromeArgs = [
		"--headless=new",
		`--remote-debugging-port=${cdpPort}`,
		`--user-data-dir=${profileDir}`,
		"--no-first-run",
		"--no-default-browser-check",
		"--disable-background-timer-throttling",
		"--disable-renderer-backgrounding",
		"--enable-unsafe-swiftshader",
		`--window-size=${width},${height}`,
		`--force-device-scale-factor=${dpr}`,
		...(trackCanvaskit ? ["--js-flags=--expose-gc"] : []),
		"about:blank",
	];
	const chrome = spawn(chromeBin, chromeArgs, {
		detached: true,
		stdio: "ignore",
	});
	chrome.unref();

	const versionRes = await waitForHttp(
		`http://127.0.0.1:${cdpPort}/json/version`,
		15_000,
	);
	const version = await versionRes.json();
	const browser = new CdpClient(version.webSocketDebuggerUrl);
	await browser.connect();
	const { targetId } = await browser.send("Target.createTarget", {
		url: "about:blank",
		newWindow: true,
		width,
		height,
	});
	// Chrome drops a command's metrics override when it disconnects. Make the
	// real window the same size, or the page resizes around every command and
	// the canvas moves under a drag.
	const page = new CdpClient(
		`ws://127.0.0.1:${cdpPort}/devtools/page/${targetId}`,
	);
	await page.connect();
	const inner = await page.eval("({ width: innerWidth, height: innerHeight })");
	page.close();
	const { windowId, bounds } = await browser.send(
		"Browser.getWindowForTarget",
		{ targetId },
	);
	await browser.send("Browser.setWindowBounds", {
		windowId,
		bounds: {
			width: bounds.width + width - inner.width,
			height: bounds.height + height - inner.height,
		},
	});
	browser.close();

	const watcher = spawn(
		process.execPath,
		[
			import.meta.filename,
			"__watch-session",
			session,
			String(cdpPort),
			targetId,
			trackCanvaskit ? "1" : "0",
			String(chrome.pid),
		],
		{ detached: true, stdio: "ignore" },
	);
	watcher.unref();

	const state = {
		session,
		chromePid: chrome.pid,
		serverPid,
		watcherPid: watcher.pid,
		cdpPort,
		targetId,
		url,
		width,
		height,
		dpr,
		mobile,
		trackCanvaskit,
		profileDir,
		startedAt: new Date().toISOString(),
	};
	writeFileSync(sessionFile(session), JSON.stringify(state, null, 2));

	await waitForWatcherReady(session, watcher.pid, 10_000);

	const { client } = await connectPage(session);
	try {
		const loaded = new Promise((res) => client.on("Page.loadEventFired", res));
		await client.send("Page.navigate", { url });
		await Promise.race([loaded, sleep(15_000)]);
		if (flags["wait-text"]) {
			await waitForText(client, flags["wait-text"], 30_000);
		} else {
			await sleep(800);
		}
	} finally {
		client.close();
	}

	console.log(JSON.stringify({ ok: true, ...state }, null, 2));
}

async function waitForText(client, text, timeoutMs) {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		const found = await client.eval(
			`Boolean(document.body?.innerText?.includes(${JSON.stringify(text)}))`,
		);
		if (found) return;
		await sleep(200);
	}
	fail(`Timed out waiting for text ${JSON.stringify(text)}.`);
}

async function cmdDoctor(session) {
	const { state, client } = await connectPage(session);
	try {
		const info = await client.eval(`(() => {
			const c = document.querySelector("canvas");
			const r = c ? c.getBoundingClientRect() : null;
			const hasVerifyObject = Boolean(window.__tuckVerify && Array.isArray(window.__tuckVerify.errors));
			return {
				url: location.href,
				title: document.title,
				viewport: { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio },
				canvas: r ? { width: Math.round(r.width), height: Math.round(r.height), bufferWidth: c.width, bufferHeight: c.height } : null,
				tracker: {
					hasVerifyObject,
					hasReportBinding: typeof window.${WATCHER_BINDING} === "function",
					trackCanvaskit: Boolean(window.__tuckVerify?.trackCanvaskit),
				},
				liveErrors: hasVerifyObject ? window.__tuckVerify.errors : [],
			};
		})()`);
		const status = evaluateTrackerStatus(state, info.tracker);
		const errors = mergeErrors(readPersistedErrors(session), info.liveErrors);
		console.log(
			JSON.stringify(
				{
					ok:
						status.watcherAlive &&
						status.trackerAttached &&
						errors.length === 0,
					session,
					chromePid: state.chromePid,
					serverPid: state.serverPid,
					watcherPid: state.watcherPid ?? null,
					watcherAlive: status.watcherAlive,
					trackerAttached: status.trackerAttached,
					...(status.trackerError ? { trackerError: status.trackerError } : {}),
					cdpPort: state.cdpPort,
					url: info.url,
					title: info.title,
					viewport: info.viewport,
					canvas: info.canvas,
					errors,
				},
				null,
				2,
			),
		);
	} finally {
		client.close();
	}
}

async function cmdNavigate(session, flags) {
	if (!flags.url) fail("navigate requires --url <url>.");
	assertNotPort8081(flags.url);
	const { client } = await connectPage(session);
	try {
		const loaded = new Promise((res) => client.on("Page.loadEventFired", res));
		await client.send("Page.navigate", { url: flags.url });
		await Promise.race([loaded, sleep(15_000)]);
		if (flags["wait-text"])
			await waitForText(client, flags["wait-text"], 30_000);
		const url = await client.eval("location.href");
		console.log(JSON.stringify({ ok: true, url }, null, 2));
	} finally {
		client.close();
	}
}

async function cmdSnapshot(session) {
	const { state, client } = await connectPage(session);
	try {
		const data = await client.eval(`(() => {
			const els = [...document.querySelectorAll('button, [role="button"], [role="tab"], [role="slider"], [role="checkbox"], [role="switch"], a, input, textarea, [aria-label]')];
			const seen = new Set();
			const items = [];
			for (const el of els) {
				if (seen.has(el)) continue;
				seen.add(el);
				const r = el.getBoundingClientRect();
				if (r.width < 2 || r.height < 2) continue;
				const style = getComputedStyle(el);
				if (style.visibility === "hidden" || style.display === "none" || style.opacity === "0") continue;
				const label = el.getAttribute("aria-label") || "";
				const text = (el.innerText || el.value || "").trim().replace(/\\s+/g, " ").slice(0, 80);
				if (!label && !text) continue;
				items.push({
					role: el.getAttribute("role") || el.tagName.toLowerCase(),
					label: label || undefined,
					text: text || undefined,
					disabled: el.getAttribute("aria-disabled") === "true" || Boolean(el.disabled) || undefined,
					selected: el.getAttribute("aria-selected") === "true" || el.getAttribute("aria-pressed") === "true" || undefined,
					box: { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) },
				});
			}
			const c = document.querySelector("canvas");
			const cr = c ? c.getBoundingClientRect() : null;
			const hasVerifyObject = Boolean(window.__tuckVerify && Array.isArray(window.__tuckVerify.errors));
			return {
				url: location.href,
				viewport: { width: window.innerWidth, height: window.innerHeight },
				canvas: cr ? { x: Math.round(cr.x), y: Math.round(cr.y), width: Math.round(cr.width), height: Math.round(cr.height), bufferWidth: c.width, bufferHeight: c.height } : null,
				elements: items,
				tracker: {
					hasVerifyObject,
					hasReportBinding: typeof window.${WATCHER_BINDING} === "function",
					trackCanvaskit: Boolean(window.__tuckVerify?.trackCanvaskit),
				},
				liveErrors: hasVerifyObject ? window.__tuckVerify.errors : [],
			};
		})()`);
		const status = evaluateTrackerStatus(state, data.tracker);
		const errors = mergeErrors(readPersistedErrors(session), data.liveErrors);
		console.log(
			JSON.stringify(
				{
					ok: status.watcherAlive && status.trackerAttached,
					watcherAlive: status.watcherAlive,
					trackerAttached: status.trackerAttached,
					...(status.trackerError ? { trackerError: status.trackerError } : {}),
					url: data.url,
					viewport: data.viewport,
					canvas: data.canvas,
					elements: data.elements,
					errors,
				},
				null,
				2,
			),
		);
	} finally {
		client.close();
	}
}

async function resolveTargetCenter(client, flags) {
	if (flags.xy) {
		const [x, y] = String(flags.xy).split(",").map(Number);
		return { x, y, target: `xy(${x},${y})` };
	}
	const found = await client.eval(`(() => {
		const label = ${JSON.stringify(flags.label ?? null)};
		const text = ${JSON.stringify(flags.text ?? null)};
		const selector = ${JSON.stringify(flags.selector ?? null)};
		const pickVisible = (nodes) => nodes.find((el) => {
			const r = el.getBoundingClientRect();
			const s = getComputedStyle(el);
			return r.width > 1 && r.height > 1 && s.display !== "none" && s.visibility !== "hidden";
		});
		let el = null;
		if (selector) {
			el = pickVisible([...document.querySelectorAll(selector)]);
		} else if (label) {
			const all = [...document.querySelectorAll("[aria-label]")];
			el = pickVisible(all.filter((n) => n.getAttribute("aria-label") === label))
				|| pickVisible(all.filter((n) => n.getAttribute("aria-label")?.toLowerCase().includes(label.toLowerCase())));
		} else if (text) {
			const all = [...document.querySelectorAll('button, [role="button"], [role="tab"], a, div, span')];
			const norm = (s) => (s || "").trim().replace(/\\s+/g, " ");
			el = pickVisible(all.filter((n) => norm(n.innerText) === text))
				|| pickVisible(all.filter((n) => norm(n.innerText).includes(text) && n.children.length === 0));
		}
		if (!el) return null;
		const r = el.getBoundingClientRect();
		return {
			x: r.x + r.width / 2,
			y: r.y + r.height / 2,
			label: el.getAttribute("aria-label") || (el.innerText || "").trim().slice(0, 60),
		};
	})()`);
	if (!found) {
		fail(
			`Element not found (${JSON.stringify({ label: flags.label, text: flags.text, selector: flags.selector })}).`,
			"Run `snapshot` to inspect visible aria-labels and text.",
		);
	}
	return { x: found.x, y: found.y, target: found.label };
}

async function cmdClick(session, flags) {
	const { client } = await connectPage(session);
	try {
		const { x, y, target } = await resolveTargetCenter(client, flags);
		await client.send("Input.dispatchMouseEvent", {
			type: "mouseMoved",
			x,
			y,
		});
		await client.send("Input.dispatchMouseEvent", {
			type: "mousePressed",
			x,
			y,
			button: "left",
			clickCount: 1,
		});
		await client.send("Input.dispatchMouseEvent", {
			type: "mouseReleased",
			x,
			y,
			button: "left",
			clickCount: 1,
		});
		await sleep(Number(flags.wait ?? 250));
		console.log(
			JSON.stringify(
				{ ok: true, clicked: target, x: Math.round(x), y: Math.round(y) },
				null,
				2,
			),
		);
	} finally {
		client.close();
	}
}

async function cmdDrag(session, flags) {
	const { client } = await connectPage(session);
	try {
		let from;
		let to;
		if (flags["canvas-from"] && flags["canvas-to"]) {
			const box = await client.eval(`(() => {
				const c = document.querySelector("canvas");
				if (!c) return null;
				const r = c.getBoundingClientRect();
				return { x: r.x, y: r.y, width: r.width, height: r.height };
			})()`);
			if (!box) fail("No <canvas> element found on page.");
			const [u1, v1] = String(flags["canvas-from"]).split(",").map(Number);
			const [u2, v2] = String(flags["canvas-to"]).split(",").map(Number);
			from = [box.x + box.width * u1, box.y + box.height * v1];
			to = [box.x + box.width * u2, box.y + box.height * v2];
		} else if (flags.from && flags.to) {
			from = String(flags.from).split(",").map(Number);
			to = String(flags.to).split(",").map(Number);
		} else {
			fail("drag requires --from/--to or --canvas-from/--canvas-to.");
		}
		const steps = Number(flags.steps ?? 12);
		const modifiers = modifierBitmask(flags.modifiers);

		await client.send("Input.dispatchMouseEvent", {
			type: "mouseMoved",
			x: from[0],
			y: from[1],
			modifiers,
		});
		await client.send("Input.dispatchMouseEvent", {
			type: "mousePressed",
			x: from[0],
			y: from[1],
			button: "left",
			buttons: 1,
			clickCount: 1,
			modifiers,
		});
		for (let i = 1; i <= steps; i++) {
			const t = i / steps;
			await client.send("Input.dispatchMouseEvent", {
				type: "mouseMoved",
				x: from[0] + (to[0] - from[0]) * t,
				y: from[1] + (to[1] - from[1]) * t,
				button: "left",
				buttons: 1,
				modifiers,
			});
			await sleep(16);
		}
		await client.send("Input.dispatchMouseEvent", {
			type: "mouseReleased",
			x: to[0],
			y: to[1],
			button: "left",
			clickCount: 1,
			modifiers,
		});
		await sleep(Number(flags.wait ?? 300));
		console.log(
			JSON.stringify(
				{
					ok: true,
					from: from.map(Math.round),
					to: to.map(Math.round),
					steps,
					modifiers: flags.modifiers ?? null,
				},
				null,
				2,
			),
		);
	} finally {
		client.close();
	}
}

const KEY_CODES = {
	Escape: { code: "Escape", keyCode: 27 },
	// Chrome presses a focused button only if Enter comes with its character.
	Enter: { code: "Enter", keyCode: 13, text: "\r" },
	Backspace: { code: "Backspace", keyCode: 8 },
	Tab: { code: "Tab", keyCode: 9 },
	Space: { key: " ", code: "Space", keyCode: 32 },
	ArrowLeft: { code: "ArrowLeft", keyCode: 37 },
	ArrowUp: { code: "ArrowUp", keyCode: 38 },
	ArrowRight: { code: "ArrowRight", keyCode: 39 },
	ArrowDown: { code: "ArrowDown", keyCode: 40 },
};

async function cmdType(session, flags) {
	const { client } = await connectPage(session);
	try {
		const modifiers = modifierBitmask(flags.modifiers);
		if (flags.text !== undefined) {
			await client.send("Input.insertText", { text: String(flags.text) });
		} else if (flags.key) {
			const spec = KEY_CODES[flags.key];
			const key = spec?.key ?? String(flags.key);
			const code =
				spec?.code ??
				(key.length === 1 && /[a-z]/i.test(key)
					? `Key${key.toUpperCase()}`
					: key);
			const keyCode = spec?.keyCode ?? key.toUpperCase().charCodeAt(0);
			await client.send("Input.dispatchKeyEvent", {
				type: "keyDown",
				key,
				code,
				windowsVirtualKeyCode: keyCode,
				nativeVirtualKeyCode: keyCode,
				modifiers,
				text:
					modifiers === 0
						? (spec?.text ?? (key.length === 1 ? key : undefined))
						: undefined,
			});
			await client.send("Input.dispatchKeyEvent", {
				type: "keyUp",
				key,
				code,
				windowsVirtualKeyCode: keyCode,
				nativeVirtualKeyCode: keyCode,
				modifiers,
			});
		} else {
			fail("type requires --text <str> or --key <Key>.");
		}
		await sleep(Number(flags.wait ?? 200));
		console.log(
			JSON.stringify({ ok: true, text: flags.text, key: flags.key }, null, 2),
		);
	} finally {
		client.close();
	}
}

async function cmdInjectFile(session, flags) {
	const paths = Array.isArray(flags.file)
		? flags.file
		: flags.file
			? [flags.file]
			: [];
	if (paths.length === 0) {
		fail("inject-file requires at least one --file <path>.");
	}
	for (const p of paths) {
		if (!existsSync(p)) fail(`File not found: ${p}`);
	}
	const isDrop = Boolean(flags.drop);
	const isPaste = Boolean(flags.paste);
	if (
		!isDrop &&
		!isPaste &&
		!flags["trigger-label"] &&
		!flags["trigger-text"]
	) {
		fail(
			"inject-file requires --trigger-label <aria-label>, --trigger-text <text>, --drop, or --paste.",
		);
	}
	const payload = paths.map((p) => {
		const bytes = readFileSync(p);
		const ext = extname(p).toLowerCase();
		const mime = MIME_TYPES[ext] ?? "image/jpeg";
		const name = p.split("/").pop() ?? "photo.jpg";
		return {
			name,
			mime,
			base64: bytes.toString("base64"),
			bytes: bytes.length,
		};
	});

	const { client } = await connectPage(session);
	try {
		const buildFilesJs = `
			const buildFiles = () => {
				const dt = new DataTransfer();
				for (const item of ${JSON.stringify(payload)}) {
					const bin = atob(item.base64);
					const arr = new Uint8Array(bin.length);
					for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
					dt.items.add(new File([arr], item.name, { type: item.mime }));
				}
				return dt;
			};
		`;

		if (isDrop) {
			const xy = flags.xy ? String(flags.xy).split(",").map(Number) : null;
			const coords =
				xy && Number.isFinite(xy[0]) && Number.isFinite(xy[1])
					? `, clientX: ${xy[0]}, clientY: ${xy[1]}`
					: "";
			await client.eval(`(() => {
				${buildFilesJs}
				const dt = buildFiles();
				const dragEnter = new DragEvent("dragenter", { bubbles: true, cancelable: true, dataTransfer: dt${coords} });
				const dragOver = new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt${coords} });
				const drop = new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt${coords} });
				window.dispatchEvent(dragEnter);
				window.dispatchEvent(dragOver);
				window.dispatchEvent(drop);
			})()`);
			await sleep(Number(flags.wait ?? 1000));
			console.log(
				JSON.stringify(
					{
						ok: true,
						mode: "drop",
						files: payload.map((f) => ({ name: f.name, bytes: f.bytes })),
						url: await client.eval("location.href"),
					},
					null,
					2,
				),
			);
			return;
		}

		if (isPaste) {
			await client.eval(`(() => {
				${buildFilesJs}
				const dt = buildFiles();
				const ev = new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt });
				window.dispatchEvent(ev);
			})()`);
			await sleep(Number(flags.wait ?? 1000));
			console.log(
				JSON.stringify(
					{
						ok: true,
						mode: "paste",
						files: payload.map((f) => ({ name: f.name, bytes: f.bytes })),
						url: await client.eval("location.href"),
					},
					null,
					2,
				),
			);
			return;
		}

		// expo-image-picker web interceptor (see docs/development.md).
		await client.eval(`(() => {
			${buildFilesJs}
			window.__tuckInjected = false;
			const onClick = (e) => {
				if (e.target instanceof HTMLInputElement && e.target.type === "file") {
					e.preventDefault();
					const dt = buildFiles();
					e.target.files = dt.files;
					// Capture on window so expo-image-picker's already-registered target
					// listener never sees cancel and double-calls removeChild.
					window.addEventListener(
						"cancel",
						(ce) => ce.stopPropagation(),
						{ capture: true, once: true },
					);
					setTimeout(() => {
						e.target.dispatchEvent(new Event("change", { bubbles: true }));
						window.__tuckInjected = true;
					}, 20);
					window.removeEventListener("click", onClick, true);
				}
			};
			window.addEventListener("click", onClick, true);
		})()`);

		const { x, y } = await resolveTargetCenter(client, {
			label: flags["trigger-label"],
			text: flags["trigger-text"],
		});
		await client.send("Input.dispatchMouseEvent", {
			type: "mousePressed",
			x,
			y,
			button: "left",
			clickCount: 1,
		});
		await client.send("Input.dispatchMouseEvent", {
			type: "mouseReleased",
			x,
			y,
			button: "left",
			clickCount: 1,
		});

		const deadline = Date.now() + 10_000;
		let injected = false;
		while (Date.now() < deadline) {
			injected = await client.eval("Boolean(window.__tuckInjected)");
			if (injected) break;
			await sleep(100);
		}
		await sleep(Number(flags.wait ?? 1000));
		console.log(
			JSON.stringify(
				{
					ok: injected,
					mode: "picker",
					files: payload.map((f) => ({ name: f.name, bytes: f.bytes })),
					url: await client.eval("location.href"),
				},
				null,
				2,
			),
		);
	} finally {
		client.close();
	}
}

async function cmdScreenshot(session, flags) {
	if (!flags.out) fail("screenshot requires --out <path>.");
	const { client } = await connectPage(session);
	try {
		const { data } = await client.send("Page.captureScreenshot", {
			format: "png",
		});
		const outPath = resolve(flags.out);
		mkdirSync(resolve(outPath, ".."), { recursive: true });
		writeFileSync(outPath, Buffer.from(data, "base64"));
		console.log(JSON.stringify({ ok: true, path: outPath }, null, 2));
	} finally {
		client.close();
	}
}

async function cmdCanvasRead(session, flags) {
	const samples = (flags.sample ?? ["0.5,0.5"]).map((s) =>
		String(s).split(",").map(Number),
	);
	const capturePng = Boolean(flags.out);
	const { client } = await connectPage(session);
	try {
		// Read full-res WebGL Skia canvas before presentation (docs/development.md).
		const res = await client.eval(`new Promise((resolve, reject) => {
			const c = document.querySelector("canvas");
			if (!c) return reject(new Error("No <canvas> element found"));
			requestAnimationFrame(() => {
				setTimeout(() => {
					const out = document.createElement("canvas");
					out.width = c.width;
					out.height = c.height;
					const ctx = out.getContext("2d", { colorSpace: "srgb" });
					ctx.drawImage(c, 0, 0);
					const samples = ${JSON.stringify(samples)}.map(([u, v]) => {
						const px = Math.min(out.width - 1, Math.max(0, Math.round(u * (out.width - 1))));
						const py = Math.min(out.height - 1, Math.max(0, Math.round(v * (out.height - 1))));
						const [r, g, b, a] = ctx.getImageData(px, py, 1, 1).data;
						return { u, v, px, py, rgba: [r, g, b, a] };
					});
					const img = ctx.getImageData(0, 0, out.width, out.height).data;
					let nonEmpty = 0;
					const first = [img[0], img[1], img[2], img[3]];
					let diffFromCorner = 0;
					for (let i = 0; i < img.length; i += 4) {
						if (img[i + 3] > 0) nonEmpty++;
						if (img[i] !== first[0] || img[i + 1] !== first[1] || img[i + 2] !== first[2]) diffFromCorner++;
					}
					resolve({
						width: out.width,
						height: out.height,
						nonEmptyPixels: nonEmpty,
						pixelsDifferingFromTopLeft: diffFromCorner,
						samples,
						dataUrl: ${capturePng} ? out.toDataURL("image/png") : null,
					});
				}, 0);
			});
		})`);
		let outPath = null;
		if (flags.out && res.dataUrl) {
			outPath = resolve(flags.out);
			mkdirSync(resolve(outPath, ".."), { recursive: true });
			writeFileSync(
				outPath,
				Buffer.from(
					res.dataUrl.replace(/^data:image\/png;base64,/, ""),
					"base64",
				),
			);
		}
		console.log(
			JSON.stringify(
				{
					ok: true,
					width: res.width,
					height: res.height,
					nonEmptyPixels: res.nonEmptyPixels,
					pixelsDifferingFromTopLeft: res.pixelsDifferingFromTopLeft,
					samples: res.samples,
					...(outPath ? { path: outPath } : {}),
				},
				null,
				2,
			),
		);
	} finally {
		client.close();
	}
}

async function cmdMemory(session, flags) {
	const { state, client } = await connectPage(session);
	try {
		if (flags.canvaskit) {
			if (!state.trackCanvaskit) {
				fail(
					"Session was not started with --track-canvaskit.",
					"Restart with `start --track-canvaskit ...`.",
				);
			}
			const report = await client.eval(`(() => {
				if (typeof gc === "function") { gc(); gc(); gc(); }
				const hasVerifyObject = Boolean(window.__tuckVerify && Array.isArray(window.__tuckVerify.handles));
				const tracker = {
					hasVerifyObject,
					hasReportBinding: typeof window.${WATCHER_BINDING} === "function",
					trackCanvaskit: Boolean(window.__tuckVerify?.trackCanvaskit),
				};
				if (!hasVerifyObject || !tracker.trackCanvaskit) {
					return { tracker, gcAvailable: typeof gc === "function" };
				}
				const live = window.__tuckVerify.handles.filter((h) => h.count.value > 0);
				const byType = {};
				for (const h of live) byType[h.name] = (byType[h.name] ?? 0) + 1;
				return {
					tracker,
					gcAvailable: typeof gc === "function",
					totalLiveHandles: live.length,
					byType,
					sampleStacks: live.slice(0, 10).map((h) => ({ name: h.name, count: h.count.value, stack: h.stack })),
				};
			})()`);
			const status = evaluateTrackerStatus(state, report.tracker);
			if (!status.watcherAlive || !status.trackerAttached) {
				fail(
					`CanvasKit handle tracking is not active: ${status.trackerError}`,
					`Restart the session with \`cleanup --session ${session}\` and \`start --track-canvaskit ...\`.`,
				);
			}
			console.log(
				JSON.stringify(
					{
						ok: true,
						watcherAlive: status.watcherAlive,
						trackerAttached: status.trackerAttached,
						gcAvailable: report.gcAvailable,
						totalLiveHandles: report.totalLiveHandles,
						byType: report.byType,
						sampleStacks: report.sampleStacks,
					},
					null,
					2,
				),
			);
			return;
		}
		if (flags.webgl) {
			const chunks = [];
			client.on("Tracing.dataCollected", (p) =>
				chunks.push(...(p.value ?? [])),
			);
			const done = new Promise((res) =>
				client.on("Tracing.tracingComplete", res),
			);
			await client.send("Tracing.start", {
				categories: "-*,disabled-by-default-memory-infra",
			});
			await client.send("Tracing.requestMemoryDump", {
				deterministic: true,
				levelOfDetail: "detailed",
			});
			await client.send("Tracing.end");
			await Promise.race([done, sleep(15_000)]);

			const webglContexts = {};
			const sharedImages = {};
			for (const ev of chunks) {
				const allocs = ev?.args?.dumps?.allocators;
				if (!allocs) continue;
				for (const [key, val] of Object.entries(allocs)) {
					if (key.startsWith("webgl/offscreen_context")) {
						webglContexts[key] = val.attrs?.size?.value ?? val;
					} else if (key === "gpu/shared_images") {
						sharedImages[ev.pid ?? "gpu"] = val.attrs?.size?.value ?? val;
					}
				}
			}
			console.log(
				JSON.stringify(
					{ ok: true, webglContexts, sharedImages, traceEvents: chunks.length },
					null,
					2,
				),
			);
			return;
		}
		fail("memory requires --webgl or --canvaskit.");
	} finally {
		client.close();
	}
}

async function cmdEval(session, flags) {
	if (!flags.expr) fail("eval requires --expr <js>.");
	const { client } = await connectPage(session);
	try {
		const value = await client.eval(flags.expr);
		console.log(JSON.stringify({ ok: true, value }, null, 2));
	} finally {
		client.close();
	}
}

async function cmdCleanup(session) {
	const dir = sessionDir(session);
	const file = sessionFile(session);
	const stopped = [];
	if (existsSync(file)) {
		const state = JSON.parse(readFileSync(file, "utf8"));
		for (const [label, pid] of [
			["watcher", state.watcherPid],
			["chrome", state.chromePid],
			["export-server", state.serverPid],
		]) {
			if (pid && isPidAlive(pid)) {
				try {
					process.kill(pid, "SIGTERM");
					stopped.push({ label, pid });
				} catch {}
			}
		}
		await sleep(300);
		for (const { pid } of stopped) {
			if (isPidAlive(pid)) {
				try {
					process.kill(pid, "SIGKILL");
				} catch {}
			}
		}
	}
	rmSync(dir, { recursive: true, force: true });
	console.log(
		JSON.stringify(
			{ ok: true, session, stopped, removedScratchDir: dir },
			null,
			2,
		),
	);
}

const { command, flags } = parseArgs(process.argv.slice(2));
if (command === "__serve-export") {
	runExportServer(Number(process.argv[3]));
} else if (command === "__watch-session") {
	runSessionWatcher(
		process.argv[3],
		Number(process.argv[4]),
		process.argv[5],
		process.argv[6] === "1",
		Number(process.argv[7] ?? 0),
	);
} else if (!command || command === "--help" || command === "-h" || flags.help) {
	console.log(HELP);
} else {
	const session = String(flags.session ?? DEFAULT_SESSION);
	const handlers = {
		start: () => cmdStart(session, flags),
		doctor: () => cmdDoctor(session),
		navigate: () => cmdNavigate(session, flags),
		snapshot: () => cmdSnapshot(session),
		click: () => cmdClick(session, flags),
		drag: () => cmdDrag(session, flags),
		type: () => cmdType(session, flags),
		"inject-file": () => cmdInjectFile(session, flags),
		screenshot: () => cmdScreenshot(session, flags),
		"canvas-read": () => cmdCanvasRead(session, flags),
		memory: () => cmdMemory(session, flags),
		eval: () => cmdEval(session, flags),
		cleanup: () => cmdCleanup(session),
	};
	if (!(command in handlers)) {
		fail(
			`Unknown command: ${command}`,
			"Run `node scripts/verify-web.mjs --help`.",
		);
	}
	handlers[command]().catch((err) => fail(String(err?.message ?? err)));
}
