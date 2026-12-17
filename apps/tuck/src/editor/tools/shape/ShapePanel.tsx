import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { StyleSheet, View } from "react-native";
import { RingChoice } from "@/ui/controls/RingChoice";
import { colors, space } from "@/ui/theme";
import { BarGroup, BarSections } from "../../controls/BarControls";
import {
	ColorChip,
	ColorOptions,
	ColorSwatchRow,
} from "../../controls/ColorControls";
import { OptionSegments } from "../../controls/OptionSegments";
import { PropertyRow, PropertyRows } from "../../controls/PropertyRow";
import { SizeChip, SizeChoices } from "../../controls/SizeControls";
import { SHAPE_ICONS } from "../../controls/shapeIcons";
import { ToolButton, ToolRow } from "../../controls/ToolButton";
import { ToolChoices, ToolOption, ToolOptions } from "../../controls/ToolTray";
import type { Size } from "../../document/geometry";
import {
	SHAPE_NAMES,
	type ShapeKind,
	type ShapeLayer,
	shapeKinds,
} from "../../layers/shape/shape";
import { useColorTarget, useEditorContext } from "../editorContext";
import { type ShapeController, useSelectedShapeStyle } from "./useShapeTool";

export function ShapeBar({
	controller: { settings, change },
}: {
	controller: ShapeController;
}) {
	const { customColor, onPickCustom, onEyedropper } = useColorTarget((color) =>
		change({ ...settings, color }),
	);

	return (
		<BarSections>
			<BarGroup>
				<OptionSegments
					label="Shape"
					iconsOnly
					options={shapeKinds.map((kind) => ({
						title: SHAPE_NAMES[kind],
						icon: SHAPE_ICONS[kind],
					}))}
					selected={shapeKinds.indexOf(settings.shape)}
					onSelect={(index) => {
						const next = shapeKinds[index];
						if (next && next !== settings.shape) {
							change({ ...settings, shape: next });
						}
					}}
				/>
				<ColorChip
					label="Color"
					value={settings.color}
					customColor={customColor}
					onPick={(c) => c && change({ ...settings, color: c })}
					onPickCustom={onPickCustom}
					onEyedropper={onEyedropper}
				/>
				<SizeChip
					index={settings.sizeIndex}
					color={settings.color}
					onPick={(sizeIndex) => change({ ...settings, sizeIndex })}
				/>
			</BarGroup>
		</BarSections>
	);
}

export function ShapeProperties({
	layer,
	documentSize,
}: {
	layer: ShapeLayer;
	documentSize: Size;
}) {
	const { settings, restyle } = useSelectedShapeStyle(layer, documentSize);
	const { customColor, onPickCustom, onEyedropper } = useColorTarget((color) =>
		restyle({ ...settings, color }),
	);
	return (
		<PropertyRows>
			<PropertyRow label="Shape">
				<OptionSegments
					label="Shape"
					iconsOnly
					variant="track"
					options={shapeKinds.map((kind) => ({
						title: SHAPE_NAMES[kind],
						icon: SHAPE_ICONS[kind],
					}))}
					selected={shapeKinds.indexOf(settings.shape)}
					onSelect={(index) => {
						const shape = shapeKinds[index];
						if (shape) restyle({ ...settings, shape });
					}}
				/>
			</PropertyRow>
			<PropertyRow label="Color">
				<ColorChip
					label="Color"
					value={settings.color}
					customColor={customColor}
					onPick={(color) => color && restyle({ ...settings, color })}
					onPickCustom={onPickCustom}
					onEyedropper={onEyedropper}
				/>
			</PropertyRow>
			<PropertyRow label="Stroke width" stacked>
				<SizeChoices
					index={settings.sizeIndex}
					color={settings.color}
					onPick={(sizeIndex) => restyle({ ...settings, sizeIndex })}
				/>
			</PropertyRow>
		</PropertyRows>
	);
}

