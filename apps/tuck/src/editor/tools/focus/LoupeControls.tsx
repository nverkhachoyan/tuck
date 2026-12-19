import type MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ComponentProps } from "react";
import { StyleSheet, View } from "react-native";
import { IconButton } from "@/ui/controls/IconButton";
import { Text } from "@/ui/Text";
import { colors, space, typography } from "@/ui/theme";
import { BarButton, BarChip, BarGroup } from "../../controls/BarControls";
import {
	ColorChip,
	ColorOptions,
	ColorSwatchRow,
} from "../../controls/ColorControls";
import { OptionSegments } from "../../controls/OptionSegments";
import { PanelButton } from "../../controls/PanelButton";
import { PropertyRow, PropertyRows } from "../../controls/PropertyRow";
import { ToolSlider, useSliderDraft } from "../../controls/SizeControls";
import { ToolOption } from "../../controls/ToolTray";
import type { EditorDocument } from "../../document/document";
import type { Size } from "../../document/geometry";
import {
	type LoupeLayer,
	type LoupeShape,
	MAX_LOUPE_BORDER_WIDTH,
	MAX_LOUPE_ZOOM,
	MIN_LOUPE_ZOOM,
} from "../../layers/loupe/loupe";
import {
	crispShadow,
	type LayerShadow,
	matchingShadowPreset,
	shadowsEqual,
	softShadow,
} from "../../layers/shadow";
import { useColorTarget } from "../editorContext";
import {
	borderWidthToSlider,
	cornerRadiusToSlider,
	type LoupeSettings,
	sliderToBorderWidth,
	sliderToCornerRadius,
	sliderToZoom,
	zoomToSlider,
} from "./focusSettings";
import { type LoupeStyleControls, useSelectedLoupeStyle } from "./useFocusTool";

const LOUPE_SHAPE_OPTIONS = [
	{ shape: "circle", title: "Circle", icon: "circle-outline" },
	{ shape: "rect", title: "Rectangle", icon: "rectangle-outline" },
] as const satisfies readonly {
	shape: LoupeShape;
	title: string;
	icon: ComponentProps<typeof MaterialCommunityIcons>["name"];
}[];

const SHADOW_OPTIONS = [
	{ title: "Off" },
	{ title: "Soft" },
	{ title: "Crisp" },
] as const;

const CONNECTOR_OPTIONS = [{ title: "On" }, { title: "Off" }] as const;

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

function shadowChipLabel(shadow: LayerShadow | null): string {
	if (!shadow) return "Shadow";
	const preset = matchingShadowPreset(shadow);
	if (preset === "soft") return "Soft";
	if (preset === "crisp") return "Crisp";
	return "Shadow";
}

function formatZoom(zoom: number): string {
	return `${zoom.toFixed(1)}×`;
}

function LoupeZoomSlider({
	controls,
	showLabel = false,
}: {
	controls: Pick<
		LoupeStyleControls,
		"settings" | "change" | "preview" | "endPreview"
	>;
	showLabel?: boolean;
}) {
	const { settings, change, preview, endPreview } = controls;
	const at = zoomToSlider(settings.zoom);
	const draft = useSliderDraft(
		at,
		(along) => preview({ ...settings, zoom: sliderToZoom(along) }),
		endPreview,
		(along) => change({ ...settings, zoom: sliderToZoom(along) }),
	);
	const shownAlong = draft.draft ?? at;
	const shownZoom = sliderToZoom(shownAlong);
	return (
		<ToolSlider
			label="Zoom"
			showLabel={showLabel}
			value={shownAlong}
			min={Math.round(MIN_LOUPE_ZOOM * 10)}
			now={Math.round(shownZoom * 10)}
			valueText={formatZoom(shownZoom)}
			thumbColor={colors.textPrimary}
			onMove={draft.move}
			onEnd={draft.end}
			onStep={(step) =>
				change({
					...settings,
					zoom: Math.min(
						MAX_LOUPE_ZOOM,
						Math.max(
							MIN_LOUPE_ZOOM,
							Math.round((settings.zoom + step * 0.1) * 10) / 10,
						),
					),
				})
			}
		/>
	);
}

