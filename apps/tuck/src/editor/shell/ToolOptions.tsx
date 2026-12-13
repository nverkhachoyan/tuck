import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/ui/Text";
import { colors, typography } from "@/ui/theme";
import { Tray } from "./Tray";

export function ToolOptions({
	closeLabel,
	bottomInset,
	rightInset,
	onClose,
	dismissOnOutsidePress,
	children,
}: {
	closeLabel: string;
	bottomInset: number;
	rightInset?: number;
	onClose: () => void;
	dismissOnOutsidePress?: boolean;
	children: ReactNode;
}) {
	return (
		<Tray
			bottomInset={bottomInset}
			rightInset={rightInset}
			dismissLabel={closeLabel}
			onDismiss={onClose}
			dismissOnOutsidePress={dismissOnOutsidePress}
		>
			<View style={styles.options}>{children}</View>
		</Tray>
	);
}

export function ToolOption({
	label,
	children,
}: {
	label: string;
	children: ReactNode;
}) {
	return (
		<View style={styles.option}>
			<Text style={styles.optionLabel}>{label}</Text>
			{children}
		</View>
	);
}

export function ToolChoices({
	nowrap = false,
	children,
}: {
	nowrap?: boolean;
	children: ReactNode;
}) {
	return (
		<View style={[styles.choices, nowrap && styles.choicesNowrap]}>
			{children}
		</View>
	);
}

const styles = StyleSheet.create({
	options: {
		gap: 6,
		paddingHorizontal: 20,
		paddingTop: 12,
		paddingBottom: 10,
	},
	option: {
		gap: 2,
	},
	optionLabel: {
		...typography.labelStrong,
		color: colors.textSecondary,
	},
	choices: {
		flexDirection: "row",
		flexWrap: "wrap",
		// As the swatches do, so the rows' first choices line up.
		marginHorizontal: -9,
	},
	choicesNowrap: {
		flexWrap: "nowrap",
		marginHorizontal: 0,
	},
});
