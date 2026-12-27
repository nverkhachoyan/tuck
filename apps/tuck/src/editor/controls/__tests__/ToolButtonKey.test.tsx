import { expect, jest, test } from "@jest/globals";
import { render, screen } from "@testing-library/react-native";
import { Platform } from "react-native";
import { ToolButton, ToolRow } from "../ToolButton";

async function renderInRail() {
	await render(
		<ToolRow vertical>
			<ToolButton
				label="Select"
				icon="cursor-default-outline"
				shortcut="V"
				onPress={() => {}}
			/>
		</ToolRow>,
	);
}

test.each([
	["ios", 0],
	["android", 0],
	["web", 1],
] as const)("on %s the rail draws %i key letters", async (os, letters) => {
	jest.replaceProperty(Platform, "OS", os);
	await renderInRail();
	expect(screen.getByLabelText("Select")).toBeTruthy();
	expect(
		screen.queryAllByText("V", { includeHiddenElements: true }),
	).toHaveLength(letters);
});

test.each([true, false])(
	"ToolRow (vertical=%s) persists taps past the soft keyboard",
	async (vertical) => {
		await render(
			<ToolRow vertical={vertical}>
				<ToolButton label="Pen" icon="draw" shortcut="D" onPress={() => {}} />
			</ToolRow>,
		);
		const [scroller] = screen.container.queryAll(
			(candidate) => candidate.type === "RCTScrollView",
		);
		expect(scroller?.props.keyboardShouldPersistTaps).toBe("handled");
	},
);
