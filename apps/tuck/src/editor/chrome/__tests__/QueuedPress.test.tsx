import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type { ComponentProps, ReactElement } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { createBlankDocument } from "../../document/document";
import { createTextLayer } from "../../layers/text/text";
import { LayersPanel } from "../layersPanel/LayersPanel";
import { modeActionButtons } from "../modeActions";
import { QueuedPress } from "../QueuedPress";
import { SelectionBar, SelectionBarItems } from "../SelectionBar";

type Tap = {
	enabled: boolean;
	onDeactivate: (event: { canceled: boolean }) => void;
};

// Hands each button its tap, since a gesture can't be found by the view it's on.
const mockTaps = new Map<string, Tap>();
jest.mock("react-native-gesture-handler", () => ({
	...jest.requireActual<object>("react-native-gesture-handler"),
	useTapGesture: (config: object) => config,
	usePanGesture: (config: object) => config,
	GestureDetector: ({
		gesture,
		children,
	}: {
		gesture: Tap;
		children: React.ReactElement<{
			label?: string;
			accessibilityLabel?: string;
		}>;
	}) => {
		const label = children.props.label ?? children.props.accessibilityLabel;
		if (label) mockTaps.set(label, gesture);
		return children;
	},
}));

// The mock's own shared values start again on every render.
jest.mock("react-native-reanimated", () => {
	const { useState } = jest.requireActual<typeof import("react")>("react");
	return {
		...jest.requireActual<object>("react-native-reanimated/mock"),
		useSharedValue: (value: unknown) => useState(() => ({ value }))[0],
	};
});

const nothing = () => {};
// The mocked `scheduleOnRN` calls back from a microtask.
const landed = () => Promise.resolve();
const touch = { nativeEvent: { touches: [] } };

async function pressBothWays(label: string, log: string[]) {
	await fireEvent.press(screen.getByLabelText(label), touch);
	const fromReact = [...log];
	mockTaps.get(label)?.onDeactivate({ canceled: false });
	await landed();
	return { fromReact, all: log };
}

beforeEach(() => mockTaps.clear());

describe("the buttons that act on the selection wait their turn behind the canvas", () => {
	const actionsLogging = (log: string[]) => ({
		canMoveForward: true,
		canMoveBackward: true,
		onEdit: () => log.push("Edit"),
		onFillSlot: () => log.push("Add photo"),
		onArrange: (move: string) => log.push(move),
		onDuplicate: () => log.push("Duplicate"),
		onDelete: () => log.push("Delete"),
		onCopy: () => log.push("Copy"),
		onGroup: () => log.push("Group"),
	});

	test.each(["Edit", "Add photo", "Duplicate", "Delete"])(
		"%s in the phone's strip",
		async (label) => {
			const log: string[] = [];
			await render(
				<SelectionBar
					{...actionsLogging(log)}
					stretched={false}
					selectionKey="a"
				/>,
			);
			const { fromReact, all } = await pressBothWays(label, log);
			expect(fromReact).toEqual([]);
			expect(all).toEqual([label]);
		},
	);

	test("the order in the phone's Arrange", async () => {
		const log: string[] = [];
		await render(
			<SafeAreaProvider
				initialMetrics={{
					frame: { x: 0, y: 0, width: 390, height: 844 },
					insets: { top: 0, left: 0, right: 0, bottom: 0 },
				}}
			>
				<SelectionBar
					{...actionsLogging(log)}
					stretched={false}
					selectionKey="a"
				/>
			</SafeAreaProvider>,
		);
		mockTaps.get("Arrange")?.onDeactivate({ canceled: false });
		await act(landed);
		const { fromReact, all } = await pressBothWays("To back", log);
		expect(fromReact).toEqual([]);
		expect(all).toEqual(["back"]);
	});

	test.each(["Edit", "Add photo", "Group", "Copy", "Duplicate", "Delete"])(
		"%s in the wide bar",
		async (label) => {
			const log: string[] = [];
			await render(<SelectionBarItems {...actionsLogging(log)} />);
			const { fromReact, all } = await pressBothWays(label, log);
			expect(fromReact).toEqual([]);
			expect(all).toEqual([label]);
		},
	);

	test.each(["dock", "bar"] as const)(
		"Delete for what the open tool drew, in the %s",
		async (place) => {
			const log: string[] = [];
			const { remove } = modeActionButtons(
				{ onDelete: () => log.push("deleted"), deleteLabel: "Delete drawing" },
				place,
			);
			await render(remove as ReactElement);
			const { fromReact, all } = await pressBothWays("Delete drawing", log);
			expect(fromReact).toEqual([]);
			expect(all).toEqual(["deleted"]);
		},
	);

	test("Lock in Layers", async () => {
		const log: string[] = [];
		const document = createBlankDocument(100, 100, null);
		const layer = { ...createTextLayer(document, "Note"), id: "note" };
		const props: ComponentProps<typeof LayersPanel> = {
			layout: "inspector",
			open: true,
			onClose: nothing,
			bottomInset: 0,
			layers: [layer],
			groups: [],
			background: null,
			selectedLayerIds: [],
			onSelect: nothing,
			onMoveEntry: nothing,
			onMoveInGroup: nothing,
			onSetBackground: nothing,
			onSetHidden: nothing,
			onSetLocked: (id, locked) => log.push(`${id} ${locked}`),
			onDelete: nothing,
			onSetGroupHidden: nothing,
			onSetGroupLocked: nothing,
			onDeleteGroup: nothing,
			onRenameGroup: nothing,
		};
		await render(<LayersPanel {...props} />, {
			wrapper: GestureHandlerRootView,
		});
		const { fromReact, all } = await pressBothWays("Lock Note", log);
		expect(fromReact).toEqual([]);
		expect(all).toEqual(["note true"]);
	});
});

