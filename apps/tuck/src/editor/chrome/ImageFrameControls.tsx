import { useCallback, useEffect } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { BottomSheet } from "@/ui/overlays/BottomSheet";
import { Modal } from "@/ui/overlays/Modal";
import { Text } from "@/ui/Text";
import { colors, space, typography } from "@/ui/theme";
import { ColorChip, ColorOptions } from "../controls/ColorControls";
import { PanelButton } from "../controls/PanelButton";
import {
	PanelSection,
	PropertyRow,
	PropertyRows,
} from "../controls/PropertyRow";
import { ShadowSegments } from "../controls/ShadowControls";
import { PixelSlider } from "../controls/SizeControls";
import type { EditorDocument } from "../document/document";
import {
	canFrameImage,
	hasImageStyle,
	type ImageLayer,
	type ImageStyleEdit,
	imageBorderWidth,
	imageCornerRadius,
	maxImageBorderWidth,
	maxImageCornerRadius,
} from "../layers/image/image";
import { setImageStyle } from "../layers/image/imageEdits";
import { hasLayerShadow } from "../layers/shadow";
import { useStore } from "../store";
import { useColorTarget } from "../tools/editorContext";

function useSelectedImageFrame(
	layer: ImageLayer,
	onRestylePreview?: (document: EditorDocument | null) => void,
) {
	const { setImageStyle: commitAction } = useStore((state) => state.actions);
	const commit = useCallback(
		(patch: ImageStyleEdit) => {
			onRestylePreview?.(null);
			commitAction(layer.id, patch);
		},
		[commitAction, layer.id, onRestylePreview],
	);
	const preview = useCallback(
		(patch: ImageStyleEdit) => {
			if (!onRestylePreview) return;
			const document = useStore.getState().document;
			if (!document) return;
			onRestylePreview(setImageStyle(document, layer.id, patch));
		},
		[layer.id, onRestylePreview],
	);
	const endPreview = useCallback(
		() => onRestylePreview?.(null),
		[onRestylePreview],
	);
	useEffect(() => () => onRestylePreview?.(null), [onRestylePreview]);

	const reset = hasImageStyle(layer)
		? () => commit({ cornerRadius: 0, borderColor: null, shadow: null })
		: undefined;

	return { commit, preview, endPreview, reset };
}

function ImageCornerRadiusSlider({
	layer,
	showNumeric,
	commit,
	preview,
	endPreview,
}: {
	layer: ImageLayer;
	showNumeric: boolean;
	commit: (patch: ImageStyleEdit) => void;
	preview: (patch: ImageStyleEdit) => void;
	endPreview: () => void;
}) {
	const max = Math.max(1, Math.round(maxImageCornerRadius(layer)));
	const saved = Math.min(max, Math.round(imageCornerRadius(layer)));
	return (
		<PixelSlider
			label="Corner radius"
			value={saved}
			min={0}
			max={max}
			step={Math.max(1, Math.round(max * 0.04))}
			numeric={
				showNumeric ? { accessibilityLabel: "Corner radius in pixels" } : false
			}
			onPreview={(cornerRadius) => preview({ cornerRadius })}
			onEndPreview={endPreview}
			onCommit={(cornerRadius) => commit({ cornerRadius })}
		/>
	);
}

function ImageBorderWidthSlider({
	layer,
	showNumeric,
	commit,
	preview,
	endPreview,
}: {
	layer: ImageLayer;
	showNumeric: boolean;
	commit: (patch: ImageStyleEdit) => void;
	preview: (patch: ImageStyleEdit) => void;
	endPreview: () => void;
}) {
	const max = Math.max(1, maxImageBorderWidth(layer));
	const saved = Math.min(max, Math.max(1, Math.round(imageBorderWidth(layer))));
	return (
		<PixelSlider
			label="Border width"
			value={saved}
			min={1}
			max={max}
			step={Math.max(1, Math.round(max * 0.05))}
			numeric={
				showNumeric ? { accessibilityLabel: "Border width in pixels" } : false
			}
			thumbColor={layer.borderColor ?? colors.textPrimary}
			onPreview={(borderWidth) => preview({ borderWidth })}
			onEndPreview={endPreview}
			onCommit={(borderWidth) => commit({ borderWidth })}
		/>
	);
}

