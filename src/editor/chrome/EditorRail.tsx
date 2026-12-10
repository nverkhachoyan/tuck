import type { RefObject } from "react";
import { StyleSheet, View, type ViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors } from "@/ui/theme";
import type { ToolEntry, ToolStarters } from "../shell/toolList";
import type { ToolId } from "../tools/toolSpec";
import { mapStarters, ToolsPanel } from "./ToolsPanel";
import { RAIL_WIDTH } from "./useEditorLayout";

/**
 * The editing tools on a wide screen, in a strip docked to the left edge.
 * Picking a tool while another is open finishes the earlier one first.
 */
export function EditorRail({
	tools,
	chosen,
	busy,
	hasImage,
	startTool,
	tool,
	putDownTool,
	sheetAnchors,
	groups,
}: {
	tools: readonly ToolEntry[];
	chosen: string | null;
	busy: readonly string[];
	hasImage: boolean;
	startTool: ToolStarters;
	tool: ToolId | null;
	putDownTool: () => void;
	sheetAnchors?: Readonly<Record<string, RefObject<ViewInstance | null>>>;
	groups?: readonly string[];
}) {
	// A tool picked from the rail while another is open puts that one down.
	const fromRail = (start: () => void) => () => {
		if (tool) putDownTool();
		start();
	};
	const { bottom } = useSafeAreaInsets();
	return (
		<View style={[styles.rail, { paddingBottom: bottom }]}>
			<ToolsPanel
				tools={tools}
				vertical
				tool={chosen}
				busy={busy}
				hasImage={hasImage}
				startTool={mapStarters(startTool, fromRail)}
				anchors={sheetAnchors}
				groups={groups}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	// It scrolls its tools only when the window is shorter than they are.
	rail: {
		position: "absolute",
		top: 0,
		bottom: 0,
		left: 0,
		width: RAIL_WIDTH,
		backgroundColor: colors.background,
		borderRightWidth: StyleSheet.hairlineWidth,
		borderRightColor: colors.border,
	},
});