function LoupeCornerRadiusSlider({
	controls,
	showLabel = false,
}: {
	controls: Pick<
		LoupeStyleControls,
		"settings" | "change" | "preview" | "endPreview" | "maxCornerRadius"
	>;
	showLabel?: boolean;
}) {
	const { settings, change, preview, endPreview, maxCornerRadius } = controls;
	const at = cornerRadiusToSlider(settings.cornerRadius, maxCornerRadius);
	const draft = useSliderDraft(
		at,
		(along) =>
			preview({
				...settings,
				cornerRadius: sliderToCornerRadius(along, maxCornerRadius),
			}),
		endPreview,
		(along) =>
			change({
				...settings,
				cornerRadius: sliderToCornerRadius(along, maxCornerRadius),
			}),
	);
	const shownAlong = draft.draft ?? at;
	const px = sliderToCornerRadius(shownAlong, maxCornerRadius);
	return (
		<ToolSlider
			label="Corners"
			showLabel={showLabel}
			value={shownAlong}
			now={px}
			valueText={`${px} px`}
			thumbColor={colors.textPrimary}
			onMove={draft.move}
			onEnd={draft.end}
			onStep={(step) =>
				change({
					...settings,
					cornerRadius: Math.max(
						0,
						Math.min(maxCornerRadius, settings.cornerRadius + step * 4),
					),
				})
			}
		/>
	);
}

function LoupeBorderWidthSlider({
	controls,
	showLabel = false,
}: {
	controls: Pick<
		LoupeStyleControls,
		"settings" | "change" | "preview" | "endPreview"
	>;
	showLabel?: boolean;
}) {
	const { settings, change, preview, endPreview } = controls;
	const at = borderWidthToSlider(settings.borderWidth);
	const draft = useSliderDraft(
		at,
		(along) =>
			preview({ ...settings, borderWidth: sliderToBorderWidth(along) }),
		endPreview,
		(along) => change({ ...settings, borderWidth: sliderToBorderWidth(along) }),
	);
	const shownAlong = draft.draft ?? at;
	const px = sliderToBorderWidth(shownAlong);
	return (
		<ToolSlider
			label="Width"
			showLabel={showLabel}
			value={shownAlong}
			min={1}
			now={px}
			valueText={`${px} px`}
			thumbColor={colors.textPrimary}
			onMove={draft.move}
			onEnd={draft.end}
			onStep={(step) =>
				change({
					...settings,
					borderWidth: Math.max(
						1,
						Math.min(MAX_LOUPE_BORDER_WIDTH, settings.borderWidth + step),
					),
				})
			}
		/>
	);
}

function LoupeShadowSegments({
	settings,
	change,
}: {
	settings: LoupeSettings;
	change: (next: LoupeSettings) => void;
}) {
	return (
		<OptionSegments
			label="Shadow"
			variant="track"
			stretch
			options={SHADOW_OPTIONS}
			selected={selectedShadowIndex(settings.shadow)}
			onSelect={(index) => {
				const next = nextShadowForIndex(settings.shadow, index);
				if (!shadowsEqual(next, settings.shadow)) {
					change({ ...settings, shadow: next });
				}
			}}
		/>
	);
}

function useLoupeColors(
	settings: LoupeSettings,
	change: (next: LoupeSettings) => void,
) {
	const border = useColorTarget((borderColor) =>
		change({ ...settings, borderColor }),
	);
	const shadow = useColorTarget((color) => {
		if (!settings.shadow) return;
		change({ ...settings, shadow: { ...settings.shadow, color } });
	});
	return { border, shadow };
}

