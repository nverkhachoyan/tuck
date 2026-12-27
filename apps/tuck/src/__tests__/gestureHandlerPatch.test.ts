/// <reference types="node" />
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, test } from "@jest/globals";

const RNGH_ROOT = resolve(
	__dirname,
	"../../node_modules/react-native-gesture-handler",
);

function readRngH(relPath: string): string {
	return readFileSync(resolve(RNGH_ROOT, relPath), "utf8");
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

describe("react-native-gesture-handler native config patch", () => {
	test("Android module dispatches config and relation updates onto the UI thread", () => {
		const source = readRngH(
			"android/src/main/java/com/swmansion/gesturehandler/react/RNGestureHandlerModule.kt",
		);
		for (const method of [
			"override fun setGestureHandlerConfig(",
			"override fun updateGestureHandlerConfig(",
			"override fun configureRelations(",
		]) {
			const block = extractBlock(source, method);
			assert.match(
				block,
				/\brunOnUiThread\s*\{/,
				`${method} must run handler mutations on the Android UI thread`,
			);
		}

		const createBlock = extractBlock(
			source,
			"private fun <T : GestureHandler> createGestureHandlerHelper(",
		);
		const setConfigIdx = createBlock.indexOf("handlerFactory.setConfig(");
		const registerIdx = createBlock.indexOf("registry.registerHandler(");
		assert.notEqual(setConfigIdx, -1);
		assert.notEqual(registerIdx, -1);
		assert.ok(
			setConfigIdx < registerIdx,
			"createGestureHandlerHelper must configure the handler before registering it",
		);
	});

	test("Android GestureHandler.setConfig does not transiently clear dispatch or enabled flags", () => {
		const source = readRngH(
			"android/src/main/java/com/swmansion/gesturehandler/core/GestureHandler.kt",
		);
		const resetBlock = extractBlock(source, "open fun resetConfig()");
		const setConfigBlock = extractBlock(
			source,
			"fun setConfig(handler: T, config: ReadableMap)",
		);

		assert.match(
			resetBlock,
			/if\s*\(!resettingForConfig\)/,
			"resetConfig must guard dispatch/enabled resets when invoked from setConfig",
		);
		assert.match(
			setConfigBlock,
			/resettingForConfig\s*=\s*true/,
			"setConfig must keep dispatch/enabled flags intact across resetConfig",
		);
		assert.ok(
			setConfigBlock.indexOf("handler.dispatchesReanimatedEvents =") !== -1 &&
				setConfigBlock.indexOf("handler.dispatchesReanimatedEvents =") <
					setConfigBlock.indexOf("updateConfig(handler, config)"),
			"setConfig must set dispatchesReanimatedEvents before updateConfig",
		);
	});

	test("Android interaction manager synchronizes relation maps and swaps atomically", () => {
		const source = readRngH(
			"android/src/main/java/com/swmansion/gesturehandler/react/RNGestureHandlerInteractionManager.kt",
		);
		assert.match(
			source,
			/@Synchronized\s+fun replaceInteractions\(/,
			"RNGestureHandlerInteractionManager must provide synchronized replaceInteractions",
		);
		assert.match(
			source,
			/@Synchronized\s+override fun shouldWaitForHandlerFailure\(/,
			"Relation lookups on the UI thread must be synchronized",
		);
	});

	test("iOS RNGestureHandler setConfig/updateConfig preserve dispatch flags before enabled changes", () => {
		const source = readRngH("apple/RNGestureHandler.mm");
		const resetBlock = extractBlock(source, "- (void)resetConfig");
		const setConfigBlock = extractBlock(
			source,
			"- (void)setConfig:(NSDictionary *)config",
		);
		const updateConfigBlock = extractBlock(
			source,
			"- (void)updateConfig:(NSDictionary *)config",
		);
		const manualBlock = extractBlock(
			source,
			"- (void)setManualActivation:(BOOL)manualActivation",
		);

		assert.match(
			resetBlock,
			/if\s*\(!_resettingForConfig\)/,
			"iOS resetConfig must skip resetting dispatch/enabled/manualActivation during setConfig",
		);
		assert.match(
			setConfigBlock,
			/_resettingForConfig\s*=\s*YES/,
			"iOS setConfig must guard resetConfig with _resettingForConfig",
		);
		assert.ok(
			updateConfigBlock.indexOf('config[@"dispatchesReanimatedEvents"]') <
				updateConfigBlock.indexOf('config[@"enabled"]'),
			"iOS updateConfig must apply dispatchesReanimatedEvents before self.enabled",
		);
		assert.match(
			manualBlock,
			/if\s*\(_manualActivation\s*==\s*manualActivation\)\s*\{?\s*return;/,
			"iOS setManualActivation must no-op when value is unchanged",
		);
	});
});
