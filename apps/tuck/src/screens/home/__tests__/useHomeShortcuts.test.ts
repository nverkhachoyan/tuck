/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, it } from "@jest/globals";
import { homeShortcut } from "../useHomeShortcuts";

const press = (key: string, held: Partial<KeyboardEvent> = {}) => ({
	key,
	code: "",
	metaKey: false,
	ctrlKey: false,
	shiftKey: false,
	altKey: false,
	...held,
});

describe("homeShortcut", () => {
	it("opens a photo with ⌘O on Apple platforms and Ctrl+O elsewhere", () => {
		assert.equal(
			homeShortcut(press("o", { metaKey: true }), true),
			"openPhoto",
		);
		assert.equal(
			homeShortcut(press("o", { ctrlKey: true }), false),
			"openPhoto",
		);
		assert.equal(homeShortcut(press("o", { ctrlKey: true }), true), null);
	});

	it("reads the key's place on a non-Latin layout", () => {
		assert.equal(
			homeShortcut(press("в", { code: "KeyD", metaKey: true }), true),
			"duplicate",
		);
	});

	it("focuses search with mod+K or / and reads KeyK on non-Latin layouts", () => {
		assert.equal(
			homeShortcut(press("k", { metaKey: true }), true),
			"focusSearch",
		);
		assert.equal(
			homeShortcut(press("k", { ctrlKey: true }), false),
			"focusSearch",
		);
		assert.equal(
			homeShortcut(press("л", { code: "KeyK", metaKey: true }), true),
			"focusSearch",
		);
		assert.equal(homeShortcut(press("/"), true), "focusSearch");
		assert.equal(homeShortcut(press("/"), false), "focusSearch");
		assert.equal(homeShortcut(press("k", { ctrlKey: true }), true), null);
		assert.equal(homeShortcut(press("/", { metaKey: true }), true), null);
		assert.equal(homeShortcut(press("/", { shiftKey: true }), true), null);
	});

	it("renames with F2, selects all with mod+A, clears with Escape, and deletes with either delete key", () => {
		assert.equal(homeShortcut(press("F2"), true), "rename");
		assert.equal(
			homeShortcut(press("a", { metaKey: true }), true),
			"selectAll",
		);
		assert.equal(
			homeShortcut(press("a", { ctrlKey: true }), false),
			"selectAll",
		);
		assert.equal(homeShortcut(press("Escape"), true), "clearSelection");
		assert.equal(homeShortcut(press("Backspace"), true), "delete");
		assert.equal(homeShortcut(press("Delete"), false), "delete");
	});

	it("ignores other keys and extra modifiers", () => {
		assert.equal(homeShortcut(press("d"), true), null);
		assert.equal(
			homeShortcut(press("o", { metaKey: true, shiftKey: true }), true),
			null,
		);
		assert.equal(
			homeShortcut(press("Backspace", { altKey: true }), true),
			null,
		);
		assert.equal(
			homeShortcut(press("Backspace", { metaKey: true }), true),
			null,
		);
	});
});
