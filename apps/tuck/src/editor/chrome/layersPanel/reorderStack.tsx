import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet } from "react-native";
import {
	type NativeGesture,
	usePanGesture,
} from "react-native-gesture-handler";
import {
	type SharedValue,
	useAnimatedStyle,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import { hapticTick } from "@/platform/haptics";
import {
	isUnseenDrag,
	lateTravel,
	type Press,
	pressAfterUpdate,
	pressAt,
} from "@/ui/lateDrag";
import { colors, radii } from "@/ui/theme";

// Blocks one above another at absolute positions, taken on the UI thread from
// their order and heights, so a drag slides them without React rendering until
// it ends. The Layers list is one stack, and so is each open group in it.

const SETTLE = { duration: 160 };

export function moveItem<T>(
	items: readonly T[],
	from: number,
	to: number,
): T[] {
	"worklet";
	const next = items.slice();
	const [item] = next.splice(from, 1);
	next.splice(to, 0, item);
	return next;
}

/**
 * Where a block dragged `dy` from `startSlot` is drawn, kept within the stack,
 * and the slot it would drop into: the one whose resting top is nearest.
 * `heights` are the blocks' in the order the drag started from.
 */
export function dragRow(
	heights: readonly number[],
	startSlot: number,
	dy: number,
): { top: number; slot: number } {
	"worklet";
	let startTop = 0;
	let lastTop = 0;
	for (let i = 0; i < heights.length; i++) {
		if (i < startSlot) startTop += heights[i];
		if (i !== startSlot) lastTop += heights[i];
	}
	const top = Math.min(Math.max(startTop + dy, 0), lastTop);
	let slot = 0;
	let slotTop = 0;
	let nearest = top;
	for (let i = 0; i < heights.length; i++) {
		if (i === startSlot) continue;
		slotTop += heights[i];
		const distance = Math.abs(top - slotTop);
		if (distance > nearest) break;
		nearest = distance;
		slot++;
	}
	return { top, slot };
}

type StackState = {
	order: readonly string[];
	heights: Readonly<Record<string, number>>;
	// Whether blocks slide to a new place or are there at once.
	slides: boolean;
};

function restingTop({ order, heights }: StackState, id: string): number {
	"worklet";
	let top = 0;
	for (const above of order) {
		if (above === id) return top;
		top += heights[above];
	}
	return -1;
}

// Takes the order and heights React rendered. When they're not what the last
// drop left, the blocks changed some other way, which ends a drag among them:
// the dragged one may be gone, and its gesture with it. A render without every
// drop is older than the list, and another comes once React has them all.
function syncStack(
	state: SharedValue<StackState>,
	rest: SharedValue<readonly string[]>,
	dragId: SharedValue<string | null>,
	drops: SharedValue<number>,
	next: StackState,
	renderedDrops: number,
) {
	"worklet";
	if (renderedDrops < drops.value) return;
	const { order, heights } = next;
	const unchanged =
		order.length === rest.value.length &&
		order.every(
			(id, slot) =>
				id === rest.value[slot] && heights[id] === state.value.heights[id],
		);
	if (unchanged) return;
	dragId.value = null;
	rest.value = order;
	state.value = next;
}

export type ReorderList = {
	// Shared by every stack in the list, which has one drag at a time.
	dragId: SharedValue<string | null>;
	scrollGesture: NativeGesture | null;
};

export type ReorderStack = ReorderList & {
	ids: readonly string[];
	tops: readonly number[];
	state: SharedValue<StackState>;
	rest: SharedValue<readonly string[]>;
	drops: SharedValue<number>;
	onMove: (id: string, belowId: string | null) => void;
	onDrop: (id: string, belowId: string | null) => void;
};

export function useReorderStack({
	dragId,
	scrollGesture,
	ids,
	heights,
	expanded,
	onMove,
}: ReorderList & {
	ids: readonly string[];
	heights: readonly number[];
	// The blocks a change of this resizes don't slide, or those below an opened
	// one would pass over what it shows.
	expanded?: ReadonlySet<string>;
	onMove: (id: string, belowId: string | null) => void;
}): ReorderStack {
	const heightsById = useMemo(
		() => Object.fromEntries(ids.map((id, slot) => [id, heights[slot]])),
		[ids, heights],
	);
	const tops = useMemo(() => {
		let top = 0;
		return heights.map((height) => {
			top += height;
			return top - height;
		});
	}, [heights]);
	const state = useSharedValue<StackState>({
		order: ids,
		heights: heightsById,
		slides: true,
	});
	const rest = useSharedValue(ids);
	const drops = useSharedValue(0);
	const [renderedDrops, setRenderedDrops] = useState(0);
	const onDrop = useCallback(
		(id: string, belowId: string | null) => {
			onMove(id, belowId);
			setRenderedDrops((count) => count + 1);
		},
		[onMove],
	);
	const shownExpanded = useRef(expanded);

	useLayoutEffect(() => {
		const next = {
			order: ids,
			heights: heightsById,
			slides: shownExpanded.current === expanded,
		};
		shownExpanded.current = expanded;
		const args = [state, rest, dragId, drops, next, renderedDrops] as const;
		if (Platform.OS === "web") syncStack(...args);
		else scheduleOnUI(syncStack, ...args);
	}, [state, rest, dragId, drops, ids, heightsById, expanded, renderedDrops]);

	return {
		dragId,
		scrollGesture,
		ids,
		tops,
		state,
		rest,
		drops,
		onMove,
		onDrop,
	};
}

/** The drag of one block: `pan` for its handle, `style` for its place. */
export function useReorder(id: string, slot: number, stack: ReorderStack) {
	const { dragId, scrollGesture, ids, tops, state, rest, drops } = stack;
	const { onMove, onDrop } = stack;
	const startSlot = useSharedValue(0);
	const startHeights = useSharedValue<number[]>([]);
	const dragTop = useSharedValue(0);
	const press = useSharedValue<Press | null>(null);
	const late = useSharedValue(0);
	const renderedTop = tops[slot];

	const follow = useCallback(
		(translationY: number) => {
			"worklet";
			if (dragId.value !== id) return;
			const next = dragRow(
				startHeights.value,
				startSlot.value,
				translationY + late.value,
			);
			dragTop.value = next.top;
			const { order, heights } = state.value;
			const current = order.indexOf(id);
			if (next.slot !== current) {
				state.value = {
					order: moveItem(order, current, next.slot),
					heights,
					slides: true,
				};
				scheduleOnRN(hapticTick);
			}
		},
		[id, dragId, state, startHeights, startSlot, late, dragTop],
	);

	// The scroll view waits for the handle, so dragging it never scrolls.
	const pan = usePanGesture({
		minDistance: 0,
		block: scrollGesture ?? undefined,
		onTouchesDown: (event) => {
			if (event.numberOfTouches > 1) press.value = null;
		},
		onBegin: (event) => {
			press.value = pressAt(event);
		},
		onActivate: (event) => {
			if (dragId.value !== null) return;
			late.value = lateTravel(press.value, event).y;
			const { order, heights } = state.value;
			startSlot.value = order.indexOf(id);
			startHeights.value = order.map((other) => heights[other]);
			dragTop.value = restingTop(state.value, id);
			state.value = { order, heights, slides: true };
			dragId.value = id;
		},
		onUpdate: (event) => {
			press.value = pressAfterUpdate(press.value);
			follow(event.translationY);
		},
		onDeactivate: (event) => {
			if (isUnseenDrag(press.value, event)) follow(event.translationY);
		},
		onFinalize: () => {
			if (dragId.value !== id) return;
			dragId.value = null;
			const { order } = state.value;
			const end = order.indexOf(id);
			if (end !== startSlot.value) {
				rest.value = order;
				drops.value += 1;
				scheduleOnRN(onDrop, id, order[end + 1] ?? null);
			}
		},
	});

	const place = useAnimatedStyle(() => {
		const dragging = dragId.value === id;
		const resting = restingTop(state.value, id);
		// A new block is rendered before the stack has it.
		const top = resting === -1 ? renderedTop : resting;
		return {
			top: dragging
				? dragTop.value
				: state.value.slides
					? withTiming(top, SETTLE)
					: top,
			zIndex: dragging ? 1 : 0,
			backgroundColor: dragging ? colors.surfacePressed : "transparent",
			transform: [{ scale: withTiming(dragging ? 1.02 : 1, SETTLE) }],
		};
	}, [id, renderedTop]);

	return {
		id,
		dragId,
		pan,
		style: [styles.block, place],
		onMoveUp: slot > 0 ? () => onMove(id, ids[slot - 1]) : undefined,
		onMoveDown:
			slot < ids.length - 1
				? () => onMove(id, ids[slot + 2] ?? null)
				: undefined,
	};
}

export type Reorder = ReturnType<typeof useReorder>;

const styles = StyleSheet.create({
	block: {
		position: "absolute",
		left: 0,
		right: 0,
		borderRadius: radii.small,
	},
});
