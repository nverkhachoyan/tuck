import { StyleSheet, View } from "react-native";
import { BackgroundPicker } from "@/ui/color/BackgroundPicker";
import { NumberField } from "@/ui/controls/NumberField";
import { colors, compactControls, radii, space } from "@/ui/theme";
import { OptionSegments } from "../../controls/OptionSegments";
import { PanelButton, PanelButtons } from "../../controls/PanelButton";
import { PropertyRow, PropertyRows } from "../../controls/PropertyRow";
import { GRADIENT_PRESETS } from "../../document/background";
import { CANVAS_PADDING_PRESETS } from "../../document/documentEdits";
import { useEditorContext } from "../editorContext";
import {
	AspectChoice,
	PADDING_OPTIONS,
	rotateActions,
	StraightenDial,
	useShownSize,
} from "./CropDock";
import { ASPECT_ROWS, ASPECTS } from "./cropOptions";
import type { CropController } from "./useCropTool";

export function CropPanel({ controller }: { controller: CropController }) {
	const {
		anchor,
		aspect,
		pickAspect,
		resize,
		paddingPreset,
		applyPadding,
		framePhoto,
		background,
		setBackground,
	} = controller;
	const { documentColors, recentColors, setCustomColor } = useEditorContext();
	const size = useShownSize(controller.size);
	return (
		<View style={styles.panel}>
			<View style={styles.size}>
				<NumberField
					label="W"
					accessibilityLabel="Cropped width"
					value={size?.width ?? null}
					onCommit={(width) => resize({ width })}
				/>
				<NumberField
					label="H"
					accessibilityLabel="Cropped height"
					value={size?.height ?? null}
					onCommit={(height) => resize({ height })}
				/>
			</View>
			<PropertyRows>
				<PropertyRow label="Ratio" stacked>
					<View style={styles.ratioTrack}>
						{ASPECT_ROWS.map((row) => (
							<View key={row.join()} style={styles.aspects}>
								{ASPECTS.filter(({ id }) => row.includes(id)).map(
									({ id, label }) => (
										<AspectChoice
											key={id}
											label={label}
											variant="track"
											selected={id === aspect}
											onPress={() => pickAspect(id)}
											style={styles.aspect}
										/>
									),
								)}
							</View>
						))}
					</View>
				</PropertyRow>
				{anchor.layer && (
					<PropertyRow label="Straighten" stacked>
						<StraightenDial controller={controller} />
					</PropertyRow>
				)}
				{anchor.layer && (
					<PropertyRow label="Padding" stacked>
						<OptionSegments
							label="Canvas padding"
							variant="track"
							stretch
							options={PADDING_OPTIONS}
							selected={
								paddingPreset
									? CANVAS_PADDING_PRESETS.indexOf(paddingPreset)
									: -1
							}
							onSelect={(index) => {
								const next = CANVAS_PADDING_PRESETS[index];
								if (next) applyPadding(next);
							}}
						/>
					</PropertyRow>
				)}
				<PropertyRow label="Background" stacked>
					<BackgroundPicker
						value={background}
						presets={GRADIENT_PRESETS}
						layout="popover"
						wrap
						documentColors={documentColors}
						recentColors={recentColors}
						onPick={setBackground}
						onPreview={setBackground}
						onPickCustomColor={setCustomColor}
					/>
				</PropertyRow>
			</PropertyRows>
			<PanelButtons>
				{anchor.layer && (
					<PanelButton
						icon="image-frame"
						label="Frame photo"
						text="Frame photo"
						onPress={framePhoto}
					/>
				)}
				{rotateActions(controller).map(({ key, ...action }) => (
					<PanelButton key={key} {...action} />
				))}
			</PanelButtons>
		</View>
	);
}

const styles = StyleSheet.create({
	panel: {
		gap: space.sm,
	},
	size: {
		flexDirection: "row",
		gap: space.xs,
		paddingHorizontal: space.md,
	},
	ratioTrack: {
		padding: 3,
		gap: 3,
		borderRadius: radii.small + 2,
		borderCurve: "continuous",
		backgroundColor: colors.segmentTrack,
	},
	aspects: {
		flexDirection: "row",
		gap: 3,
	},
	aspect: {
		flex: 1,
		height: compactControls ? 28 : 32,
	},
});
