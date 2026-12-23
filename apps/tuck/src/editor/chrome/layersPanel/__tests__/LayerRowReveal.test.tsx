import { describe, expect, jest, test } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Platform, StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { createDocumentFromImage } from "../../../document/document";
import type * as LayersPanelModule from "../LayersPanel";

// LayerRow reads whether a mouse can hover as it loads.
jest.replaceProperty(Platform, "OS", "web");
globalThis.matchMedia = ((query: string) => ({
	matches: query === "(hover: hover)",
})) as typeof matchMedia;
const { LayersPanel } = require("../LayersPanel") as typeof LayersPanelModule;

const [photo] = createDocumentFromImage("photo.jpg", 4, 2, true).layers;
const noop = () => {};
const ICON_SIZE = 22;

type Node = ReturnType<typeof screen.getByRole>;

function wrapperOf(button: Node) {
	let node = button.parent;
	while (
		node &&
		StyleSheet.flatten(node.props.style)?.marginLeft === undefined
	) {
		node = node.parent;
	}
	if (!node) throw new Error("No wrapper around the button");
	return node;
}

// The buttons are right-aligned, so what stands right of one places it.
function offsetFromRight(label: RegExp) {
	const wrapper = wrapperOf(screen.getByRole("button", { name: label }));
	const siblings = wrapper.parent?.children as Node[];
	return siblings.slice(siblings.indexOf(wrapper) + 1).reduce((sum, next) => {
		const style = StyleSheet.flatten(next.props.style);
		return sum + Number(style.width ?? ICON_SIZE) + Number(style.marginLeft);
	}, 0);
}

describe("a layer row under a mouse", () => {
	test.each([
		{ state: { hidden: false, locked: true }, shown: [/^Unlock/] },
		{ state: { hidden: true, locked: false }, shown: [/^Show/] },
		{ state: { hidden: true, locked: true }, shown: [/^Show/, /^Unlock/] },
	])(
		"leaves a button shown at rest where it is, %j",
		async ({ state, shown }) => {
			await render(
				<GestureHandlerRootView>
					<LayersPanel
						layout="inspector"
						open
						layers={[{ ...photo, ...state }]}
						groups={[]}
						background={null}
						selectedLayerIds={[]}
						bottomInset={0}
						onClose={noop}
						onSelect={noop}
						onMoveEntry={noop}
						onMoveInGroup={noop}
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
				</GestureHandlerRootView>,
			);
			const rest = shown.map(offsetFromRight);
			await fireEvent(
				screen.getByRole("button", { name: /^Delete/ }),
				"pointerEnter",
				{ nativeEvent: { pointerType: "mouse" } },
			);
			expect(
				StyleSheet.flatten(
					wrapperOf(screen.getByRole("button", { name: /^Delete/ })).props
						.style,
				).opacity,
			).toBeUndefined();
			expect(shown.map(offsetFromRight)).toEqual(rest);
		},
	);
});
