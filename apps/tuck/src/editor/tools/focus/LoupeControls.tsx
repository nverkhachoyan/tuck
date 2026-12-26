import type MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ComponentProps } from "react";
import { StyleSheet, View } from "react-native";
import { IconButton } from "@/ui/controls/IconButton";
import { space } from "@/ui/theme";
import { BarButton, BarChip, BarGroup } from "../../controls/BarControls";
import {
	ColorChip,
	ColorOptions,
	ColorSwatchRow,
} from "../../controls/ColorControls";
import { OptionSegments } from "../../controls/OptionSegments";
import { PanelButton } from "../../controls/PanelButton";
import { PropertyRow, PropertyRows } from "../../controls/PropertyRow";
import {
	ShadowPopover,
	ShadowSegments,
	shadowChipLabel,
	withShadowColor,
} from "../../controls/ShadowControls";
import { PixelSlider, RangeSlider } from "../../controls/SizeControls";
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
import { useColorTarget } from "../editorContext";
import { type LoupeStyleControls, useSelectedLoupeStyle } from "./useFocusTool";

const LOUPE_SHAPE_OPTIONS = [
	{ shape: "circle", title: "Circle", icon: "circle-outline" },
	{ shape: "rect", title: "Rectangle", icon: "rectangle-outline" },
] as const satisfies readonly {
	shape: LoupeShape;
	title: string;
	icon: ComponentProps<typeof MaterialCommunityIcons>["name"];
}[];

const CONNECTOR_OPTIONS = [{ title: "On" }, { title: "Off" }] as const;

function formatZoom(zoom: number): string {
	return `${zoom.toFixed(1)}×`;
}

function LoupeZoomSlider({
	controls: { settings, change, preview, endPreview },
	showLabel = false,
}: {
	controls: Pick<
		LoupeStyleControls,
		"settings" | "change" | "preview" | "endPreview"
	>;
	showLabel?: boolean;
}) {
	return (
		<RangeSlider
			label="Zoom"
			showLabel={showLabel}
			value={settings.zoom}
			min={MIN_LOUPE_ZOOM}
			max={MAX_LOUPE_ZOOM}
			step={0.1}
			accessibilityMin={Math.round(MIN_LOUPE_ZOOM * 10)}
			accessibilityNow={(v) => Math.round(v * 10)}
			formatValue={(v) => formatZoom(v)}
			onPreview={(zoom) => preview((current) => ({ ...current, zoom }))}
			onEndPreview={endPreview}
			onCommit={(zoom) => change((current) => ({ ...current, zoom }))}
		/>
	);
}

function LoupeCornerRadiusSlider({
	controls: { settings, change, preview, endPreview, maxCornerRadius },
	showLabel = false,
}: {
	controls: Pick<
		LoupeStyleControls,
		"settings" | "change" | "preview" | "endPreview" | "maxCornerRadius"
	>;
	showLabel?: boolean;
}) {
	return (
		<PixelSlider
			label="Corners"
			showLabel={showLabel}
			value={settings.cornerRadius}
			min={0}
			max={maxCornerRadius}
			step={4}
			accessibilityNow={(px) => px}
			onPreview={(cornerRadius) =>
				preview((current) => ({ ...current, cornerRadius }))
			}
			onEndPreview={endPreview}
			onCommit={(cornerRadius) =>
				change((current) => ({ ...current, cornerRadius }))
			}
		/>
	);
}

function LoupeBorderWidthSlider({
	controls: { settings, change, preview, endPreview },
	showLabel = false,
}: {
	controls: Pick<
		LoupeStyleControls,
		"settings" | "change" | "preview" | "endPreview"
	>;
	showLabel?: boolean;
}) {
	return (
		<PixelSlider
			label="Width"
			showLabel={showLabel}
			value={settings.borderWidth}
			min={1}
			max={MAX_LOUPE_BORDER_WIDTH}
			step={1}
			accessibilityMin={1}
			accessibilityNow={(px) => px}
			onPreview={(borderWidth) =>
				preview((current) => ({ ...current, borderWidth }))
			}
			onEndPreview={endPreview}
			onCommit={(borderWidth) =>
				change((current) => ({ ...current, borderWidth }))
			}
		/>
	);
}

function useLoupeColors(change: LoupeStyleControls["change"]) {
	const border = useColorTarget((borderColor) =>
		change((current) => ({ ...current, borderColor })),
	);
	const shadow = useColorTarget((color) =>
		change((current) => withShadowColor(current, color)),
	);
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
	const colorTargets = useLoupeColors(change);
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
						if (next) change((current) => ({ ...current, shape: next }));
					}}
				/>
				<ColorChip
					label="Border color"
					value={settings.borderColor}
					customColor={colorTargets.border.customColor}
					onPick={(borderColor) =>
						borderColor && change((current) => ({ ...current, borderColor }))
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
	const colorTargets = useLoupeColors(change);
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
						if (next) change((current) => ({ ...current, shape: next }));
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
						borderColor && change((current) => ({ ...current, borderColor }))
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
								change((current) => ({ ...current, connector: next }));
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
				<ShadowSegments
					value={settings.shadow}
					onChange={(shadow) => change((current) => ({ ...current, shadow }))}
				/>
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
							change((current) => withShadowColor(current, color))
						}
						onPickCustom={colorTargets.shadow.onPickCustom}
						onPreview={(color) =>
							settings.shadow &&
							preview((current) => withShadowColor(current, color))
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
	const colorTargets = useLoupeColors(change);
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
					if (next) change((current) => ({ ...current, shape: next }));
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
							borderColor && change((current) => ({ ...current, borderColor }))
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
					<ShadowPopover
						value={settings.shadow}
						customColor={colorTargets.shadow.customColor}
						onChange={(shadow) => change((current) => ({ ...current, shadow }))}
						onPickCustom={colorTargets.shadow.onPickCustom}
						onPreview={(shadow) =>
							preview((current) => ({ ...current, shadow }))
						}
						onEndPreview={endPreview}
						onEyedropper={colorTargets.shadow.onEyedropper}
						onClose={close}
					/>
				)}
			</BarChip>
			{sourceDetached && (
				<BarButton
					label={settings.connector ? "Hide connector" : "Show connector"}
					icon="vector-line"
					checked={settings.connector}
					onPress={() =>
						change((current) => ({ ...current, connector: !current.connector }))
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
	const colorTargets = useLoupeColors(change);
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
						if (next) change((current) => ({ ...current, shape: next }));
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
						borderColor && change((current) => ({ ...current, borderColor }))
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
									change((current) => ({ ...current, connector: next }));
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
				<ShadowSegments
					value={settings.shadow}
					onChange={(shadow) => change((current) => ({ ...current, shadow }))}
				/>
			</ToolOption>
			{settings.shadow && (
				<ToolOption label="Shadow color">
					<ColorOptions
						value={settings.shadow.color}
						customColor={colorTargets.shadow.customColor}
						onPick={(color) =>
							color &&
							settings.shadow &&
							change((current) => withShadowColor(current, color))
						}
						onPickCustom={colorTargets.shadow.onPickCustom}
						onPreview={(color) =>
							settings.shadow &&
							preview((current) => withShadowColor(current, color))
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
