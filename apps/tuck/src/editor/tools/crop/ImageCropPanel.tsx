import { StyleSheet, View } from "react-native";
import { Text } from "@/ui/Text";
import { colors, compactControls, radii, space, typography } from "@/ui/theme";
import { PanelButton, PanelButtons } from "../../controls/PanelButton";
import { PropertyRow, PropertyRows } from "../../controls/PropertyRow";
import { RangeSlider } from "../../controls/SizeControls";
import { AspectChoice, useShownSize } from "./CropDock";
import { ASPECT_ROWS, ASPECTS } from "./cropOptions";
import type { ImageCropController } from "./useImageCropTool";

export function ImageCropPanel({
	controller,
}: {
	controller: ImageCropController;
}) {
	const size = useShownSize(controller.size);
	return (
		<View style={styles.panel}>
			<Text
				style={styles.size}
				accessibilityLabel={
					size
						? `Cropped size ${size.width} by ${size.height} pixels`
						: undefined
				}
			>
				{size && `${size.width} × ${size.height} px`}
			</Text>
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
											selected={id === controller.aspect}
											onPress={() => controller.pickAspect(id)}
											style={styles.aspect}
										/>
									),
								)}
							</View>
						))}
					</View>
				</PropertyRow>
				<PropertyRow label="Zoom" stacked>
					<RangeSlider
						label="Zoom"
						value={controller.zoom}
						min={1}
						max={Math.max(1, controller.maxZoom)}
						step={0.1}
						dragStep={0.01}
						formatValue={(v) => `${v.toFixed(1)}×`}
						onPreview={controller.previewZoom}
						onEndPreview={controller.endZoomPreview}
						onCommit={controller.commitZoom}
					/>
				</PropertyRow>
			</PropertyRows>
			<PanelButtons>
				<PanelButton
					icon="restore"
					label="Reset crop"
					text="Reset"
					disabled={!controller.changed}
					onPress={controller.reset}
				/>
			</PanelButtons>
		</View>
	);
}

const styles = StyleSheet.create({
	panel: {
		gap: space.sm,
	},
	size: {
		...typography.numeral,
		paddingHorizontal: space.md,
		textAlign: "center",
		color: colors.textSecondary,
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
