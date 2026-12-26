import { afterEach, expect, jest, test } from "@jest/globals";
import type * as Reconciler from "react-native-skia/lib/module/sksg/Reconciler";

type Task = { expires: number; callback: ((late: boolean) => unknown) | null };

// How long React Native lets a task wait, by React's priority from 1 to 5.
const TIMEOUT_MS = [0, 0, 250, 5000, 10_000, 300_000];
const TOUCH = 1;

// React Native's own queue: the task that expires first runs first.
function runtimeScheduler() {
	let now = 0;
	const tasks: Task[] = [];
	const schedule = (priority: number, callback: Task["callback"]) => {
		const task = { expires: now + TIMEOUT_MS[priority], callback };
		tasks.push(task);
		return task;
	};
	return {
		unstable_scheduleCallback: schedule,
		unstable_cancelCallback: (task: Task) => {
			task.callback = null;
		},
		unstable_shouldYield: () => false,
		unstable_requestPaint: () => {},
		unstable_now: () => now,
		unstable_getCurrentPriorityLevel: () => TOUCH,
		unstable_ImmediatePriority: 1,
		unstable_UserBlockingPriority: 2,
		unstable_NormalPriority: 3,
		unstable_LowPriority: 4,
		unstable_IdlePriority: 5,
		runNext: () => {
			const due = tasks
				.filter((task) => task.callback)
				.sort((a, b) => a.expires - b.expires)[0];
			const callback = due?.callback;
			if (!callback) return false;
			now += 1;
			due.callback = null;
			const more = callback(due.expires <= now);
			if (typeof more === "function") due.callback = more as Task["callback"];
			return true;
		},
	};
}

afterEach(() => {
	Reflect.deleteProperty(globalThis, "nativeRuntimeScheduler");
	Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});

// Native bundles read `src`, the docs `lib/module`.
test.each(["src", "lib/module"])(
	"the canvas in %s draws during a drag whose next touch is always waiting",
	(build) => {
		const queue = runtimeScheduler();
		Object.assign(globalThis, {
			nativeRuntimeScheduler: queue,
			IS_REACT_ACT_ENVIRONMENT: false,
		});
		jest.isolateModules(() => {
			const { Skia, Group } =
				require("react-native-skia") as typeof import("react-native-skia");
			const { SkiaSGRoot } = require(
				`react-native-skia/${build}/sksg/Reconciler`,
			) as typeof Reconciler;
			const root = new SkiaSGRoot(Skia as never);
			const drawn = () =>
				(root.sg.children[0]?.props as { opacity?: number } | undefined)
					?.opacity;

			const TOUCHES = 20;
			const seen = new Set<number | undefined>();
			const touch = (step: number) => () => {
				if (step < TOUCHES) {
					queue.unstable_scheduleCallback(TOUCH, touch(step + 1));
				}
				seen.add(drawn());
				void root.render(<Group opacity={step / TOUCHES} />);
			};
			queue.unstable_scheduleCallback(TOUCH, touch(1));
			while (queue.runNext()) {}

			expect(drawn()).toBe(1);
			expect(seen.size).toBeGreaterThan(TOUCHES / 2);
		});
	},
);
