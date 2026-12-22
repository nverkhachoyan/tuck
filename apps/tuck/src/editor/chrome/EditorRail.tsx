import { type RefObject, useRef, useState } from "react";
import { StyleSheet, View, type ViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Popover } from "@/ui/overlays/Popover";
import { colors } from "@/ui/theme";
import { ToolButton } from "../controls/ToolButton";
import { BUILT_IN_TOOL_GROUPS, type ToolId } from "../tools/toolSpecs";
import { wideToolSections } from "./editorChrome";
import { ToolSections } from "./ToolSections";
import { mapStarters, type Toolbox, ToolsPanel } from "./ToolsPanel";
import { RAIL_WIDTH } from "./useEditorLayout";

/**
 * The editing tools on a wide screen, in a strip docked to the left edge.
 * Picking a tool while another is open finishes the earlier one first.
 */
export function EditorRail({
	toolbox: { entries, sections, busy, hasImage, startTool },
	tool,
	putDownTool,
	stickerAnchor,
	kitsAnchor,
}: {
	toolbox: Toolbox;
	tool: ToolId | null;
	putDownTool: () => void;
	// The Sticker and Kits buttons, which their sheets open beside.
	stickerAnchor: RefObject<ViewInstance | null>;
	kitsAnchor: RefObject<ViewInstance | null>;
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
				tools={entries}
				vertical
				tool={tool}
				busy={busy}
				hasImage={hasImage}
				startTool={railStarters}
				anchors={{ sticker: stickerAnchor, kits: kitsAnchor }}
				groups={BUILT_IN_TOOL_GROUPS}
				after={
					sections.length > 0 && (
						<ToolButton
							label="All tools"
							icon="ion:grid-outline"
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
						sections={wideToolSections(sections)}
						chosen={tool}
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
