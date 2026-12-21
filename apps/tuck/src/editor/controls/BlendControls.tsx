import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { interaction } from "@/ui/interaction";
import { Text } from "@/ui/Text";
import {
	colors,
	compactControls,
	radii,
	space,
	typography,
	webTransition,
} from "@/ui/theme";
import {
	LAYER_BLEND_LABELS,
	type LayerBlendMode,
	layerBlendModes,
} from "../layers/base";
import { BarChip } from "./BarControls";

const MENU_ROW_HEIGHT = compactControls ? 32 : 36;

function BlendMenu({
	value,
	onPick,
}: {
	value: LayerBlendMode | null;
	onPick: (blend: LayerBlendMode) => void;
}) {
	return (
		<View
			accessibilityRole="radiogroup"
			accessibilityLabel="Blend mode"
			style={styles.menu}
		>
			{layerBlendModes.map((mode) => {
				const selected = mode === value;
				return (
					<Pressable
						key={mode}
						accessibilityRole="radio"
						accessibilityLabel={LAYER_BLEND_LABELS[mode]}
						accessibilityState={{ checked: selected }}
						aria-checked={selected}
						onPress={() => onPick(mode)}
						style={(state) => {
							const { hovered, pressed } = interaction(state);
							return [
								styles.menuRow,
								webTransition,
								selected && styles.menuRowSelected,
								!selected && hovered && styles.menuRowHovered,
								pressed && styles.menuRowPressed,
							];
						}}
					>
						<Text numberOfLines={1} style={styles.menuLabel}>
							{LAYER_BLEND_LABELS[mode]}
						</Text>
						{selected ? (
							<MaterialCommunityIcons
								name="check"
								size={16}
								color={colors.textPrimary}
							/>
						) : (
							<View style={styles.checkSpacer} />
						)}
					</Pressable>
				);
			})}
		</View>
	);
}

export function BlendChip({
	value,
	disabled = false,
	flexible = false,
	onPick,
	placement,
}: {
	value: LayerBlendMode | null;
	disabled?: boolean;
	flexible?: boolean;
	onPick: (blend: LayerBlendMode) => void;
	placement?: ComponentProps<typeof BarChip>["placement"];
}) {
	const title = value ? LAYER_BLEND_LABELS[value] : "Mixed";
	return (
		<BarChip
			label={`Blend mode: ${title}`}
			text={title}
			textStyle={!value ? styles.mixedLabel : undefined}
			disabled={disabled}
			flexible={flexible}
			padding="compact"
			placement={placement}
		>
			{(close) => (
				<BlendMenu
					value={value}
					onPick={(picked) => {
						onPick(picked);
						close();
					}}
				/>
			)}
		</BarChip>
	);
}

export function BlendOptions({
	value,
	onPick,
}: {
	value: LayerBlendMode | null;
	onPick: (blend: LayerBlendMode) => void;
}) {
	return (
		<View
			accessibilityRole="radiogroup"
			accessibilityLabel="Blend mode"
			style={styles.options}
		>
			{layerBlendModes.map((mode) => {
				const selected = mode === value;
				return (
					<Pressable
						key={mode}
						accessibilityRole="radio"
						accessibilityLabel={LAYER_BLEND_LABELS[mode]}
						accessibilityState={{ checked: selected }}
						aria-checked={selected}
						hitSlop={4}
						onPress={() => onPick(mode)}
						style={(state) => {
							const { hovered, pressed } = interaction(state);
							return [
								styles.option,
								webTransition,
								selected ? styles.optionSelected : styles.optionUnselected,
								hovered && !selected && styles.optionHovered,
								pressed && styles.optionPressed,
							];
						}}
					>
						<Text numberOfLines={1} style={styles.optionLabel}>
							{LAYER_BLEND_LABELS[mode]}
						</Text>
					</Pressable>
				);
			})}
		</View>
	);
}

const styles = StyleSheet.create({
	menu: {
		minWidth: 180,
		gap: 2,
	},
	menuRow: {
		height: MENU_ROW_HEIGHT,
		paddingHorizontal: space.sm,
		borderRadius: radii.small,
		borderCurve: "continuous",
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.sm,
	},
	menuRowSelected: {
		backgroundColor: colors.selectedFill,
	},
	menuRowHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	menuRowPressed: {
		backgroundColor: colors.pressedOverlay,
	},
	menuLabel: {
		...typography.body,
		color: colors.textPrimary,
	},
	checkSpacer: {
		width: 16,
		height: 16,
	},
	mixedLabel: {
		color: colors.textSecondary,
	},
	options: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: space.xs,
	},
	option: {
		minHeight: 36,
		paddingHorizontal: space.sm,
		borderRadius: radii.small,
		borderCurve: "continuous",
		justifyContent: "center",
	},
	optionUnselected: {
		backgroundColor: colors.controlFill,
	},
	optionSelected: {
		backgroundColor: colors.selectedFill,
	},
	optionHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	optionPressed: {
		backgroundColor: colors.pressedOverlay,
	},
	optionLabel: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
});
