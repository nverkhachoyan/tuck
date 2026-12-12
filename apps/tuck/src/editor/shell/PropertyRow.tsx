import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, space, typography } from "@/ui/theme";
import { BAR_ITEM_HEIGHT } from "./ContextBar";

export function PropertyRows({ children }: { children: ReactNode }) {
	return <View style={styles.rows}>{children}</View>;
}

export function PropertyRow({
	label,
	stacked = false,
	children,
}: {
	label: string;
	// Puts the label over a control too wide to sit beside it.
	stacked?: boolean;
	children: ReactNode;
}) {
	return (
		<View style={stacked ? styles.stacked : styles.row}>
			<Text style={[styles.label, !stacked && styles.labelBeside]}>
				{label}
			</Text>
			<View style={!stacked && styles.control}>{children}</View>
		</View>
	);
}

const styles = StyleSheet.create({
	rows: {
		paddingHorizontal: 20,
		gap: space.xs,
	},
	row: {
		minHeight: BAR_ITEM_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
	},
	stacked: {
		gap: space.xxs,
	},
	label: {
		...typography.label,
		color: colors.textSecondary,
	},
	labelBeside: {
		width: 88,
	},
	control: {
		flex: 1,
		flexDirection: "row",
		alignItems: "center",
	},
});
