import { StyleSheet, View } from "react-native";
import { Text } from "@/ui/Text";
import { colors, space, typography } from "@/ui/theme";
import { ToolButton } from "../controls/ToolButton";
import type { ToolSection } from "../controls/toolList";
import { isSpotlightTool } from "./editorChrome";

const COLUMNS = 5;

/** Every tool in a grid under headings. A heading with no tool to show is left out. */
export function ToolSections({
	sections,
	chosen = null,
	busy,
	hasImage,
	onPick,
}: {
	sections: readonly ToolSection[];
	chosen?: string | null;
	busy: readonly string[];
	hasImage: boolean;
	onPick: (id: string) => void;
}) {
	return sections.map(({ title, tools }) => {
		const shown = tools.filter((entry) => !entry.needsImage || hasImage);
		if (shown.length === 0) return null;
		return (
			<View key={title}>
				<Text style={styles.heading} accessibilityRole="header">
					{title}
				</Text>
				<View style={styles.grid}>
					{shown.map((entry) => (
						<View key={entry.id} style={styles.cell}>
							<ToolButton
								label={entry.label}
								icon={entry.icon}
								shortcut={entry.key}
								compact
								spotlight={isSpotlightTool(entry.id)}
								selected={entry.id === chosen}
								chosenFill="ink"
								busy={busy.includes(entry.id)}
								onPress={() => onPick(entry.id)}
							/>
						</View>
					))}
				</View>
			</View>
		);
	});
}

const styles = StyleSheet.create({
	heading: {
		...typography.caption,
		fontWeight: "600",
		color: colors.textSecondary,
		paddingHorizontal: space.sm,
		paddingTop: space.xs,
		paddingBottom: space.xxs,
	},
	grid: {
		flexDirection: "row",
		flexWrap: "wrap",
		rowGap: space.xxs,
	},
	cell: {
		width: `${100 / COLUMNS}%`,
		alignItems: "center",
	},
});