/** Closed-tool phone styling dock when tapping an existing LoupeLayer. */
export function LoupeStyleDock({
	layer,
	documentSize,
	onRestylePreview,
}: {
	layer: LoupeLayer;
	documentSize: Size;
	onRestylePreview?: (document: EditorDocument | null) => void;
}) {
	const controls = useSelectedLoupeStyle(layer, documentSize, onRestylePreview);
	const { settings, change, sourceDetached, resetSource } = controls;
	const colorTargets = useLoupeColors(settings, change);
	const selectedShape = LOUPE_SHAPE_OPTIONS.findIndex(
		(option) => option.shape === settings.shape,
	);
	return (
		<View style={styles.dockColumn}>
			<View style={styles.dockRow1}>
				<OptionSegments
					label="Loupe shape"
					options={LOUPE_SHAPE_OPTIONS}
					selected={selectedShape}
					onSelect={(index) => {
						const next = LOUPE_SHAPE_OPTIONS[index]?.shape;
						if (next && next !== settings.shape) {
							change({ ...settings, shape: next });
						}
					}}
				/>
				<ColorChip
					label="Border color"
					value={settings.borderColor}
					customColor={colorTargets.border.customColor}
					onPick={(borderColor) =>
						borderColor && change({ ...settings, borderColor })
					}
					onPickCustom={colorTargets.border.onPickCustom}
					onEyedropper={colorTargets.border.onEyedropper}
				/>
				{sourceDetached && (
					<IconButton
						icon="locate-outline"
						label="Reset source"
						onPress={resetSource}
					/>
				)}
			</View>
			<View style={styles.dockRow2}>
				<LoupeZoomSlider controls={controls} showLabel />
			</View>
		</View>
	);
}

/** Wide right-inspector section when a LoupeLayer is selected. */
export function LoupeProperties({
	layer,
	documentSize,
	onRestylePreview,
}: {
	layer: LoupeLayer;
	documentSize: Size;
	onRestylePreview?: (document: EditorDocument | null) => void;
}) {
	const controls = useSelectedLoupeStyle(layer, documentSize, onRestylePreview);
	const { settings, change, preview, endPreview, sourceDetached, resetSource } =
		controls;
	const colorTargets = useLoupeColors(settings, change);
	return (
		<PropertyRows>
			<PropertyRow label="Shape" stacked>
				<OptionSegments
					label="Loupe shape"
					variant="track"
					stretch
					options={LOUPE_SHAPE_OPTIONS}
					selected={LOUPE_SHAPE_OPTIONS.findIndex(
						(option) => option.shape === settings.shape,
					)}
					onSelect={(index) => {
						const next = LOUPE_SHAPE_OPTIONS[index]?.shape;
						if (next && next !== settings.shape) {
							change({ ...settings, shape: next });
						}
					}}
				/>
			</PropertyRow>
			{settings.shape === "rect" && (
				<PropertyRow label="Corners" stacked>
					<LoupeCornerRadiusSlider controls={controls} />
				</PropertyRow>
			)}
			<PropertyRow label="Zoom" stacked>
				<LoupeZoomSlider controls={controls} />
			</PropertyRow>
			<PropertyRow label="Border">
				<ColorChip
					label="Border color"
					value={settings.borderColor}
					customColor={colorTargets.border.customColor}
					onPick={(borderColor) =>
						borderColor && change({ ...settings, borderColor })
					}
					onPickCustom={colorTargets.border.onPickCustom}
					onEyedropper={colorTargets.border.onEyedropper}
				/>
			</PropertyRow>
			<PropertyRow label="Border width" stacked>
				<LoupeBorderWidthSlider controls={controls} />
			</PropertyRow>
			{sourceDetached && (
				<>
					<PropertyRow label="Connector" stacked>
						<OptionSegments
							label="Source connector"
							variant="track"
							stretch
							options={CONNECTOR_OPTIONS}
							selected={settings.connector ? 0 : 1}
							onSelect={(index) => {
								const next = index === 0;
								if (next !== settings.connector) {
									change({ ...settings, connector: next });
								}
							}}
						/>
					</PropertyRow>
					<View style={styles.actionRow}>
						<PanelButton
							icon="crosshairs-gps"
							label="Reset source"
							text="Reset source"
							onPress={resetSource}
						/>
					</View>
				</>
			)}
			<PropertyRow label="Shadow" stacked>
				<LoupeShadowSegments settings={settings} change={change} />
			</PropertyRow>
			{settings.shadow && (
				<PropertyRow label="Shadow color">
					<ColorChip
						label="Shadow color"
						value={settings.shadow.color}
						customColor={colorTargets.shadow.customColor}
						onPick={(color) =>
							color &&
							settings.shadow &&
							change({ ...settings, shadow: { ...settings.shadow, color } })
						}
						onPickCustom={colorTargets.shadow.onPickCustom}
						onPreview={(color) =>
							settings.shadow &&
							preview({ ...settings, shadow: { ...settings.shadow, color } })
						}
						onEndPreview={endPreview}
						onEyedropper={colorTargets.shadow.onEyedropper}
					/>
				</PropertyRow>
			)}
		</PropertyRows>
	);
}

