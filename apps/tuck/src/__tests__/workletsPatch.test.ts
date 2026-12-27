/// <reference types="node" />
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, test } from "@jest/globals";

const WORKLETS_ROOT = resolve(
	__dirname,
	"../../node_modules/react-native-worklets",
);

function readWorklets(relPath: string): string {
	return readFileSync(resolve(WORKLETS_ROOT, relPath), "utf8");
}

function extractBlock(source: string, anchor: string): string {
	const start = source.indexOf(anchor);
	assert.notEqual(start, -1, `Expected to find ${anchor}`);
	const braceStart = source.indexOf("{", start);
	assert.notEqual(braceStart, -1, `Expected opening brace after ${anchor}`);
	let depth = 0;
	for (let i = braceStart; i < source.length; i++) {
		const ch = source[i];
		if (ch === "{") depth++;
		else if (ch === "}") {
			depth--;
			if (depth === 0) return source.slice(start, i + 1);
		}
	}
	throw new Error(`Unclosed block for ${anchor}`);
}

describe("react-native-worklets memory trim patch", () => {
	test("Android WorkletsModule registers and unregisters ComponentCallbacks2 and filters trim levels", () => {
		const source = readWorklets(
			"android/src/main/java/com/swmansion/worklets/WorkletsModule.kt",
		);
		assert.match(source, /ComponentCallbacks2/);

		const initBlock = extractBlock(source, "override fun initialize()");
		assert.match(initBlock, /registerComponentCallbacks\(this\)/);
		assert.ok(
			initBlock.indexOf("createHybrid()") <
				initBlock.indexOf("registerComponentCallbacks(this)"),
			"initialize must create HybridData before registering component callbacks",
		);

		const invalidateBlock = extractBlock(source, "override fun invalidate()");
		assert.match(invalidateBlock, /unregisterComponentCallbacks\(this\)/);

		const trimBlock = extractBlock(
			source,
			"override fun onTrimMemory(level: Int)",
		);
		assert.match(trimBlock, /TRIM_MEMORY_RUNNING_CRITICAL/);
		assert.match(trimBlock, /TRIM_MEMORY_BACKGROUND/);
		assert.doesNotMatch(
			trimBlock,
			/TRIM_MEMORY_RUNNING_MODERATE|TRIM_MEMORY_RUNNING_LOW|TRIM_MEMORY_UI_HIDDEN/,
			"onTrimMemory must ignore non-severe foreground trims and UI_HIDDEN",
		);
		assert.match(trimBlock, /trimMemoryCpp\(cause\)/);

		const lowMemBlock = extractBlock(source, "override fun onLowMemory()");
		assert.match(lowMemBlock, /TRIM_MEMORY_COMPLETE/);
	});

	test("Android C++ WorkletsModule synchronizes proxy access and registers trimMemoryCpp", () => {
		const cpp = readWorklets(
			"android/src/main/cpp/worklets/android/WorkletsModule.cpp",
		);
		assert.match(cpp, /makeNativeMethod\("trimMemoryCpp"/);
		assert.match(cpp, /workletsModuleProxyMutex_/);
		const trimBlock = extractBlock(cpp, "void WorkletsModule::trimMemoryCpp(");
		assert.match(trimBlock, /getWorkletsModuleProxy\(\)/);
		assert.match(trimBlock, /proxy->trimMemory\(/);
	});

	test("WorkletsModuleProxy trims each queued WorkletRuntime on its own queue before follow-up JS GC", () => {
		const cpp = readWorklets(
			"Common/cpp/worklets/NativeModules/WorkletsModuleProxy.cpp",
		);
		const trimBlock = extractBlock(
			cpp,
			"void WorkletsModuleProxy::trimMemory(",
		);
		assert.match(trimBlock, /uiRuntimeStarted_\.load/);
		assert.match(trimBlock, /runtimeManager_->getAllRuntimes\(\)/);
		assert.match(trimBlock, /hasAsyncQueue\(\)/);
		assert.match(trimBlock, /runtime->schedule\(/);
		assert.match(trimBlock, /collectGarbage\(cause\)/);
		assert.match(
			trimBlock,
			/TrimCompletion\(const TrimCompletion &\) = delete/,
		);
		assert.match(trimBlock, /TrimCompletion\(TrimCompletion &&\) = delete/);
		assert.match(trimBlock, /jsScheduler->scheduleOnJS\(/);
	});

	test("JSIWorkletsModuleProxy exposes collectGarbageOnUI scheduled on the UI runtime", () => {
		const cpp = readWorklets(
			"Common/cpp/worklets/NativeModules/JSIWorkletsModuleProxy.cpp",
		);
		assert.match(cpp, /"collectGarbageOnUI"/);
		const idx = cpp.indexOf('"collectGarbageOnUI"');
		const snippet = cpp.slice(idx, idx + 600);
		assert.match(snippet, /hasAsyncQueue\(\)/);
		assert.match(snippet, /strongRuntime->schedule\(/);
		assert.match(snippet, /collectGarbage\(cause\)/);
	});
});
