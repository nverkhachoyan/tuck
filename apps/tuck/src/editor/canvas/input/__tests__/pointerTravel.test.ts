/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, test } from "@jest/globals";
import {
	anyFingerMoved,
	continueTravel,
	landFingers,
	type PointerSample,
	startTravel,
} from "../pointerTravel.ts";

const travelThrough = (samples: PointerSample[]) => {
	let travel = startTravel(samples[0]);
	for (const sample of samples.slice(1)) {
		travel = continueTravel(travel, sample);
	}
	return { dx: travel.dx, dy: travel.dy };
};

describe("pointer travel", () => {
	test("adds up a single finger's movement", () => {
		assert.deepEqual(
			travelThrough([
				{ x: 10, y: 10, numberOfPointers: 1 },
				{ x: 15, y: 10, numberOfPointers: 1 },
				{ x: 30, y: 20, numberOfPointers: 1 },
			]),
			{ dx: 20, dy: 10 },
		);
	});

	test("ignores the midpoint's jump when a second finger lands", () => {
		assert.deepEqual(
			travelThrough([
				{ x: 10, y: 10, numberOfPointers: 1 },
				{ x: 20, y: 10, numberOfPointers: 1 },
				{ x: 70, y: 60, numberOfPointers: 2 },
				{ x: 75, y: 60, numberOfPointers: 2 },
			]),
			{ dx: 15, dy: 0 },
		);
	});

	test("ignores the midpoint's jump when a finger lifts", () => {
		assert.deepEqual(
			travelThrough([
				{ x: 70, y: 60, numberOfPointers: 2 },
				{ x: 80, y: 60, numberOfPointers: 2 },
				{ x: 30, y: 10, numberOfPointers: 1 },
				{ x: 30, y: 15, numberOfPointers: 1 },
			]),
			{ dx: 10, dy: 5 },
		);
	});
});

describe("fingers of a two-finger tap", () => {
	const left = { id: 0, x: 100, y: 100 };
	const right = { id: 1, x: 200, y: 100 };
	const landed = landFingers(
		landFingers([], [left], [left]),
		[right],
		[left, right],
	);

	test("a little drift is still a tap", () => {
		assert.equal(
			anyFingerMoved(
				landed,
				[
					{ ...left, x: 104 },
					{ ...right, y: 97 },
				],
				6,
			),
			false,
		);
	});

	test("a pinch or twist about a still midpoint isn't", () => {
		assert.equal(
			anyFingerMoved(
				landed,
				[
					{ ...left, x: 80 },
					{ ...right, x: 220 },
				],
				6,
			),
			true,
		);
		assert.equal(
			anyFingerMoved(
				landed,
				[
					{ ...left, y: 80 },
					{ ...right, y: 120 },
				],
				6,
			),
			true,
		);
	});

	test("forgets fingers that lifted, and measures a reused id afresh", () => {
		const again = { id: 0, x: 300, y: 300 };
		assert.deepEqual(landFingers(landed, [again], [again]), [again]);
	});
});
