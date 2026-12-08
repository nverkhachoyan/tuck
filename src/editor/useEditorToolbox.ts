import { createRef, useState } from "react";
import type { ViewInstance } from "react-native";
import { toolbarEntries } from "./chrome/editorChrome";
import { shortcutGroups, toolsByKey } from "./shortcuts";
import { definitionOf, type ToolList } from "./tools/defineTool";

export function useEditorToolbox(tools: ToolList, toolbar: readonly string[]) {
	const [toolbox] = useState(() => {
		const specs = Object.fromEntries(
			Object.entries(tools).map(([id, tool]) => [id, tool.spec]),
		);
		const isAvailable = (id: string) => {
			const tool = tools[id];
			return tool ? (definitionOf(tool).available?.() ?? true) : true;
		};
		const entries = toolbarEntries(specs, toolbar, isAvailable);
		// Where each tool with a sheet opens it on a wide window: beside its
		// rail button.
		const sheetAnchors = Object.fromEntries(
			Object.entries(tools)
				.filter(([, tool]) => definitionOf(tool).views.Sheet)
				.map(([id]) => [id, createRef<ViewInstance>()]),
		);
		return {
			tools,
			specs,
			toolbar,
			entries,
			sheetAnchors,
			toolsByKey: toolsByKey(entries, specs, isAvailable),
			shortcutGroups: shortcutGroups(entries, specs, isAvailable),
		};
	});
	return toolbox;
}
