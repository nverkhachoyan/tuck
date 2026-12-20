/// <reference types="node" />
import assert from "node:assert/strict";
import { jest, test } from "@jest/globals";
import { bundledAsset } from "../bundledAsset";

// As in a native build, where every call makes another `Asset`.
jest.mock("expo-asset", () => ({
	Asset: { fromModule: (source: number) => ({ source }) },
}));

test("everything that loads a bundled file shares its one asset", () => {
	assert.equal(bundledAsset(1), bundledAsset(1));
	assert.notEqual(bundledAsset(1), bundledAsset(2));
});
