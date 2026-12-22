import { StyleSheet, View } from "react-native";
import { BackgroundPicker } from "@/ui/color/BackgroundPicker";
import { NumberField } from "@/ui/controls/NumberField";
import { space } from "@/ui/theme";
import { OptionSegments } from "../../controls/OptionSegments";
import { PanelButton } from "../../controls/PanelButton";
import { PropertyRow, PropertyRows } from "../../controls/PropertyRow";
import { GRADIENT_PRESETS } from "../../document/background";
import type { EditorDocument } from "../../document/document";
import { useEditorContext } from "../editorContext";
import { PADDING_OPTIONS, useCanvasControls } from "./useCanvasControls";

/** The canvas's settings in the wide editor's right panel. */
export function CanvasProperties({
	document,
	onRestylePreview,
}: {
	document: EditorDocument;
	onRestylePreview: (document: EditorDocument | null) => void;
}) {
	const controls = useCanvasControls(document, onRestylePreview);
	const { documentColors, recentColors, setCustomColor, startEyedropper } =
		useEditorContext();
	return (
		<>
			<View style={styles.size}>
				<NumberField
					label="W"
					accessibilityLabel="Canvas width"
					value={controls.width}
					onCommit={(width) => controls.resize({ width })}
				/>
				<View style={styles.between} />
				<NumberField
					label="H"
					accessibilityLabel="Canvas height"
					value={controls.height}
					onCommit={(height) => controls.resize({ height })}
				/>
			</View>
			<PropertyRows>
				{controls.hasStartingPhoto ? (
					<>
						<PropertyRow label="Padding" stacked>
							<OptionSegments
								label="Canvas padding"
								variant="track"
								stretch
								options={PADDING_OPTIONS}
								selected={controls.paddingIndex}
								onSelect={controls.pickPadding}
							/>
						</PropertyRow>
						<View style={styles.buttonRow}>
							<PanelButton
								icon="image-frame"
								label="Frame photo"
								onPress={controls.framePhoto}
							/>
						</View>
					</>
				) : (
					<View style={styles.buttonRow}>
						<PanelButton
							icon="fit-to-screen-outline"
							label="Fit canvas to content"
							text="Fit to content"
							disabled={!controls.canFitToContent}
							onPress={controls.fitToContent}
						/>
					</View>
				)}
				<PropertyRow label="Background" stacked>
					<BackgroundPicker
						value={controls.background}
						presets={GRADIENT_PRESETS}
						layout="popover"
						wrap
						documentColors={documentColors}
						recentColors={recentColors}
						onPick={controls.pickBackground}
						onPickCustomColor={setCustomColor}
						onPreview={controls.previewBackground}
						onEndPreview={controls.endPreview}
						onStartEyedropper={startEyedropper}
					/>
				</PropertyRow>
			</PropertyRows>
		</>
	);
}

const styles = StyleSheet.create({
	size: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
		paddingHorizontal: space.md,
	},
	between: {
		width: 28,
	},
	buttonRow: {
		flexDirection: "row",
	},
});
