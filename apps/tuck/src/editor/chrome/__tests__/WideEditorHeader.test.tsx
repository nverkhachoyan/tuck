import { expect, jest, test } from "@jest/globals";
import { render } from "@testing-library/react-native";
import { MarkMenu } from "@/ui/controls/MarkMenu";
import { WideEditorHeader } from "../WideEditorHeader";

jest.mock("@/ui/controls/MarkMenu", () => ({ MarkMenu: jest.fn(() => null) }));
jest.mock("@/ui/useWindowButtonsInset", () => ({
	useWindowButtonsInset: () => 0,
}));

test("New project offers Home's five choices, in Home's order", async () => {
	const newProject = {
		photo: jest.fn(),
		clipboard: jest.fn(),
		canvas: jest.fn(),
		template: jest.fn(),
		importProject: jest.fn(),
	};
	await render(
		<WideEditorHeader
			title="Untitled"
			documentSize={{ width: 100, height: 100 }}
			saved
			onBack={() => {}}
			newProject={newProject}
		>
			{null}
		</WideEditorHeader>,
	);
	const menu = jest
		.mocked(MarkMenu)
		.mock.lastCall?.[0].items.find(
			(item) => item.type === "submenu" && item.label === "New project",
		);
	const items = menu?.type === "submenu" ? menu.items : [];
	expect(
		items.map((item) => ("label" in item ? [item.label, item.icon] : [])),
	).toEqual([
		["Open photo", "images-outline"],
		["From clipboard", "clipboard-outline"],
		["Empty canvas…", "square-outline"],
		["From template…", "layers-outline"],
		["Import .tuck…", "archive-outline"],
	]);
	for (const item of items) if ("onPress" in item) item.onPress?.();
	for (const choose of Object.values(newProject)) {
		expect(choose).toHaveBeenCalledTimes(1);
	}
});
