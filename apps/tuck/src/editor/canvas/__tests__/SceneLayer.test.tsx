import {
	afterEach,
	beforeEach,
	describe,
	expect,
	jest,
	test,
} from "@jest/globals";
import { renderHook } from "@testing-library/react-native";
import { useRef } from "react";
import * as reanimated from "react-native-reanimated";
import type { Transform } from "../../document/geometry";
import { toTransformList } from "../../layers/layerTransform";
import { useLayerTransformList } from "../SceneLayer";
import { useLiveTransform } from "../selection/liveTransform";

type MappedWorklet = () => void;

let nextMapperId = 1;
const mappers = new Map<number, MappedWorklet>();

beforeEach(() => {
	nextMapperId = 1;
	mappers.clear();
	jest
		.spyOn(reanimated, "makeMutable")
		.mockImplementation(<T,>(initial: T) => ({ value: initial }) as never);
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
});

const baseTransform: Transform = {
	x: 100,
	y: 200,
	scaleX: 1,
	scaleY: 1,
	rotation: 0,
};

describe("useLayerTransformList", () => {
	test("updates transform synchronously on render when resting changes before mappers run", async () => {
		const observedInRender: unknown[] = [];
		const hook = await renderHook(
			({ transform }: { transform: Transform }) => {
				const live = useLiveTransform();
				const list = useLayerTransformList(live, "drawing-1", transform);
				observedInRender.push(list.value);
				return { live, list };
			},
			{ initialProps: { transform: baseTransform } },
		);

		expect(observedInRender[0]).toEqual(toTransformList(baseTransform));

		const recentered: Transform = { ...baseTransform, x: 250, y: 210 };
		await hook.rerender({ transform: recentered });

		// The render itself sees the new transform before any mapper runs.
		expect(observedInRender.at(-1)).toEqual(toTransformList(recentered));
		expect(hook.result.current.list.value).toEqual(toTransformList(recentered));
		await hook.unmount();
		expect(mappers.size).toBe(0);
	});

	test("keeps the same mutable and mapper when resting is cloned with identical values", async () => {
		const hook = await renderHook(
			({ transform }: { transform: Transform }) => {
				const liveRef = useRef<ReturnType<typeof useLiveTransform> | null>(
					null,
				);
				const live = useLiveTransform();
				liveRef.current ??= live;
				return useLayerTransformList(liveRef.current, "drawing-1", transform);
			},
			{ initialProps: { transform: baseTransform } },
		);

		const firstList = hook.result.current;
		const startsBefore = jest.mocked(reanimated.startMapper).mock.calls.length;

		await hook.rerender({ transform: { ...baseTransform } });

		expect(hook.result.current).toBe(firstList);
		expect(jest.mocked(reanimated.startMapper).mock.calls.length).toBe(
			startsBefore,
		);
		await hook.unmount();
	});

	test("skips writes when live moves an unrelated layer and updates when it moves this layer", async () => {
		const hook = await renderHook(() => {
			const live = useLiveTransform();
			const list = useLayerTransformList(live, "drawing-1", baseTransform);
			return { live, list };
		});

		const initialArray = hook.result.current.list.value;
		const [runMapper] = [...mappers.values()];
		expect(runMapper).toBeDefined();

		// Another layer is active: mapper must leave the transform array untouched.
		hook.result.current.live.activeId.value = "other-layer";
		hook.result.current.live.x.value = 999;
		runMapper();
		expect(hook.result.current.list.value).toBe(initialArray);

		// This layer is active: mapper writes the live transform list.
		hook.result.current.live.activeId.value = "drawing-1";
		hook.result.current.live.x.value = 320;
		hook.result.current.live.y.value = 410;
		hook.result.current.live.scaleX.value = 1.5;
		hook.result.current.live.scaleY.value = 1.5;
		hook.result.current.live.rotation.value = 0.25;
		runMapper();
		expect(hook.result.current.list.value).toEqual(
			toTransformList({
				x: 320,
				y: 410,
				scaleX: 1.5,
				scaleY: 1.5,
				rotation: 0.25,
			}),
		);

		await hook.unmount();
		expect(mappers.size).toBe(0);
	});
});
