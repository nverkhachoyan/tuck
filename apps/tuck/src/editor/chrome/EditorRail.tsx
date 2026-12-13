import { type RefObject, useRef, useState } from "react";
import { StyleSheet, View, type ViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Popover } from "@/ui/overlays/Popover";
import { colors } from "@/ui/theme";
import { ToolButton } from "../shell/ToolButton";
import type { ToolEntry, ToolSection, ToolStarters } from "../shell/toolList";
import type { ToolId } from "../tools/toolSpec";
import { ToolSections } from "./ToolSections";
import { mapStarters, ToolsPanel } from "./ToolsPanel";
import { RAIL_WIDTH } from "./useEditorLayout";

/**
 * The editing tools on a wide screen, in a strip docked to the left edge.
 * Picking a tool while another is open finishes the earlier one first.
 */
export function EditorRail({
	tools,
	sections,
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
	sections: readonly ToolSection[];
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
	const railStarters = mapStarters(startTool, fromRail);
	const { bottom } = useSafeAreaInsets();
	const allRef = useRef<ViewInstance>(null);
	const [allOpen, setAllOpen] = useState(false);
	// Waits for the card to be gone: iOS won't open a picker over a closing one.
	const picked = useRef<string | null>(null);
	const startPicked = () => {
		const id = picked.current;
		picked.current = null;
		if (id) railStarters[id]?.();
	};
	return (
		<View style={[styles.rail, { paddingBottom: bottom }]}>
			<ToolsPanel
				tools={tools}
				vertical
				tool={chosen}
				busy={busy}
				hasImage={hasImage}
				startTool={railStarters}
				anchors={sheetAnchors}
				groups={groups}
				after={
					sections.length > 0 && (
						<ToolButton
							label="All tools"
							icon="view-grid-outline"
							open={allOpen}
							buttonRef={allRef}
							onPress={() => setAllOpen(true)}
						/>
					)
				}
			/>
			<Popover
				anchor={allRef}
				label="All tools"
				open={allOpen}
				placement="beside"
				onClose={() => setAllOpen(false)}
				onDismiss={startPicked}
			>
				<View style={styles.allTools}>
					<ToolSections
						sections={sections}
						chosen={chosen}
						busy={busy}
						hasImage={hasImage}
						onPick={(id) => {
							picked.current = id;
							setAllOpen(false);
						}}
					/>
				</View>
			</Popover>
		</View>
	);
}

const styles = StyleSheet.create({
	rail: {
		width: RAIL_WIDTH,
		backgroundColor: colors.background,
		borderRightWidth: StyleSheet.hairlineWidth,
		borderRightColor: colors.border,
	},
	allTools: {
		width: 340,
		maxWidth: "100%",
	},
});
