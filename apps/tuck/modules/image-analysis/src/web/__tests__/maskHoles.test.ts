/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "@jest/globals";
import { fillMaskHoles } from "../maskHoles.js";

const SCORES: Record<string, number> = {
	"#": 3, // selected
	"~": 0.2, // selected, but see-through
	"?": -0.2, // a doubtful hole
	".": -3, // sure it isn't the object
};

function fill(rows: string[]) {
	const width = rows[0].length;
	const logits = Float32Array.from(rows.join(""), (mark) => SCORES[mark]);
	fillMaskHoles(logits, width, rows.length);
	const marks = Array.from(logits, (logit) => {
		if (logit >= 1) return "#";
		return logit > 0 ? "~" : logit > -1 ? "?" : ".";
	}).join("");
	return rows.map((_, row) => marks.slice(row * width, (row + 1) * width));
}

test("fills a hole the model was unsure of, whatever its shape", () => {
	assert.deepEqual(
		fill([
			".........", //
			".#######.",
			".#?###?#.",
			".#?###?#.",
			".#?????#.",
			".#######.",
			".........",
		]),
		[
			".........",
			".#######.",
			".#######.",
			".#######.",
			".#######.",
			".#######.",
			".........",
		],
	);
});

test("keeps a hole the model was sure of, and its soft rim", () => {
	const ring = [
		"#######", //
		"#~~~~~#",
		"#~.?.~#",
		"#~~~~~#",
		"#######",
	];
	assert.deepEqual(fill(ring), ring);
});

test("keeps what opens onto the image's edge, and specks outside", () => {
	const rows = [
		"#?#####", //
		"#?####?",
		"#######",
		".......",
		"..#....",
	];
	assert.deepEqual(fill(rows), rows);
});

test("joins holes by their sides, not their corners", () => {
	assert.deepEqual(
		fill([
			"#####", //
			"#?###",
			"##..#",
			"#####",
		]),
		[
			"#####", //
			"#####",
			"##..#",
			"#####",
		],
	);
});

test("makes the soft pixels between filled holes solid", () => {
	assert.deepEqual(
		fill([
			"#######", //
			"#?~~~?#",
			"#~~?~~#",
			"#######",
			"~~~~~~~",
		]),
		[
			"#######", //
			"#######",
			"#######",
			"#######",
			"~~~~~~~",
		],
	);
});
