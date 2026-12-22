import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { BackgroundPicker } from "@/ui/color/BackgroundPicker";
import { finishTypingNumber, NumberField } from "@/ui/controls/NumberField";
import { interaction } from "@/ui/interaction";
import { BottomSheet } from "@/ui/overlays/BottomSheet";
import { Modal } from "@/ui/overlays/Modal";
import { SheetScrollView } from "@/ui/overlays/SheetScrollView";
import { Text } from "@/ui/Text";
import {
	colors,
	numerals,
	radii,
	space,
	typography,
	webTransition,
} from "@/ui/theme";
import { OptionSegments } from "../../controls/OptionSegments";
import { ToolGlyph } from "../../controls/ToolGlyph";
import type { ToolIcon } from "../../controls/toolList";
import { GRADIENT_PRESETS } from "../../document/background";
import { useEditorContext } from "../editorContext";
import { type CanvasControls, PADDING_OPTIONS } from "./useCanvasControls";

/** The phone dock's two rows: how the canvas is framed, then its size and fill. */
export function CanvasDock({ controls }: { controls: CanvasControls }) {
	const { documentColors, recentColors, setCustomColor, startEyedropper } =
		useEditorContext();
	const [sizeOpen, setSizeOpen] = useState(false);
	const { width, height } = controls;
	return (
		<View style={styles.dock}>
			<View style={styles.row}>
				{controls.hasStartingPhoto ? (
					<>
						<View style={styles.padding}>
							<OptionSegments
								label="Canvas padding"
								variant="track"
								stretch
								options={PADDING_OPTIONS}
								selected={controls.paddingIndex}
								onSelect={controls.pickPadding}
							/>
						</View>
						<DockButton
							icon="image-frame"
							label="Frame photo"
							// The whole label leaves the padding's names no room.
							text="Frame"
							onPress={controls.framePhoto}
						/>
					</>
				) : (
					<DockButton
						icon="fit-to-screen-outline"
						label="Fit canvas to content"
						text="Fit to content"
						fill
						disabled={!controls.canFitToContent}
						onPress={controls.fitToContent}
					/>
				)}
			</View>
			<View style={styles.row}>
				<DockButton
					icon="resize"
					label={`Canvas size, ${width} by ${height} pixels`}
					text={`${width} × ${height}`}
					numeral
					opens
					onPress={() => setSizeOpen(true)}
				/>
				<View style={styles.rule} />
				<View style={styles.background}>
					<BackgroundPicker
						value={controls.background}
						presets={GRADIENT_PRESETS}
						layout="sheet"
						documentColors={documentColors}
						recentColors={recentColors}
						onPick={controls.pickBackground}
						onPickCustomColor={setCustomColor}
						onPreview={controls.previewBackground}
						onEndPreview={controls.endPreview}
						onStartEyedropper={startEyedropper}
					/>
				</View>
			</View>
			<CanvasSizeSheet
				open={sizeOpen}
				controls={controls}
				onClose={() => setSizeOpen(false)}
			/>
		</View>
	);
}

function CanvasSizeSheet({
	open,
	controls,
	onClose,
}: {
	open: boolean;
	controls: CanvasControls;
	onClose: () => void;
}) {
	// Closing takes the field away before it blurs, which would lose its number.
	const close = () => {
		finishTypingNumber();
		onClose();
	};
	return (
		<Modal
			transparent
			visible={open}
			animationType="none"
			onRequestClose={close}
			statusBarTranslucent
			supportedOrientations={["portrait", "landscape"]}
		>
			<View style={styles.sheetHost}>
				<Pressable
					style={[StyleSheet.absoluteFill, styles.sheetScrim]}
					focusable={false}
					accessible={false}
					onPress={close}
				/>
				{open && (
					<View accessibilityViewIsModal style={styles.sheetColumn}>
						<BottomSheet
							title="Canvas size"
							closeLabel="Close canvas size"
							onClose={close}
						>
							<SheetScrollView contentContainerStyle={styles.sheetBody}>
								<NumberField
									label="W"
									accessibilityLabel="Canvas width"
									value={controls.width}
									unit="px"
									style={styles.field}
									onCommit={(width) => controls.resize({ width })}
								/>
								<NumberField
									label="H"
									accessibilityLabel="Canvas height"
									value={controls.height}
									unit="px"
									style={styles.field}
									onCommit={(height) => controls.resize({ height })}
								/>
							</SheetScrollView>
						</BottomSheet>
					</View>
				)}
			</View>
		</Modal>
	);
}

function DockButton({
	icon,
	label,
	text = label,
	numeral = false,
	opens = false,
	fill = false,
	disabled = false,
	onPress,
}: {
	icon: ToolIcon;
	label: string;
	text?: string;
	numeral?: boolean;
	// Opens a sheet, which a chevron shows.
	opens?: boolean;
	// Takes the row's width.
	fill?: boolean;
	disabled?: boolean;
	onPress: () => void;
}) {
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityState={{ disabled }}
			disabled={disabled}
			hitSlop={{ top: 4, bottom: 4 }}
			onPress={onPress}
			style={(state) => {
				const { pressed, hovered } = interaction(state);
				return [
					styles.button,
					fill && styles.buttonFill,
					webTransition,
					disabled && styles.buttonDisabled,
					hovered && !disabled && styles.buttonHovered,
					pressed && !disabled && styles.buttonPressed,
				];
			}}
		>
			<ToolGlyph icon={icon} size={16} color={colors.textPrimary} />
			<Text numberOfLines={1} style={[styles.buttonLabel, numeral && numerals]}>
				{text}
			</Text>
			{opens && (
				<MaterialCommunityIcons
					name="chevron-up"
					size={16}
					color={colors.textSecondary}
				/>
			)}
		</Pressable>
	);
}

const styles = StyleSheet.create({
	dock: {
		flex: 1,
		justifyContent: "center",
		gap: space.xs,
		paddingHorizontal: space.md,
	},
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
	},
	padding: {
		flex: 1,
	},
	rule: {
		width: StyleSheet.hairlineWidth,
		height: 18,
		marginRight: space.xxs,
		backgroundColor: colors.border,
	},
	background: {
		flex: 1,
		minWidth: 0,
	},
	button: {
		height: 36,
		flexShrink: 0,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 6,
		paddingHorizontal: space.sm,
		borderRadius: radii.small,
		borderCurve: "continuous",
		backgroundColor: colors.controlFill,
	},
	buttonFill: {
		flex: 1,
	},
	buttonHovered: {
		backgroundColor: colors.controlFillHover,
	},
	buttonPressed: {
		backgroundColor: colors.controlFillPressed,
	},
	buttonDisabled: {
		opacity: 0.4,
	},
	buttonLabel: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	sheetHost: {
		flex: 1,
		justifyContent: "flex-end",
	},
	sheetScrim: {
		backgroundColor: colors.sheetScrim,
	},
	sheetColumn: {
		width: "100%",
		maxWidth: 560,
		maxHeight: "82%",
	},
	sheetBody: {
		flexDirection: "row",
		gap: space.sm,
		padding: space.md,
	},
	field: {
		height: 44,
	},
});
