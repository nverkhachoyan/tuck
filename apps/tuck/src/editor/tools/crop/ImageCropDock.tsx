import { Pressable, StyleSheet, View } from "react-native";
import { FadeRow, MeasuredItem } from "@/ui/controls/FadeRow";
import { interaction } from "@/ui/interaction";
import { Text } from "@/ui/Text";
import { colors, radii, space, typography, webTransition } from "@/ui/theme";
import { RangeSlider } from "../../controls/SizeControls";
import { AspectChoice } from "./CropDock";
import { ASPECTS } from "./cropOptions";
import type { ImageCropController } from "./useImageCropTool";

export function ImageCropDock({
	controller,
}: {
	controller: ImageCropController;
}) {
	const disabled = !controller.changed;
	return (
		<View style={styles.dock}>
			<FadeRow style={styles.ratios} contentStyle={styles.ratioContent}>
				{ASPECTS.map(({ id, label }) => (
					<MeasuredItem key={id} chosen={id === controller.aspect}>
						<AspectChoice
							label={label}
							selected={id === controller.aspect}
							onPress={() => controller.pickAspect(id)}
						/>
					</MeasuredItem>
				))}
			</FadeRow>
			<View style={styles.row}>
				<View style={styles.slider}>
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
				</View>
				<Pressable
					hitSlop={4}
					disabled={disabled}
					accessibilityRole="button"
					accessibilityLabel="Reset crop"
					accessibilityState={{ disabled }}
					onPress={controller.reset}
					style={(state) => {
						const { pressed, hovered } = interaction(state);
						return [
							styles.reset,
							webTransition,
							disabled && styles.resetDisabled,
							hovered && !disabled && styles.resetHovered,
							pressed && !disabled && styles.resetPressed,
						];
					}}
				>
					<Text style={styles.resetLabel}>Reset</Text>
				</Pressable>
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	dock: {
		flex: 1,
		justifyContent: "center",
		gap: space.xxs,
	},
	ratios: {
		alignSelf: "stretch",
	},
	ratioContent: {
		flexGrow: 1,
		justifyContent: "center",
		alignItems: "center",
		gap: space.xs,
		paddingHorizontal: space.sm,
	},
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
		paddingHorizontal: space.md,
	},
	slider: {
		flex: 1,
		minWidth: 0,
	},
	reset: {
		height: 36,
		paddingHorizontal: space.sm,
		borderRadius: radii.small,
		borderCurve: "continuous",
		backgroundColor: colors.controlFill,
		alignItems: "center",
		justifyContent: "center",
	},
	resetHovered: {
		backgroundColor: colors.controlFillHover,
	},
	resetPressed: {
		backgroundColor: colors.controlFillPressed,
		transform: [{ scale: 0.96 }],
	},
	resetDisabled: {
		opacity: 0.4,
	},
	resetLabel: {
		...typography.label,
		color: colors.textPrimary,
	},
});