export function ShapeStyleDock({
	layer,
	documentSize,
}: {
	layer: ShapeLayer;
	documentSize: Size;
}) {
	const { settings, restyle: change } = useSelectedShapeStyle(
		layer,
		documentSize,
	);
	const { customColor, onPickCustom, onEyedropper } = useColorTarget((color) =>
		change({ ...settings, color }),
	);
	return (
		<View style={styles.dockColumn}>
			<View style={styles.dockRow}>
				<ToolChoices nowrap>
					{shapeKinds.map((shape) => (
						<RingChoice
							key={shape}
							variant="highlight"
							label={SHAPE_NAMES[shape]}
							selected={settings.shape === shape}
							onPress={() => change({ ...settings, shape })}
						>
							{(ink) => (
								<MaterialCommunityIcons
									name={SHAPE_ICONS[shape]}
									size={22}
									color={ink}
								/>
							)}
						</RingChoice>
					))}
				</ToolChoices>
				<View style={styles.dockRule} />
				<SizeChip
					index={settings.sizeIndex}
					color={settings.color}
					onPick={(sizeIndex) => change({ ...settings, sizeIndex })}
				/>
			</View>
			<View style={styles.dockRow}>
				<ColorSwatchRow
					value={settings.color}
					customColor={customColor}
					onPick={(color) => change({ ...settings, color })}
					onPickCustom={onPickCustom}
					onEyedropper={onEyedropper}
				/>
			</View>
		</View>
	);
}

export function ShapePanel({
	controller: { settings, change },
}: {
	controller: ShapeController;
}) {
	const { trayOpen, toggleTray } = useEditorContext();

	const selectShape = (shape: ShapeKind) => {
		if (settings.shape === shape) {
			toggleTray();
		} else {
			change({ ...settings, shape });
		}
	};

	return (
		<ToolRow>
			{shapeKinds.map((shape) => (
				<ToolButton
					key={shape}
					label={SHAPE_NAMES[shape]}
					icon={SHAPE_ICONS[shape]}
					selected={settings.shape === shape}
					onPress={() => selectShape(shape)}
				/>
			))}
			<ToolButton
				label="Style"
				icon="palette-outline"
				glyph={<ColorGlyph color={settings.color} />}
				open={trayOpen}
				onPress={toggleTray}
			/>
		</ToolRow>
	);
}

export function ShapeTray({
	controller: { settings, change },
}: {
	controller: ShapeController;
}) {
	const { bottomInset, rightInset, closeTray } = useEditorContext();
	const { customColor, onPickCustom, onEyedropper } = useColorTarget((color) =>
		change({ ...settings, color }),
	);

	return (
		<ToolOptions
			closeLabel="Close shape options"
			bottomInset={bottomInset}
			rightInset={rightInset}
			onClose={closeTray}
			dismissOnOutsidePress={false}
		>
			<ToolOption label="Shape">
				<ToolChoices>
					{shapeKinds.map((shape) => (
						<RingChoice
							key={shape}
							variant="highlight"
							label={SHAPE_NAMES[shape]}
							selected={settings.shape === shape}
							onPress={() => change({ ...settings, shape })}
						>
							{(ink) => (
								<MaterialCommunityIcons
									name={SHAPE_ICONS[shape]}
									size={22}
									color={ink}
								/>
							)}
						</RingChoice>
					))}
				</ToolChoices>
			</ToolOption>
			<ToolOption label="Color">
				<ColorOptions
					value={settings.color}
					customColor={customColor}
					onPick={(c) => c && change({ ...settings, color: c })}
					onPickCustom={onPickCustom}
					onEyedropper={onEyedropper}
				/>
			</ToolOption>
			<ToolOption label="Size">
				<SizeChoices
					index={settings.sizeIndex}
					color={settings.color}
					onPick={(sizeIndex) => change({ ...settings, sizeIndex })}
				/>
			</ToolOption>
		</ToolOptions>
	);
}

function ColorGlyph({ color }: { color: string }) {
	return <View style={[styles.colorTile, { backgroundColor: color }]} />;
}

const styles = StyleSheet.create({
	dockColumn: {
		flex: 1,
		justifyContent: "center",
		alignItems: "center",
		gap: space.xs,
	},
	dockRow: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
	},
	dockRule: {
		width: StyleSheet.hairlineWidth,
		height: 18,
		marginHorizontal: 8,
		backgroundColor: colors.border,
	},
	colorTile: {
		width: 22,
		height: 22,
		borderRadius: 6,
		borderWidth: 1,
		borderColor: colors.swatchRing,
	},
});