/** Wide options-bar controls for the Loupe variant of Focus. */
export function LoupeBarGroup({ controls }: { controls: LoupeStyleControls }) {
	const { settings, change, preview, endPreview, sourceDetached, resetSource } =
		controls;
	const colorTargets = useLoupeColors(settings, change);
	const selectedShape = LOUPE_SHAPE_OPTIONS.findIndex(
		(option) => option.shape === settings.shape,
	);
	return (
		<BarGroup>
			<OptionSegments
				label="Loupe shape"
				options={LOUPE_SHAPE_OPTIONS}
				selected={selectedShape}
				onSelect={(index) => {
					const next = LOUPE_SHAPE_OPTIONS[index]?.shape;
					if (next && next !== settings.shape) {
						change({ ...settings, shape: next });
					}
				}}
			/>
			<BarChip
				label="Magnification zoom"
				icon="magnify-plus-outline"
				text={formatZoom(settings.zoom)}
			>
				<View style={styles.popoverBody}>
					<LoupeZoomSlider controls={controls} showLabel />
				</View>
			</BarChip>
			{settings.shape === "rect" && (
				<BarChip
					label="Corner radius"
					icon="rounded-corner"
					text={`${settings.cornerRadius}px`}
				>
					<View style={styles.popoverBody}>
						<LoupeCornerRadiusSlider controls={controls} showLabel />
					</View>
				</BarChip>
			)}
			<BarChip
				label="Loupe border"
				icon="border-all-variant"
				text={`Border ${settings.borderWidth}px`}
			>
				<View style={styles.popoverBody}>
					<ColorSwatchRow
						value={settings.borderColor}
						customColor={colorTargets.border.customColor}
						onPick={(borderColor) =>
							borderColor && change({ ...settings, borderColor })
						}
						onPickCustom={colorTargets.border.onPickCustom}
						onEyedropper={colorTargets.border.onEyedropper}
					/>
					<LoupeBorderWidthSlider controls={controls} showLabel />
				</View>
			</BarChip>
			<BarChip
				label="Loupe shadow"
				icon="layers-outline"
				text={shadowChipLabel(settings.shadow)}
			>
				{(close) => (
					<View style={styles.popoverBody}>
						<View style={styles.popoverSection}>
							<Text style={styles.popoverLabel}>Shadow</Text>
							<LoupeShadowSegments settings={settings} change={change} />
						</View>
						{settings.shadow && (
							<View style={styles.popoverSection}>
								<Text style={styles.popoverLabel}>Shadow color</Text>
								<ColorOptions
									value={settings.shadow.color}
									customColor={colorTargets.shadow.customColor}
									onPick={(color) =>
										color &&
										settings.shadow &&
										change({
											...settings,
											shadow: { ...settings.shadow, color },
										})
									}
									onPickCustom={colorTargets.shadow.onPickCustom}
									onPreview={(color) =>
										settings.shadow &&
										preview({
											...settings,
											shadow: { ...settings.shadow, color },
										})
									}
									onEndPreview={endPreview}
									onEyedropper={() => {
										close();
										colorTargets.shadow.onEyedropper();
									}}
								/>
							</View>
						)}
					</View>
				)}
			</BarChip>
			{sourceDetached && (
				<BarButton
					label={settings.connector ? "Hide connector" : "Show connector"}
					icon="vector-line"
					checked={settings.connector}
					onPress={() =>
						change({ ...settings, connector: !settings.connector })
					}
				/>
			)}
			{sourceDetached && (
				<BarButton
					label="Reset source"
					icon="crosshairs-gps"
					onPress={resetSource}
				/>
			)}
		</BarGroup>
	);
}

