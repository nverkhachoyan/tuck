import { afterAll, describe, expect, test } from "@jest/globals";
import { render, screen } from "@testing-library/react-native";
import type { ComponentProps } from "react";
import { Dimensions, StyleSheet } from "react-native";
import { DockFooter } from "../Dock";

const nothing = () => {};
const window = Dimensions.get("window");

afterAll(() => Dimensions.set({ window }));

function renderFooter(
	width: number,
	props: Partial<ComponentProps<typeof DockFooter>>,
) {
	Dimensions.set({ window: { ...window, width, fontScale: 1 } });
	return render(<DockFooter title="Shape" {...props} />);
}

// How far in from the footer's edge a button at that end puts its box: the
// footer's padding, plus the margins of the button and everything around it.
function edgeRoom(name: string) {
	let room = 0;
	let node: ReturnType<typeof screen.getByRole> | null = screen.getByRole(
		"button",
		{ name },
	);
	while (node) {
		const style = StyleSheet.flatten(node.props.style) ?? {};
		room += (style.marginHorizontal ?? 0) + (style.paddingHorizontal ?? 0);
		// The button's own padding is inside its box.
		if (node.props.accessibilityRole === "button") {
			room -= style.paddingHorizontal ?? 0;
		}
		node = node.parent;
	}
	return room;
}

describe("the phone footer's buttons", () => {
	test.each([
		["Deselect", { onDone: nothing, doneLabel: "Deselect" }],
		["Reset", { onReset: nothing }],
	])("keeps the %s text button inside the footer", async (name, props) => {
		await renderFooter(390, props);
		expect(edgeRoom(name)).toBe(6);
	});

	test.each([
		["✓", "Done", { onDone: nothing }],
		["✕", "Cancel", { onCancel: nothing }],
		[
			"filled Done",
			"Redact 2 chosen",
			{
				onDone: nothing,
				doneLabel: "Redact 2 chosen",
				doneVariant: "primary" as const,
			},
		],
	])("leaves the %s where it was", async (_, name, props) => {
		await renderFooter(390, props);
		expect(edgeRoom(name)).toBe(8);
	});

	test.each([
		["with", { open: false, count: 3, onToggle: nothing }, 426],
		["without", undefined, 386],
	])(
		"gives up the title first beside a selection's action, %s Layers",
		async (_, layers, narrowest) => {
			const props = {
				layers,
				selectionAction: {
					id: "addToStickers",
					label: "Add to stickers",
					icon: "sticker-emoji" as const,
					onPress: nothing,
				},
				onDone: nothing,
				doneLabel: "Deselect",
			};
			const view = await renderFooter(narrowest - 1, props);
			expect(screen.queryByRole("header")).toBeNull();
			await view.unmount();
			await renderFooter(narrowest, props);
			expect(screen.getByRole("header")).toBeTruthy();
		},
	);
});
