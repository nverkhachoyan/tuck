import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { BottomSheet } from "@/ui/overlays/BottomSheet";
import { Modal } from "@/ui/overlays/Modal";
import { Text } from "@/ui/Text";
import { colors, space, typography } from "@/ui/theme";
import { ColorChip, ColorOptions } from "../controls/ColorControls";
import { OptionSegments } from "../controls/OptionSegments";
import { PanelButton } from "../controls/PanelButton";
import {
	PanelSection,
	PropertyRow,
	PropertyRows,
} from "../controls/PropertyRow";
import { ToolSlider, useSliderDraft } from "../controls/SizeControls";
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
import {
	crispShadow,
	hasLayerShadow,
	type LayerShadow,
	matchingShadowPreset,
	shadowsEqual,
	softShadow,
} from "../layers/shadow";
import { useStore } from "../store";
import { useColorTarget } from "../tools/editorContext";

const SHADOW_OPTIONS = [
	{ title: "Off" },
	{ title: "Soft" },
	{ title: "Crisp" },
] as const;

function selectedShadowIndex(shadow: LayerShadow | null): number {
	if (!shadow) return 0;
	const preset = matchingShadowPreset(shadow);
	return preset === "soft" ? 1 : preset === "crisp" ? 2 : -1;
}

function nextShadowForIndex(
	current: LayerShadow | null,
	index: number,
): LayerShadow | null {
	if (index === 0) return null;
	if (index === 1) return softShadow(current?.color);
	if (index === 2) return crispShadow(current?.color);
	return current;
}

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
	const toRadius = (along: number) => Math.round(along * max);
	const toAlong = (radius: number) => Math.min(1, Math.max(0, radius / max));
	const { draft, move, end } = useSliderDraft(
		toAlong(saved),
		(along) => preview({ cornerRadius: toRadius(along) }),
		endPreview,
		(along) => commit({ cornerRadius: toRadius(along) }),
	);
	const [scrubPx, setScrubPx] = useState<number | null>(null);
	const px = scrubPx ?? (draft === null ? saved : toRadius(draft));
	return (
		<ToolSlider
			label="Corner radius"
			value={draft ?? toAlong(px)}
			now={Math.round(toAlong(px) * 100)}
			valueText={`${px} px`}
			numeric={
				showNumeric
					? {
							value: px,
							unit: "px",
							accessibilityLabel: "Corner radius in pixels",
							min: 0,
							max,
							onCommit: (nextPx) => {
								const clamped = Math.max(0, Math.min(max, Math.round(nextPx)));
								if (clamped !== saved) commit({ cornerRadius: clamped });
							},
							onScrub: (nextPx) => {
								const clamped = Math.max(0, Math.min(max, Math.round(nextPx)));
								setScrubPx(clamped);
								preview({ cornerRadius: clamped });
							},
							onScrubEnd: () => {
								setScrubPx(null);
								endPreview();
							},
						}
					: undefined
			}
			thumbColor={colors.textPrimary}
			onMove={move}
			onEnd={end}
			onStep={(step) => {
				const delta = Math.max(1, Math.round(max * 0.04));
				const next = Math.min(max, Math.max(0, saved + step * delta));
				if (next !== saved) commit({ cornerRadius: next });
			}}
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
	const span = Math.max(1, max - 1);
	const toWidth = (along: number) =>
		max <= 1 ? 1 : Math.max(1, Math.round(1 + along * span));
	const toAlong = (width: number) =>
		max <= 1 ? 0 : Math.min(1, Math.max(0, (width - 1) / span));
	const { draft, move, end } = useSliderDraft(
		toAlong(saved),
		(along) => preview({ borderWidth: toWidth(along) }),
		endPreview,
		(along) => commit({ borderWidth: toWidth(along) }),
	);
	const [scrubPx, setScrubPx] = useState<number | null>(null);
	const px = scrubPx ?? (draft === null ? saved : toWidth(draft));
	return (
		<ToolSlider
			label="Border width"
			value={draft ?? toAlong(px)}
			now={Math.round(toAlong(px) * 100)}
			valueText={`${px} px`}
			numeric={
				showNumeric
					? {
							value: px,
							unit: "px",
							accessibilityLabel: "Border width in pixels",
							min: 1,
							max,
							onCommit: (nextPx) => {
								const clamped = Math.max(1, Math.min(max, Math.round(nextPx)));
								if (clamped !== saved) commit({ borderWidth: clamped });
							},
							onScrub: (nextPx) => {
								const clamped = Math.max(1, Math.min(max, Math.round(nextPx)));
								setScrubPx(clamped);
								preview({ borderWidth: clamped });
							},
							onScrubEnd: () => {
								setScrubPx(null);
								endPreview();
							},
						}
					: undefined
			}
			thumbColor={layer.borderColor ?? colors.textPrimary}
			onMove={move}
			onEnd={end}
			onStep={(step) => {
				const delta = Math.max(1, Math.round(max * 0.05));
				const next = Math.min(max, Math.max(1, saved + step * delta));
				if (next !== saved) commit({ borderWidth: next });
			}}
		/>
	);
}

function ImageShadowSegments({
	shadow,
	commit,
}: {
	shadow: LayerShadow | null;
	commit: (patch: ImageStyleEdit) => void;
}) {
	return (
		<OptionSegments
			label="Shadow"
			variant="track"
			stretch
			options={SHADOW_OPTIONS}
			selected={selectedShadowIndex(shadow)}
			onSelect={(index) => {
				const next = nextShadowForIndex(shadow, index);
				if (!shadowsEqual(next, shadow)) {
					commit({ shadow: next });
				}
			}}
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
					<ImageShadowSegments shadow={shadow} commit={commit} />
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
				<ImageShadowSegments shadow={shadow} commit={commit} />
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