/**
 * Self-contained Frame section in the wide editor's Properties panel for any
 * selected `ImageLayer` (including locked base photos, cutouts, and stickers).
 */
export function ImageFramePropertySection({
	layer,
	onRestylePreview,
}: {
	layer: ImageLayer;
	onRestylePreview?: (document: EditorDocument | null) => void;
}) {
	const { commit, preview, endPreview, reset } = useSelectedImageFrame(
		layer,
		onRestylePreview,
	);
	const frameable = canFrameImage(layer);
	const shadow = hasLayerShadow(layer.shadow) ? layer.shadow : null;
	const borderColor = useColorTarget((color) => commit({ borderColor: color }));
	const shadowColor = useColorTarget((color) => {
		if (!shadow) return;
		commit({ shadow: { ...shadow, color } });
	});

	return (
		<PanelSection title="Frame" onReset={reset}>
			<PropertyRows>
				{frameable && (
					<>
						<PropertyRow label="Corner radius" stacked>
							<ImageCornerRadiusSlider
								layer={layer}
								showNumeric
								commit={commit}
								preview={preview}
								endPreview={endPreview}
							/>
						</PropertyRow>
						<PropertyRow label="Border">
							<ColorChip
								label="Border color"
								value={layer.borderColor ?? null}
								noneLabel="No border"
								customColor={borderColor.customColor}
								onPick={(color) => commit({ borderColor: color })}
								onPickCustom={borderColor.onPickCustom}
								onPreview={(color) => preview({ borderColor: color })}
								onEndPreview={endPreview}
								onEyedropper={borderColor.onEyedropper}
							/>
						</PropertyRow>
						{layer.borderColor && (
							<PropertyRow label="Border width" stacked>
								<ImageBorderWidthSlider
									layer={layer}
									showNumeric
									commit={commit}
									preview={preview}
									endPreview={endPreview}
								/>
							</PropertyRow>
						)}
					</>
				)}
				<PropertyRow label="Shadow" stacked>
					<ShadowSegments
						value={shadow}
						onChange={(next) => commit({ shadow: next })}
					/>
				</PropertyRow>
				{shadow && (
					<PropertyRow label="Shadow color">
						<ColorChip
							label="Shadow color"
							value={shadow.color}
							customColor={shadowColor.customColor}
							onPick={(color) =>
								color && commit({ shadow: { ...shadow, color } })
							}
							onPickCustom={shadowColor.onPickCustom}
							onPreview={(color) => preview({ shadow: { ...shadow, color } })}
							onEndPreview={endPreview}
							onEyedropper={shadowColor.onEyedropper}
						/>
					</PropertyRow>
				)}
			</PropertyRows>
		</PanelSection>
	);
}

/**
 * Frame controls rendered inside the phone selection bar's `BottomSheet` for a
 * selected `ImageLayer`, supporting live preview and single-step undo commit.
 */
