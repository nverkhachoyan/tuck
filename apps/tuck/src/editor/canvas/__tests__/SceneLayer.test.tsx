import {
	afterEach,
	beforeEach,
	describe,
	expect,
	jest,
	test,
} from "@jest/globals";
import { render, renderHook } from "@testing-library/react-native";
import { useRef } from "react";
import { Platform } from "react-native";
import * as reanimated from "react-native-reanimated";
import * as worklets from "react-native-worklets";
import type { Transform } from "../../document/geometry";
import { toTransformList } from "../../layers/layerTransform";
import { useLayerTransformList } from "../SceneLayer";
import { SyncSelection, useLiveTransform } from "../selection/liveTransform";

type MappedWorklet = () => void;

let nextMapperId = 1;
const mappers = new Map<number, MappedWorklet>();
let jobs: (() => void)[] = [];

const ignore = () => {};

function runFrame() {
	for (const job of jobs.splice(0)) job();
	for (const mapper of mappers.values()) mapper();
}

beforeEach(() => {
	nextMapperId = 1;
	mappers.clear();
	jobs = [];
	jest.spyOn(worklets, "scheduleOnUI").mockImplementation(((
		job: (...args: unknown[]) => void,
		...args: unknown[]
	) => {
		jobs.push(() => job(...args));
	}) as never);
	// The mock's is new on every render, and Reanimated's isn't.
	jest.spyOn(reanimated, "useSharedValue").mockImplementation(((
		initial: unknown,
	) => {
		const ref = useRef<{ value: unknown } | null>(null);
		ref.current ??= { value: initial };
		return ref.current;
	}) as never);
	jest.spyOn(reanimated, "startMapper").mockImplementation((worklet) => {
		const id = nextMapperId++;
		mappers.set(id, worklet);
		return id;
	});
	jest.spyOn(reanimated, "stopMapper").mockImplementation((id) => {
		mappers.delete(id);
	});
});

afterEach(() => {
	jest.restoreAllMocks();
	globalThis.__mapperRun = undefined;
});

const baseTransform: Transform = {
	x: 100,
	y: 200,
	scaleX: 1,
	scaleY: 1,
	rotation: 0,
};

function renderList(initial: Transform) {
	return renderHook(
		({ transform }: { transform: Transform }) => {
			const live = useLiveTransform();
			const kept = useRef(live).current;
			return {
				live: kept,
				list: useLayerTransformList(kept, "drawing-1", transform),
			};
		},
		{ initialProps: { transform: initial } },
	);
}

describe("useLayerTransformList", () => {
	test("shows the resting transform at once, and a new one only in a queued frame", async () => {
		const hook = await renderList(baseTransform);
		const { list } = hook.result.current;
		expect(list.value).toEqual(toTransformList(baseTransform));
		runFrame();

		const recentered: Transform = { ...baseTransform, x: 250, y: 210 };
		await hook.rerender({ transform: recentered });
		// The tree still on screen draws from this value.
		expect(list.value).toEqual(toTransformList(baseTransform));
		runFrame();

		expect(hook.result.current.list).toBe(list);
		expect(list.value).toEqual(toTransformList(recentered));
		expect(reanimated.startMapper).toHaveBeenCalledTimes(1);
		await hook.unmount();
		expect(mappers.size).toBe(0);
	});

	test.each(["resting", "selected"] as const)(
		"moves a %s layer in the frame of its new tree on web, with a mapper run a frame off",
		async (pose) => {
			jest.replaceProperty(Platform, "OS", "web");
			globalThis.__mapperRun = () => {
				for (const mapper of mappers.values()) mapper();
			};
			const hook = await renderList(baseTransform);
			runFrame();
			const recentered: Transform = { ...baseTransform, x: 250, y: 210 };

			if (pose === "resting") {
				await hook.rerender({ transform: recentered });
			} else {
				await render(
					<SyncSelection
						live={hook.result.current.live}
						sent={{ value: 0 } as never}
						landed={0}
						undos={0}
						selectDragged={ignore}
						reselected={0}
						frame={{
							id: "drawing-1",
							state: {
								transform: recentered,
								box: { halfWidth: 40, halfHeight: 30 },
								resizeMode: "box",
							},
							groupIds: [],
							groupMembers: [],
						}}
					/>,
				);
			}
			// The animation frame that draws the new tree: its jobs, then microtasks, and
			// no mapper run of Reanimated's own.
			for (const job of jobs.splice(0)) job();
			await Promise.resolve();

			expect(hook.result.current.list.value).toEqual(
				toTransformList(recentered),
			);
			await hook.unmount();
		},
	);

	test("queues nothing when resting is cloned with identical values", async () => {
		const hook = await renderList(baseTransform);
		runFrame();

		await hook.rerender({ transform: { ...baseTransform } });

		expect(jobs).toEqual([]);
		await hook.unmount();
	});

	test("skips writes when live moves an unrelated layer and updates when it moves this layer", async () => {
		const hook = await renderList(baseTransform);
		runFrame();
		const { live, list } = hook.result.current;
		const initialArray = list.value;

		// Another layer is active: mapper must leave the transform array untouched.
		live.activeId.value = "other-layer";
		live.x.value = 999;
		runFrame();
		expect(list.value).toBe(initialArray);

		// This layer is active: mapper writes the live transform list.
		const moved = { x: 320, y: 410, scaleX: 1.5, scaleY: 1.5, rotation: 0.25 };
		live.activeId.value = "drawing-1";
		live.x.value = moved.x;
		live.y.value = moved.y;
		live.scaleX.value = moved.scaleX;
		live.scaleY.value = moved.scaleY;
		live.rotation.value = moved.rotation;
		runFrame();
		expect(list.value).toEqual(toTransformList(moved));

		await hook.unmount();
		expect(mappers.size).toBe(0);
	});
});
