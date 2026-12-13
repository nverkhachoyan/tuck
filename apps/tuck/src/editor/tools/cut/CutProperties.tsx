import { StyleSheet } from "react-native";
import { Text } from "@/ui/Text";
import { colors, typography } from "@/ui/theme";
import { PanelButton, PanelButtons } from "../../shell/PanelButton";
import { applyButtons } from "./CutBar";
import { cutSpec } from "./cutSpec";
import { removeBgSpec } from "./removeBgSpec";
import type { CutController } from "./useCutTool";

export function CutResults({ controller }: { controller: CutController }) {
	return (
		<>
			{!controller.apply.newLayer && (
				<Text style={styles.hint}>
					Select part of the photo, then choose what to do with it.
				</Text>
			)}
			<PanelButtons>{applyButtons(controller, PanelButton)}</PanelButtons>
		</>
	);
}

export function CutProperties({ controller }: { controller: CutController }) {
	const { cutOut, edit, restore, removeFills, removeBackground } =
		controller.selected;
	return (
		<PanelButtons>
			<PanelButton
				label={cutOut ? "Edit cutout" : "Cut out"}
				text={cutOut ? "Edit" : undefined}
				icon={cutSpec.icon}
				shortcut={cutSpec.key}
				disabled={!edit}
				onPress={() => edit?.()}
			/>
			{cutOut ? (
				<PanelButton
					label="Restore photo"
					text="Restore"
					icon="image-outline"
					onPress={() => restore?.()}
				/>
			) : (
				removeBackground && (
					<PanelButton
						label={removeBgSpec.label}
						icon={removeBgSpec.icon}
						shortcut={removeBgSpec.key}
						onPress={removeBackground}
					/>
				)
			)}
			{removeFills && (
				<PanelButton
					label="Remove fills"
					icon="image-refresh-outline"
					onPress={removeFills}
				/>
			)}
		</PanelButtons>
	);
}

const styles = StyleSheet.create({
	hint: {
		...typography.label,
		color: colors.textSecondary,
		paddingHorizontal: 20,
	},
});
