import { expect, jest, test } from "@jest/globals";
import { render } from "@testing-library/react-native";
import { MarkMenu } from "@/ui/controls/MarkMenu";
import type { MenuEntry } from "@/ui/controls/Menu";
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

const shortcutsIn = (entries: readonly MenuEntry[]): string[] =>
	entries.flatMap((entry) => {
		if (entry.type === "divider") return [];
		if (entry.type === "submenu") return shortcutsIn(entry.items);
		return entry.shortcut ? [`${entry.label} ${entry.shortcut}`] : [];
	});

test("off the web the menu shows no keyboard shortcuts", async () => {
	await render(
		<WideEditorHeader
			title="Untitled"
			documentSize={{ width: 100, height: 100 }}
			saved
			onBack={() => {}}
			onExport={() => {}}
			onZoom={() => {}}
			rulers={{ shown: true, toggle: () => {} }}
			inspector={{ open: true, toggle: () => {} }}
			zen={{ active: false, toggle: () => {} }}
			onShortcuts={() => {}}
		>
			{null}
		</WideEditorHeader>,
	);
	expect(
		shortcutsIn(jest.mocked(MarkMenu).mock.lastCall?.[0].items ?? []),
	).toEqual([]);
});

test("omitting onZoom hides zoom actions from View while keeping other View toggles", async () => {
	await render(
		<WideEditorHeader
			title="Untitled"
			documentSize={{ width: 100, height: 100 }}
			saved
			onBack={() => {}}
			rulers={{ shown: true, toggle: () => {} }}
			inspector={{ open: true, toggle: () => {} }}
			zen={{ active: false, toggle: () => {} }}
		>
			{null}
		</WideEditorHeader>,
	);
	const viewMenu = jest
		.mocked(MarkMenu)
		.mock.lastCall?.[0].items.find(
			(item) => item.type === "submenu" && item.label === "View",
		);
	const labels =
		viewMenu?.type === "submenu"
			? viewMenu.items.flatMap((item) => ("label" in item ? [item.label] : []))
			: [];
	expect(labels).toEqual(["Hide rulers", "Hide inspector", "Zen mode"]);
});
