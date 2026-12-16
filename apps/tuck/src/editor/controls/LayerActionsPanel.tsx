import { StyleSheet, View } from "react-native";
import { space } from "@/ui/theme";
import { BarButton } from "./ContextBar";
import { ToolButton, ToolRow } from "./ToolButton";
import type { ToolEntry, ToolIcon, ToolStarters } from "./toolList";

/**
 * A button a tool adds for the selected layers, like adding them to the
 * stickers. `busy` spins while its work runs.
 */
export type LayerAction = {
	label: string;
	icon: ToolIcon;
	busy?: boolean;
	disabled?: boolean;
	onPress: () => void;
};

type LayerActionsProps = {
	tools: readonly ToolEntry[];
	busy: readonly string[];
	startTool: ToolStarters;
};

/**
 * What only the selected photo, drawing, shape, or redaction can do, in
 * place of the tools, as the text panel is for text; the actions every
 * layer shares float by it (see `SelectionBar`). It's moved and sized on
 * the canvas, and tapping the canvas off it deselects it. `tools` are the
 * tools the layer offers (see `layerActionsFor`), spinning while in `busy`.
 */
export function LayerActionsPanel({
	tools,
	busy,
	startTool,
}: LayerActionsProps) {
	return (
		<ToolRow>
			{tools.map((entry) => (
				<ToolButton
					key={entry.id}
					label={entry.label}
					icon={entry.icon}
					busy={busy.includes(entry.id)}
					onPress={startTool[entry.id]}
				/>
			))}
		</ToolRow>
	);
}

/**
 * The same actions in the wide editor's header, each a 44-point button, with
 * the layer's kind as the bar's name and ✓ to deselect it, then `action`, which
 * a phone has in the dock's footer.
 */
export function LayerBar({
	tools = [],
	busy = [],
	startTool = {},
	action,
}: Partial<LayerActionsProps> & { action: LayerAction | undefined }) {
	return (
		<View style={styles.actions}>
			{tools.map((entry) => (
				<BarButton
					key={entry.id}
					label={entry.label}
					icon={entry.icon}
					shortcut={entry.key}
					busy={busy.includes(entry.id)}
					onPress={startTool[entry.id]}
				/>
			))}
			{action && <BarButton {...action} />}
		</View>
	);
}

const styles = StyleSheet.create({
	// The gap the scrolling row used to leave between every child. These
	// actions stay as they were; the tools' groups use their own spacing.
	actions: {
		flexDirection: "row",
		alignItems: "center",
		flexShrink: 0,
		gap: space.xs,
	},
});
