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