/** Phone options tray content for the Loupe variant of Focus. */
export function LoupeTrayOptions({
	controls,
}: {
	controls: LoupeStyleControls;
}) {
	const { settings, change, preview, endPreview, sourceDetached, resetSource } =
		controls;
	const colorTargets = useLoupeColors(settings, change);
	return (
		<>
			<ToolOption label="Shape">
				<OptionSegments
					label="Loupe shape"
					variant="track"
					stretch
					options={LOUPE_SHAPE_OPTIONS}
					selected={LOUPE_SHAPE_OPTIONS.findIndex(
						(option) => option.shape === settings.shape,
					)}
					onSelect={(index) => {
						const next = LOUPE_SHAPE_OPTIONS[index]?.shape;
						if (next && next !== settings.shape) {
							change({ ...settings, shape: next });
						}
					}}
				/>
			</ToolOption>
			<ToolOption label="Zoom">
				<LoupeZoomSlider controls={controls} />
			</ToolOption>
			{settings.shape === "rect" && (
				<ToolOption label="Corners">
					<LoupeCornerRadiusSlider controls={controls} />
				</ToolOption>
			)}
			<ToolOption label="Border">
				<ColorSwatchRow
					value={settings.borderColor}
					customColor={colorTargets.border.customColor}
					onPick={(borderColor) =>
						borderColor && change({ ...settings, borderColor })
					}
					onPickCustom={colorTargets.border.onPickCustom}
					onEyedropper={colorTargets.border.onEyedropper}
				/>
			</ToolOption>
			<ToolOption label="Border width">
				<LoupeBorderWidthSlider controls={controls} />
			</ToolOption>
			{sourceDetached && (
				<ToolOption label="Connector">
					<View style={styles.connectorRow}>
						<View style={styles.connectorToggle}>
							<OptionSegments
								label="Source connector"
								variant="track"
								stretch
								options={CONNECTOR_OPTIONS}
								selected={settings.connector ? 0 : 1}
								onSelect={(index) => {
									const next = index === 0;
									if (next !== settings.connector) {
										change({ ...settings, connector: next });
									}
								}}
							/>
						</View>
						<PanelButton
							icon="crosshairs-gps"
							label="Reset source"
							text="Reset source"
							onPress={resetSource}
						/>
					</View>
				</ToolOption>
			)}
			<ToolOption label="Shadow">
				<LoupeShadowSegments settings={settings} change={change} />
			</ToolOption>
			{settings.shadow && (
				<ToolOption label="Shadow color">
					<ColorOptions
						value={settings.shadow.color}
						customColor={colorTargets.shadow.customColor}
						onPick={(color) =>
							color &&
							settings.shadow &&
							change({ ...settings, shadow: { ...settings.shadow, color } })
						}
						onPickCustom={colorTargets.shadow.onPickCustom}
						onPreview={(color) =>
							settings.shadow &&
							preview({ ...settings, shadow: { ...settings.shadow, color } })
						}
						onEndPreview={endPreview}
						onEyedropper={colorTargets.shadow.onEyedropper}
					/>
				</ToolOption>
			)}
		</>
	);
}

const styles = StyleSheet.create({
	dockColumn: {
		flex: 1,
		minWidth: 0,
		justifyContent: "center",
		alignItems: "center",
		gap: space.xs,
		paddingHorizontal: space.sm,
	},
	dockRow1: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
	},
	dockRow2: {
		width: "100%",
		maxWidth: 340,
	},
	popoverBody: {
		gap: space.sm,
		minWidth: 240,
	},
	popoverSection: {
		gap: space.xs,
	},
	popoverLabel: {
		...typography.caption,
		color: colors.textSecondary,
	},
	actionRow: {
		flexDirection: "row",
	},
	connectorRow: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
	},
	connectorToggle: {
		flex: 1,
	},
});
