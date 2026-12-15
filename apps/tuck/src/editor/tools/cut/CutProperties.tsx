import { StyleSheet } from "react-native";
import { Text } from "@/ui/Text";
import { colors, typography } from "@/ui/theme";
import { isCutOutAvailable } from "../../detection/subjectDetection";
import type { ImageLayer } from "../../layers/image/image";
import { isCutOut } from "../../layers/image/mask";
import { PanelButton, PanelButtons } from "../../shell/PanelButton";
import { useStore } from "../../store";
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

export function CutProperties({
	layer,
	onEdit,
	onRemoveBg,
}: {
	layer: ImageLayer;
	onEdit: (image: ImageLayer) => void;
	onRemoveBg: (image: ImageLayer) => void;
}) {
	const { setMask, removeFills } = useStore((state) => state.actions);
	const cutOut = isCutOut(layer);
	const shown = !layer.hidden;
	const canRemoveBg = shown && isCutOutAvailable();
	return (
		<PanelButtons>
			<PanelButton
				label={cutOut ? "Edit cutout" : "Cut out"}
				text={cutOut ? "Edit" : undefined}
				icon={cutSpec.icon}
				shortcut={cutSpec.key}
				disabled={!shown}
				onPress={() => {
					if (shown) onEdit(layer);
				}}
			/>
			{cutOut ? (
				<PanelButton
					label="Restore photo"
					text="Restore"
					icon="image-outline"
					onPress={() => setMask(layer.id, null)}
				/>
			) : (
				canRemoveBg && (
					<PanelButton
						label={removeBgSpec.label}
						icon={removeBgSpec.icon}
						shortcut={removeBgSpec.key}
						onPress={() => onRemoveBg(layer)}
					/>
				)
			)}
			{shown && layer.fills && (
				<PanelButton
					label="Remove fills"
					icon="image-refresh-outline"
					onPress={() => removeFills(layer.id)}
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