export function ImageFrameSheetContent({
	layer,
	onRestylePreview,
	onClose,
}: {
	layer: ImageLayer;
	onRestylePreview?: (document: EditorDocument | null) => void;
	onClose: () => void;
}) {
	const { commit, preview, endPreview, reset } = useSelectedImageFrame(
		layer,
		onRestylePreview,
	);
	const frameable = canFrameImage(layer);
	const shadow = hasLayerShadow(layer.shadow) ? layer.shadow : null;
	const borderColor = useColorTarget((color) => commit({ borderColor: color }));
	const shadowColor = useColorTarget((color) => {
		if (!shadow) return;
		commit({ shadow: { ...shadow, color } });
	});

	return (
		<View style={styles.sheetSections}>
			{frameable && (
				<>
					<View style={styles.section}>
						<Text style={styles.sectionLabel}>Corner radius</Text>
						<ImageCornerRadiusSlider
							layer={layer}
							showNumeric={false}
							commit={commit}
							preview={preview}
							endPreview={endPreview}
						/>
					</View>
					<View style={styles.section}>
						<Text style={styles.sectionLabel}>Border</Text>
						<ColorOptions
							value={layer.borderColor ?? null}
							noneLabel="No border"
							customColor={borderColor.customColor}
							onPick={(color) => commit({ borderColor: color })}
							onPickCustom={borderColor.onPickCustom}
							onPreview={(color) => preview({ borderColor: color })}
							onEndPreview={endPreview}
							onEyedropper={() => {
								onClose();
								borderColor.onEyedropper();
							}}
						/>
					</View>
					{layer.borderColor && (
						<View style={styles.section}>
							<Text style={styles.sectionLabel}>Border width</Text>
							<ImageBorderWidthSlider
								layer={layer}
								showNumeric={false}
								commit={commit}
								preview={preview}
								endPreview={endPreview}
							/>
						</View>
					)}
				</>
			)}
			<View style={styles.section}>
				<Text style={styles.sectionLabel}>Shadow</Text>
				<ShadowSegments
					value={shadow}
					onChange={(next) => commit({ shadow: next })}
				/>
			</View>
			{shadow && (
				<View style={styles.section}>
					<Text style={styles.sectionLabel}>Shadow color</Text>
					<ColorOptions
						value={shadow.color}
						customColor={shadowColor.customColor}
						onPick={(color) =>
							color && commit({ shadow: { ...shadow, color } })
						}
						onPickCustom={shadowColor.onPickCustom}
						onPreview={(color) => preview({ shadow: { ...shadow, color } })}
						onEndPreview={endPreview}
						onEyedropper={() => {
							onClose();
							shadowColor.onEyedropper();
						}}
					/>
				</View>
			)}
			{reset && (
				<View style={styles.resetRow}>
					<PanelButton
						icon="restore"
						label="Reset frame"
						text="Reset frame"
						onPress={reset}
					/>
				</View>
			)}
		</View>
	);
}

/**
 * Modal `BottomSheet` wrapper hosting `ImageFrameSheetContent` for phone
 * `LayerActionsPanel` (works on locked base photos too without growing the dock).
 */
export function ImageFrameSheetModal({
	layer,
	open,
	onClose,
	onRestylePreview,
}: {
	layer: ImageLayer;
	open: boolean;
	onClose: () => void;
	onRestylePreview?: (document: EditorDocument | null) => void;
}) {
	return (
		<Modal
			transparent
			visible={open}
			animationType="none"
			onRequestClose={onClose}
			statusBarTranslucent
			supportedOrientations={["portrait", "landscape"]}
		>
			<View style={styles.sheetHost}>
				<Pressable
					style={[StyleSheet.absoluteFill, styles.sheetScrim]}
					focusable={false}
					accessible={false}
					onPress={onClose}
				/>
				{open && (
					<View accessibilityViewIsModal style={styles.sheetColumn}>
						<BottomSheet
							title="Frame"
							closeLabel="Close frame"
							onClose={onClose}
						>
							<ScrollView
								showsVerticalScrollIndicator={false}
								contentContainerStyle={styles.sheetBody}
							>
								<ImageFrameSheetContent
									layer={layer}
									onRestylePreview={onRestylePreview}
									onClose={onClose}
								/>
							</ScrollView>
						</BottomSheet>
					</View>
				)}
			</View>
		</Modal>
	);
}

const styles = StyleSheet.create({
	sheetHost: {
		flex: 1,
		justifyContent: "flex-end",
	},
	sheetScrim: {
		backgroundColor: colors.sheetScrim,
	},
	sheetColumn: {
		maxHeight: "75%",
	},
	sheetBody: {
		paddingTop: space.sm,
		paddingBottom: space.md,
	},
	sheetSections: {
		paddingHorizontal: space.md,
		gap: space.md,
	},
	section: {
		gap: space.xs,
	},
	sectionLabel: {
		...typography.caption,
		color: colors.textSecondary,
	},
	resetRow: {
		flexDirection: "row",
		paddingTop: space.xxs,
	},
});
