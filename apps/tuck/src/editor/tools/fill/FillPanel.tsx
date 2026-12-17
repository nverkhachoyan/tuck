import { StyleSheet, View } from "react-native";
import { Text } from "@/ui/Text";
import { colors, space, typography } from "@/ui/theme";
import { BarGroup, BarSections } from "../../controls/BarControls";
import { SizeChip, SizeChoices } from "../../controls/SizeControls";
import type { FillController } from "./useFillTool";

const UNSUPPORTED_MESSAGE = "Transparent images can't be filled";

export function FillBar({ controller }: { controller: FillController }) {
	const { settings, canFill, pickSize } = controller;
	return (
		<BarSections>
			<BarGroup>
				<SizeChip
					index={settings.sizeIndex}
					color={colors.textPrimary}
					onPick={pickSize}
				/>
			</BarGroup>
			{!canFill && (
				<BarGroup>
					<Text style={styles.barHint} numberOfLines={1}>
						{UNSUPPORTED_MESSAGE}
					</Text>
				</BarGroup>
			)}
		</BarSections>
	);
}

export function FillPanel({ controller }: { controller: FillController }) {
	const { settings, canFill, pickSize } = controller;
	return (
		<View style={styles.dock}>
			<SizeChoices
				index={settings.sizeIndex}
				color={colors.textPrimary}
				nowrap
				onPick={pickSize}
			/>
			{!canFill && (
				<Text style={styles.dockHint} numberOfLines={2}>
					{UNSUPPORTED_MESSAGE}
				</Text>
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	barHint: {
		...typography.label,
		color: colors.textSecondary,
		paddingHorizontal: space.xs,
	},
	dock: {
		flex: 1,
		alignItems: "center",
		justifyContent: "center",
		gap: space.xs,
		paddingHorizontal: space.md,
	},
	dockHint: {
		...typography.label,
		color: colors.textSecondary,
		textAlign: "center",
	},
});
