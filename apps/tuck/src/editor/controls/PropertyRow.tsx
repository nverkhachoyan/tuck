import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { TextButton } from "@/ui/controls/TextButton";
import { Text } from "@/ui/Text";
import { colors, space, typography } from "@/ui/theme";
import { BAR_ITEM_HEIGHT } from "./BarControls";

// In line with the layers' rows.
const PANEL_PADDING = space.md;

/** A titled part of the wide editor's right panel, with a seam under it. */
export function PanelSection({
	title,
	onReset,
	children,
}: {
	title: string;
	onReset?: () => void;
	children: ReactNode;
}) {
	return (
		<View style={styles.section}>
			<View style={styles.sectionHead}>
				<Text
					style={styles.sectionTitle}
					numberOfLines={1}
					accessibilityRole="header"
				>
					{title}
				</Text>
				{onReset && <TextButton label="Reset" onPress={onReset} />}
			</View>
			{children}
		</View>
	);
}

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
	section: {
		paddingTop: space.sm,
		paddingBottom: space.sm,
		gap: 10,
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: colors.border,
	},
	sectionHead: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		paddingHorizontal: PANEL_PADDING,
	},
	sectionTitle: {
		...typography.labelStrong,
		color: colors.textPrimary,
		flexShrink: 1,
	},
	rows: {
		paddingHorizontal: PANEL_PADDING,
		gap: space.xs,
	},
	row: {
		minHeight: BAR_ITEM_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
	},
	stacked: {
		gap: 6,
	},
	label: {
		...typography.label,
		color: colors.textSecondary,
	},
	labelBeside: {
		// "Background" is wider than this at larger text sizes.
		minWidth: 78,
		paddingRight: space.xs,
	},
	control: {
		flex: 1,
		flexDirection: "row",
		alignItems: "center",
	},
});
