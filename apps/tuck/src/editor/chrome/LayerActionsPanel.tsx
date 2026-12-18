import { StyleSheet, View } from "react-native";
import { space } from "@/ui/theme";
import { BarButton } from "../controls/BarControls";
import { ToolButton, ToolRow } from "../controls/ToolButton";
import type {
	LayerAction,
	ToolEntry,
	ToolStarters,
} from "../controls/toolList";

type LayerActionsProps = {
	tools: readonly ToolEntry[];
	busy: readonly string[];
	startTool: ToolStarters;
};

/**
 * What only the selected photo, drawing, shape, or redaction can do, in
 * place of the tools, as the text panel is for text; the actions every
 * layer shares sit in the strip above the dock (see `SelectionBar`). It's moved and sized on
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
 * The same actions in the wide editor's options bar, then `action`, which a
 * phone has in the dock's footer.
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
	actions: {
		flexDirection: "row",
		alignItems: "center",
		flexShrink: 0,
		gap: space.xs,
	},
});