describe("a button that opens something, right after a canvas gesture", () => {
	const actions = {
		canMoveForward: true,
		canMoveBackward: true,
		onArrange: nothing,
		onDuplicate: nothing,
		onDelete: nothing,
		onCopy: nothing,
	};
	const expanded = (label: string) =>
		screen.getByRole("button", { name: label }).props.accessibilityState
			.expanded;
	const tap = async (label: string) => {
		mockTaps.get(label)?.onDeactivate({ canceled: false });
		await act(landed);
	};
	const wrapper = ({ children }: { children: ReactElement }) => (
		<SafeAreaProvider
			initialMetrics={{
				frame: { x: 0, y: 0, width: 390, height: 844 },
				insets: { top: 0, left: 0, right: 0, bottom: 0 },
			}}
		>
			{children}
		</SafeAreaProvider>
	);
	const strip = (selectionKey: string) => (
		<SelectionBar {...actions} selectionKey={selectionKey} stretched={false} />
	);

	test.each(["Arrange", "More"])(
		"%s in the phone's strip opens from the tap, not from React's press",
		async (label) => {
			await render(strip("a"), { wrapper });
			await fireEvent.press(screen.getByLabelText(label), touch);
			expect(expanded(label)).toBe(false);
			await tap(label);
			expect(expanded(label)).toBe(true);
		},
	);

	test("Arrange in the wide bar opens from the tap, not from React's press", async () => {
		await render(<SelectionBarItems {...actions} />, { wrapper });
		await fireEvent.press(screen.getByLabelText("Arrange"), touch);
		expect(expanded("Arrange")).toBe(false);
		await tap("Arrange");
		expect(expanded("Arrange")).toBe(true);
	});

	test("another selection closes what the strip has open", async () => {
		const { rerender } = await render(strip("a"), { wrapper });
		await tap("Arrange");
		await rerender(strip("b"));
		expect(expanded("Arrange")).toBe(false);
	});
});

const Button = (_: { label: string }) => null;

test("a tap runs what the button does by the time it arrives", async () => {
	const log: string[] = [];
	const deleting = (layer: string) => (
		<QueuedPress onPress={() => log.push(layer)}>
			{() => <Button label="Delete" />}
		</QueuedPress>
	);
	const { rerender } = await render(deleting("older"));
	const tap = mockTaps.get("Delete");
	await rerender(deleting("newer"));
	tap?.onDeactivate({ canceled: false });
	await landed();
	expect(log).toEqual(["newer"]);
});

test("a disabled button takes no tap", async () => {
	await render(
		<SelectionBarItems
			canMoveForward
			canMoveBackward
			onArrange={nothing}
			onDuplicate={nothing}
			onDelete={nothing}
			onCopy={nothing}
			saveToKit={{
				label: "Save to kit",
				icon: "view-grid-plus-outline",
				disabled: true,
				onPress: nothing,
			}}
		/>,
	);
	expect(mockTaps.get("Save to kit")?.enabled).toBe(false);
	expect(mockTaps.get("Copy")?.enabled).toBe(true);
});
