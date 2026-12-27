import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Profiler } from "react";
import { StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import * as worklets from "react-native-worklets";
import { echoedDrag, lateDrag, unseenDrag } from "@/ui/__tests__/panDrags";
import {
	createBlankDocument,
	type LayerGroup,
} from "../../../document/document";
import type { Layer } from "../../../layers/layer";
import { createTextLayer } from "../../../layers/text/text";
import { ROW_HEIGHT } from "../LayerRow";
import { LayersPanel } from "../LayersPanel";

type Pan = {
	onActivate: () => void;
	onUpdate: (event: { translationY: number }) => void;
	onFinalize: () => void;
};

// Hands each handle its pan's callbacks, since a gesture can't be found by the
// view it's on.
jest.mock("react-native-gesture-handler", () => {
	const actual = jest.requireActual<object>("react-native-gesture-handler");
	const { cloneElement } = jest.requireActual<typeof import("react")>("react");
	return {
		...actual,
		usePanGesture: (config: object) => config,
		GestureDetector: ({
			gesture,
			children,
		}: {
			gesture: object;
			children: React.ReactElement<object>;
		}) => cloneElement(children, { pan: gesture } as object),
	};
});

// The mock's own shared values start again on every render.
jest.mock("react-native-reanimated", () => {
	const { useState } = jest.requireActual<typeof import("react")>("react");
	return {
		...jest.requireActual<object>("react-native-reanimated/mock"),
		useSharedValue: (value: unknown) => useState(() => ({ value }))[0],
	};
});

const blank = createBlankDocument(100, 100, null);
const stackOf = (ids: readonly string[]): Layer[] =>
	ids.map((id) => ({ ...createTextLayer(blank, id), id }));
const group = (name: string, layerIds: string[]): LayerGroup => ({
	id: `${name}-id`,
	name,
	layerIds,
});

const onMoveEntry = jest.fn();
const onMoveInGroup = jest.fn();
const onRender = jest.fn();
const noop = () => {};

function panel(layers: Layer[], groups: LayerGroup[]) {
	return (
		<GestureHandlerRootView>
			<Profiler id="panel" onRender={onRender}>
				<LayersPanel
					layout="inspector"
					open
					layers={layers}
					groups={groups}
					background={null}
					selectedLayerIds={[]}
					bottomInset={0}
					onClose={noop}
					onSelect={noop}
					onMoveEntry={onMoveEntry}
					onMoveInGroup={onMoveInGroup}
					onSetBackground={noop}
					onSetHidden={noop}
					onSetLocked={noop}
					onDelete={noop}
					onRename={noop}
					onSetGroupHidden={noop}
					onSetGroupLocked={noop}
					onDeleteGroup={noop}
					onRenameGroup={noop}
				/>
			</Profiler>
		</GestureHandlerRootView>
	);
}

// Top first: d, the group with c and b, a.
const layers = stackOf(["a", "b", "c", "d"]);
const groups = [group("Pair", ["b", "c"])];

const handles = () =>
	screen
		.getAllByLabelText(/^Reorder /)
		.map((handle) => handle.props.accessibilityLabel.slice("Reorder ".length));
const pan = (name: string) =>
	screen.getByLabelText(`Reorder ${name}`).props.pan as Pan;
const press = (name: string) =>
	fireEvent.press(screen.getByRole("button", { name }));

async function drag(name: string, rows: number) {
	const { onActivate, onUpdate, onFinalize } = pan(name);
	await act(async () => {
		onActivate();
		onUpdate({ translationY: rows * ROW_HEIGHT });
		onFinalize();
	});
}

function moveActions(name: string) {
	const { accessibilityActions } = screen.getByRole("button", { name }).props;
	return (accessibilityActions as { name: string }[])
		.map((action) => action.name)
		.filter((action) => action !== "rename");
}

// How far down the list a row is drawn, in rows. One in a group is below the
// group's own row.
function rowTop(name: string) {
	const tops: number[] = [];
	let view = screen.getByLabelText(`Reorder ${name}`).parent;
	while (view) {
		const style = StyleSheet.flatten(view.props.style) ?? {};
		if (style.position === "absolute") tops.push(Number(style.top));
		view = view.parent;
	}
	const top = tops.reduce((sum, blockTop) => sum + blockTop, 0) / ROW_HEIGHT;
	return top + tops.length - 1;
}

beforeEach(() => {
	onMoveEntry.mockReset();
	onMoveInGroup.mockReset();
	onRender.mockReset();
	// The mock waits a frame, which no test here can see pass.
	jest
		.spyOn(worklets, "scheduleOnUI")
		.mockImplementation(((
			worklet: (...args: unknown[]) => void,
			...args: unknown[]
		) => worklet(...args)) as typeof worklets.scheduleOnUI);
});

describe("reordering a list with a group", () => {
	test("every row has a handle, also inside an open group", async () => {
		await render(panel(layers, groups));
		expect(handles()).toEqual(["d", "Pair", "a"]);
		await press("Expand Pair");
		expect(handles()).toEqual(["d", "Pair", "c", "b", "a"]);
	});

	test("the move actions stop at the ends of the list and the group", async () => {
		await render(panel(layers, groups));
		await press("Expand Pair");
		expect(moveActions("d")).toEqual(["moveDown"]);
		expect(moveActions("Pair")).toEqual(["moveUp", "moveDown"]);
		expect(moveActions("c")).toEqual(["moveDown"]);
		expect(moveActions("b")).toEqual(["moveUp"]);
		expect(moveActions("a")).toEqual(["moveUp"]);
	});

	test("the move actions move one place within the list or the group", async () => {
		await render(panel(layers, groups));
		await press("Expand Pair");
		const move = (name: string, actionName: string) =>
			fireEvent(screen.getByRole("button", { name }), "accessibilityAction", {
				nativeEvent: { actionName },
			});
		await move("Pair", "moveUp");
		expect(onMoveEntry).toHaveBeenLastCalledWith("Pair-id", "d");
		await move("Pair", "moveDown");
		expect(onMoveEntry).toHaveBeenLastCalledWith("Pair-id", null);
		await move("d", "moveDown");
		expect(onMoveEntry).toHaveBeenLastCalledWith("d", "a");
		expect(onMoveInGroup).not.toHaveBeenCalled();
		await move("b", "moveUp");
		expect(onMoveInGroup).toHaveBeenLastCalledWith("b", "c");
		await move("c", "moveDown");
		expect(onMoveInGroup).toHaveBeenLastCalledWith("c", null);
	});

	test("a layer is dragged past a closed group by one row, and an open one by half of it", async () => {
		await render(panel(layers, groups));
		await drag("d", 0.6);
		expect(onMoveEntry).toHaveBeenLastCalledWith("d", "a");
		// The document didn't take the move, which the list hears as a change.
		await screen.rerender(panel([...layers], groups));
		await press("Expand Pair");
		onMoveEntry.mockReset();
		await drag("d", 1.4);
		expect(onMoveEntry).not.toHaveBeenCalled();
		await drag("d", 1.6);
		expect(onMoveEntry).toHaveBeenLastCalledWith("d", "a");
	});

	test("a group is dragged whole, and stays open", async () => {
		await render(panel(layers, groups));
		await press("Expand Pair");
		await drag("Pair", 1);
		expect(onMoveEntry).toHaveBeenLastCalledWith("Pair-id", null);
		const moved = ["b", "c", "a", "d"].map(
			(id) => layers.find((layer) => layer.id === id) as Layer,
		);
		await screen.rerender(panel(moved, groups));
		await screen.rerender(panel(moved, groups));
		expect(handles()).toEqual(["d", "a", "Pair", "c", "b"]);
		expect(["d", "a", "Pair", "c", "b"].map(rowTop)).toEqual([0, 1, 2, 3, 4]);
	});

	test("a layer in a group stays within it", async () => {
		await render(panel(layers, groups));
		await press("Expand Pair");
		await drag("b", -9);
		expect(onMoveInGroup).toHaveBeenCalledWith("b", "c");
		expect(onMoveEntry).not.toHaveBeenCalled();
	});

	test("dropping a row where it started does nothing", async () => {
		await render(panel(layers, groups));
		const { onActivate, onUpdate, onFinalize } = pan("Pair");
		await act(async () => {
			onActivate();
			onUpdate({ translationY: ROW_HEIGHT });
			onUpdate({ translationY: 0 });
			onFinalize();
		});
		expect(onMoveEntry).not.toHaveBeenCalled();
	});

	test("a quick drag drops a row where a slow one does", async () => {
		const to = 2 * ROW_HEIGHT + 6;
		for (const play of [
			() => lateDrag(pan("d"), { from: ROW_HEIGHT * 1.5, to }),
			() => unseenDrag(pan("d"), { to }),
			() => echoedDrag(pan("d"), { to }),
		]) {
			const { unmount } = await render(panel(layers, groups));
			await act(async () => play());
			expect(onMoveEntry.mock.calls).toEqual([["d", null]]);
			onMoveEntry.mockReset();
			await unmount();
		}
	});

	test("a canceled drag or a second finger that had no update moves no row", async () => {
		await render(panel(layers, groups));
		const to = 2 * ROW_HEIGHT;
		await act(async () => {
			unseenDrag(pan("d"), { to, canceled: true });
			unseenDrag(pan("d"), { to, fingers: 2 });
		});
		expect(onMoveEntry).not.toHaveBeenCalled();
	});

	test("one drag runs at a time", async () => {
		await render(panel(layers, groups));
		const first = pan("d");
		await act(async () => first.onActivate());
		await drag("a", -2);
		expect(onMoveEntry).not.toHaveBeenCalled();
		await act(async () => {
			first.onUpdate({ translationY: ROW_HEIGHT });
			first.onFinalize();
		});
		expect(onMoveEntry).toHaveBeenCalledWith("d", "a");
	});
});

describe("a list that changes during a drag", () => {
	const start = async (name: string) => {
		const held = pan(name);
		await act(async () => {
			held.onActivate();
			held.onUpdate({ translationY: ROW_HEIGHT });
		});
		return async () => {
			await act(async () => {
				held.onUpdate({ translationY: ROW_HEIGHT * 2 });
				held.onFinalize();
			});
			expect(onMoveEntry).not.toHaveBeenCalled();
			expect(onMoveInGroup).not.toHaveBeenCalled();
		};
	};

	test("ends the drag when the dragged row goes, and the next one works", async () => {
		await render(panel(layers, groups));
		const release = await start("d");
		const rest = layers.slice(0, 3);
		await screen.rerender(panel(rest, groups));
		await release();
		await screen.rerender(panel(rest, groups));
		expect(["Pair", "a"].map(rowTop)).toEqual([0, 1]);
		await drag("Pair", 1);
		expect(onMoveEntry).toHaveBeenCalledWith("Pair-id", null);
	});

	test("ends the drag when a group opens or closes, and puts the rows back", async () => {
		await render(panel(layers, groups));
		await press("Expand Pair");
		const release = await start("b");
		await press("Collapse Pair");
		await release();
		await screen.rerender(panel(layers, groups));
		expect(["d", "Pair", "a"].map(rowTop)).toEqual([0, 1, 2]);
		await drag("a", -1);
		expect(onMoveEntry).toHaveBeenCalledWith("a", "Pair-id");
	});

	test("goes on when the same rows are drawn again", async () => {
		await render(panel(layers, groups));
		const held = pan("d");
		await act(async () => {
			held.onActivate();
			held.onUpdate({ translationY: ROW_HEIGHT });
		});
		await screen.rerender(panel([...layers], groups));
		await act(async () => held.onFinalize());
		expect(onMoveEntry).toHaveBeenCalledWith("d", "a");
	});

	test("goes on when an earlier drop is drawn after a later one", async () => {
		const late: (() => void)[] = [];
		const onRN = jest.spyOn(worklets, "scheduleOnRN").mockImplementation(((
			run: (...args: unknown[]) => void,
			...args: unknown[]
		) => {
			late.push(() => run(...args));
		}) as typeof worklets.scheduleOnRN);
		await render(panel(layers, groups));
		const [d, a] = [pan("d"), pan("a")];
		await act(async () => {
			d.onActivate();
			d.onUpdate({ translationY: ROW_HEIGHT });
			d.onFinalize();
			a.onActivate();
			a.onUpdate({ translationY: -ROW_HEIGHT });
			a.onFinalize();
			d.onActivate();
			d.onUpdate({ translationY: -ROW_HEIGHT });
		});
		// The group, d, a: the first drop alone.
		const [bottom, inGroupB, inGroupC, top] = layers;
		await screen.rerender(panel([bottom, top, inGroupB, inGroupC], groups));
		await act(async () => d.onFinalize());
		onRN.mockRestore();
		await act(async () => {
			for (const run of late) run();
		});
		expect(onMoveEntry.mock.calls).toEqual([
			["d", "a"],
			["a", "d"],
			["d", "a"],
		]);
	});

	test("puts the rows back when a drop changes nothing", async () => {
		await render(panel(layers, groups));
		await drag("d", 1);
		await screen.rerender(panel(layers, groups));
		expect(["d", "Pair", "a"].map(rowTop)).toEqual([0, 1, 2]);
	});
});

test("a drag down a list of 60 layers renders nothing until it ends", async () => {
	const many = stackOf(Array.from({ length: 60 }, (_, i) => `layer ${i}`));
	await render(panel(many, [group("Pair", ["layer 3", "layer 4"])]));
	const { onActivate, onUpdate, onFinalize } = pan("layer 59");
	onRender.mockReset();
	await act(async () => {
		onActivate();
		for (let y = 0; y <= 58 * ROW_HEIGHT; y += 4) onUpdate({ translationY: y });
		onUpdate({ translationY: 58 * ROW_HEIGHT });
	});
	expect(onRender).not.toHaveBeenCalled();
	await act(async () => onFinalize());
	expect(onMoveEntry).toHaveBeenCalledTimes(1);
	expect(onMoveEntry).toHaveBeenCalledWith("layer 59", null);
});
