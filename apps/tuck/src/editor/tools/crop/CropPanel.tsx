import { StyleSheet, View } from "react-native";
import { NumberField } from "@/ui/controls/NumberField";
import { space } from "@/ui/theme";
import { PanelButton, PanelButtons } from "../../shell/PanelButton";
import { PropertyRow, PropertyRows } from "../../shell/PropertyRow";
import {
	AspectChoice,
	rotateActions,
	StraightenDial,
	useShownSize,
} from "./CropDock";
import { ASPECT_ROWS, ASPECTS } from "./cropOptions";
import type { CropController } from "./useCropTool";

/** Crop's options in the wide editor's right panel, all at once. */
export function CropPanel({ controller }: { controller: CropController }) {
	const { anchor, aspect, pickAspect, resize } = controller;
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
					{ASPECT_ROWS.map((row) => (
						<View key={row.join()} style={styles.aspects}>
							{ASPECTS.filter(({ id }) => row.includes(id)).map(
								({ id, label }) => (
									<AspectChoice
										key={id}
										label={label}
										selected={id === aspect}
										onPress={() => pickAspect(id)}
										style={styles.aspect}
									/>
								),
							)}
						</View>
					))}
				</PropertyRow>
				{anchor.layer && (
					<PropertyRow label="Straighten" stacked>
						<StraightenDial controller={controller} />
					</PropertyRow>
				)}
			</PropertyRows>
			<PanelButtons>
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
		paddingHorizontal: 20,
	},
	aspects: {
		flexDirection: "row",
		gap: 4,
	},
	aspect: {
		flex: 1,
		height: 36,
	},
});
