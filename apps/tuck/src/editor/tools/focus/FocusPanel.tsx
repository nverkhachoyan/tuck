import type MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ComponentProps } from "react";
import { StyleSheet, View } from "react-native";
import { colors, space } from "@/ui/theme";
import { BarChip, BarGroup, BarSections } from "../../controls/BarControls";
import {
	ColorChip,
	ColorOptions,
	ColorSwatchRow,
} from "../../controls/ColorControls";
import { OptionSegments } from "../../controls/OptionSegments";
import { PropertyRow, PropertyRows } from "../../controls/PropertyRow";
import { ToolSlider, useSliderDraft } from "../../controls/SizeControls";
import { ToolButton, ToolRow } from "../../controls/ToolButton";
import { ToolOption, ToolOptions } from "../../controls/ToolTray";
import type { EditorDocument } from "../../document/document";
import type { Size } from "../../document/geometry";
import {
	MAX_SPOTLIGHT_BORDER_WIDTH,
	MAX_SPOTLIGHT_DIM_OPACITY,
	MIN_SPOTLIGHT_DIM_OPACITY,
	type SpotlightLayer,
	type SpotlightShape,
} from "../../layers/spotlight/spotlight";
import { useColorTarget, useEditorContext } from "../editorContext";
import {
	borderWidthToSlider,
	cornerRadiusToSlider,
	dimOpacityToSlider,
	type FocusMode,
	type FocusSettings,
	sliderToBorderWidth,
	sliderToCornerRadius,
	sliderToDimOpacity,
} from "./focusSettings";
import { LoupeBarGroup, LoupeTrayOptions } from "./LoupeControls";
import {
	type FocusController,
	type SpotlightStyleControls,
	useSelectedSpotlightStyle,
} from "./useFocusTool";

export const FOCUS_MODE_OPTIONS = [
	{
		mode: "spotlight",
		title: "Spotlight",
		icon: "image-filter-center-focus",
	},
	{ mode: "loupe", title: "Loupe", icon: "magnify" },
] as const satisfies readonly {
	mode: FocusMode;
	title: string;
	icon: ComponentProps<typeof MaterialCommunityIcons>["name"];
}[];

const SPOTLIGHT_SHAPE_OPTIONS = [
	{ shape: "rect", title: "Rectangle", icon: "rectangle-outline" },
	{ shape: "ellipse", title: "Ellipse", icon: "circle-outline" },
] as const satisfies readonly {
	shape: SpotlightShape;
	title: string;
	icon: ComponentProps<typeof MaterialCommunityIcons>["name"];
}[];

function DimOpacitySlider({
	controls,
	showLabel = false,
}: {
	controls: Pick<
		SpotlightStyleControls,
		"settings" | "change" | "preview" | "endPreview"
	>;
	showLabel?: boolean;
}) {
	const { settings, change, preview, endPreview } = controls;
	const at = dimOpacityToSlider(settings.dimOpacity);
	const draft = useSliderDraft(
		at,
		(along) => preview({ ...settings, dimOpacity: sliderToDimOpacity(along) }),
		endPreview,
		(along) => change({ ...settings, dimOpacity: sliderToDimOpacity(along) }),
	);
	const shownAlong = draft.draft ?? at;
	const shownOpacity = sliderToDimOpacity(shownAlong);
	const percent = Math.round(shownOpacity * 100);
	return (
		<ToolSlider
			label="Dim"
			showLabel={showLabel}
			value={shownAlong}
			min={Math.round(MIN_SPOTLIGHT_DIM_OPACITY * 100)}
			now={percent}
			valueText={`${percent}%`}
			thumbColor={colors.textPrimary}
			onMove={draft.move}
			onEnd={draft.end}
			onStep={(step) =>
				change({
					...settings,
					dimOpacity: Math.min(
						MAX_SPOTLIGHT_DIM_OPACITY,
						Math.max(
							MIN_SPOTLIGHT_DIM_OPACITY,
							Math.round((settings.dimOpacity + step * 0.05) * 100) / 100,
						),
					),
				})
			}
		/>
	);
}

function CornerRadiusSlider({
	controls,
	showLabel = false,
}: {
	controls: Pick<
		SpotlightStyleControls,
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

function BorderWidthSlider({
	controls,
	showLabel = false,
}: {
	controls: Pick<
		SpotlightStyleControls,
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
						Math.min(MAX_SPOTLIGHT_BORDER_WIDTH, settings.borderWidth + step),
					),
				})
			}
		/>
	);
}

function useSpotlightColors(
	settings: FocusSettings,
	change: (next: FocusSettings) => void,
) {
	const dim = useColorTarget((dimColor) => change({ ...settings, dimColor }));
	const border = useColorTarget((borderColor) =>
		change({ ...settings, borderColor }),
	);
	return { dim, border };
}

/** Closed-tool phone styling dock when tapping an existing SpotlightLayer. */
export function SpotlightStyleDock({
	layer,
	documentSize,
	onRestylePreview,
}: {
	layer: SpotlightLayer;
	documentSize: Size;
	onRestylePreview?: (document: EditorDocument | null) => void;
}) {
	const controls = useSelectedSpotlightStyle(
		layer,
		documentSize,
		onRestylePreview,
	);
	const { settings, change } = controls;
	const colorTargets = useSpotlightColors(settings, change);
	const selectedShape = SPOTLIGHT_SHAPE_OPTIONS.findIndex(
		(option) => option.shape === settings.shape,
	);
	return (
		<View style={styles.dockColumn}>
			<View style={styles.dockRow1}>
				<OptionSegments
					label="Spotlight shape"
					options={SPOTLIGHT_SHAPE_OPTIONS}
					selected={selectedShape}
					onSelect={(index) => {
						const next = SPOTLIGHT_SHAPE_OPTIONS[index]?.shape;
						if (next && next !== settings.shape) {
							change({ ...settings, shape: next });
						}
					}}
				/>
				<ColorChip
					label="Dim color"
					value={settings.dimColor}
					customColor={colorTargets.dim.customColor}
					onPick={(dimColor) => dimColor && change({ ...settings, dimColor })}
					onPickCustom={colorTargets.dim.onPickCustom}
					onEyedropper={colorTargets.dim.onEyedropper}
				/>
				<ColorChip
					label="Highlight border"
					value={settings.borderColor}
					noneLabel="No border"
					customColor={colorTargets.border.customColor}
					onPick={(borderColor) => change({ ...settings, borderColor })}
					onPickCustom={colorTargets.border.onPickCustom}
					onEyedropper={colorTargets.border.onEyedropper}
				/>
			</View>
			<View style={styles.dockRow2}>
				<DimOpacitySlider controls={controls} showLabel />
			</View>
		</View>
	);
}

/** Wide right-inspector section when a SpotlightLayer is selected. */
export function SpotlightProperties({
	layer,
	documentSize,
	onRestylePreview,
}: {
	layer: SpotlightLayer;
	documentSize: Size;
	onRestylePreview?: (document: EditorDocument | null) => void;
}) {
	const controls = useSelectedSpotlightStyle(
		layer,
		documentSize,
		onRestylePreview,
	);
	const { settings, change } = controls;
	const colorTargets = useSpotlightColors(settings, change);
	return (
		<PropertyRows>
			<PropertyRow label="Shape" stacked>
				<OptionSegments
					label="Spotlight shape"
					variant="track"
					stretch
					options={SPOTLIGHT_SHAPE_OPTIONS}
					selected={SPOTLIGHT_SHAPE_OPTIONS.findIndex(
						(option) => option.shape === settings.shape,
					)}
					onSelect={(index) => {
						const next = SPOTLIGHT_SHAPE_OPTIONS[index]?.shape;
						if (next && next !== settings.shape) {
							change({ ...settings, shape: next });
						}
					}}
				/>
			</PropertyRow>
			{settings.shape === "rect" && (
				<PropertyRow label="Corners" stacked>
					<CornerRadiusSlider controls={controls} />
				</PropertyRow>
			)}
			<PropertyRow label="Dim" stacked>
				<DimOpacitySlider controls={controls} />
			</PropertyRow>
			<PropertyRow label="Dim color">
				<ColorChip
					label="Dim color"
					value={settings.dimColor}
					customColor={colorTargets.dim.customColor}
					onPick={(dimColor) => dimColor && change({ ...settings, dimColor })}
					onPickCustom={colorTargets.dim.onPickCustom}
					onEyedropper={colorTargets.dim.onEyedropper}
				/>
			</PropertyRow>
			<PropertyRow label="Border">
				<ColorChip
					label="Highlight border"
					value={settings.borderColor}
					noneLabel="No border"
					customColor={colorTargets.border.customColor}
					onPick={(borderColor) => change({ ...settings, borderColor })}
					onPickCustom={colorTargets.border.onPickCustom}
					onEyedropper={colorTargets.border.onEyedropper}
				/>
			</PropertyRow>
			{settings.borderColor !== null && (
				<PropertyRow label="Border width" stacked>
					<BorderWidthSlider controls={controls} />
				</PropertyRow>
			)}
		</PropertyRows>
	);
}

/** Phone active-tool dock row for the Focus tool. */
export function FocusPanel({ controller }: { controller: FocusController }) {
	const { mode, setMode } = controller;
	const { trayOpen, toggleTray } = useEditorContext();
	const pickMode = (nextMode: FocusMode) => {
		if (nextMode === mode) toggleTray();
		else setMode(nextMode);
	};
	return (
		<ToolRow>
			{FOCUS_MODE_OPTIONS.map((option) => (
				<ToolButton
					key={option.mode}
					label={option.title}
					icon={option.icon}
					selected={mode === option.mode}
					onPress={() => pickMode(option.mode)}
				/>
			))}
			<ToolButton
				label="Style"
				icon="palette-outline"
				open={trayOpen}
				onPress={toggleTray}
			/>
		</ToolRow>
	);
}

function SpotlightBarGroup({ controls }: { controls: SpotlightStyleControls }) {
	const { settings, change } = controls;
	const colorTargets = useSpotlightColors(settings, change);
	const selectedShape = SPOTLIGHT_SHAPE_OPTIONS.findIndex(
		(option) => option.shape === settings.shape,
	);
	const dimPercent = Math.round(settings.dimOpacity * 100);
	return (
		<BarGroup>
			<OptionSegments
				label="Spotlight shape"
				options={SPOTLIGHT_SHAPE_OPTIONS}
				selected={selectedShape}
				onSelect={(index) => {
					const next = SPOTLIGHT_SHAPE_OPTIONS[index]?.shape;
					if (next && next !== settings.shape) {
						change({ ...settings, shape: next });
					}
				}}
			/>
			<BarChip
				label="Dim opacity and color"
				icon="circle-half-full"
				text={`Dim ${dimPercent}%`}
			>
				<View style={styles.popoverBody}>
					<DimOpacitySlider controls={controls} showLabel />
					<ColorSwatchRow
						value={settings.dimColor}
						customColor={colorTargets.dim.customColor}
						onPick={(dimColor) => dimColor && change({ ...settings, dimColor })}
						onPickCustom={colorTargets.dim.onPickCustom}
						onEyedropper={colorTargets.dim.onEyedropper}
					/>
				</View>
			</BarChip>
			{settings.shape === "rect" && (
				<BarChip
					label="Corner radius"
					icon="rounded-corner"
					text={`${settings.cornerRadius}px`}
				>
					<View style={styles.popoverBody}>
						<CornerRadiusSlider controls={controls} showLabel />
					</View>
				</BarChip>
			)}
			<BarChip
				label="Highlight border"
				icon="border-all-variant"
				text={
					settings.borderColor !== null
						? `Border ${settings.borderWidth}px`
						: "Border"
				}
			>
				<View style={styles.popoverBody}>
					<ColorOptions
						value={settings.borderColor}
						noneLabel="No border"
						customColor={colorTargets.border.customColor}
						onPick={(borderColor) => change({ ...settings, borderColor })}
						onPickCustom={colorTargets.border.onPickCustom}
						onEyedropper={colorTargets.border.onEyedropper}
					/>
					{settings.borderColor !== null && (
						<BorderWidthSlider controls={controls} showLabel />
					)}
				</View>
			</BarChip>
		</BarGroup>
	);
}

/** Wide options bar for the Focus tool. */
export function FocusBar({ controller }: { controller: FocusController }) {
	const { mode, setMode, spotlight, loupe } = controller;
	const selectedMode = FOCUS_MODE_OPTIONS.findIndex(
		(option) => option.mode === mode,
	);
	return (
		<BarSections>
			<BarGroup>
				<OptionSegments
					label="Focus mode"
					options={FOCUS_MODE_OPTIONS}
					selected={selectedMode}
					onSelect={(index) => {
						const next = FOCUS_MODE_OPTIONS[index]?.mode;
						if (next && next !== mode) setMode(next);
					}}
				/>
			</BarGroup>
			{mode === "loupe" ? (
				<LoupeBarGroup controls={loupe} />
			) : (
				<SpotlightBarGroup controls={spotlight} />
			)}
		</BarSections>
	);
}

function SpotlightTrayOptions({
	controls,
}: {
	controls: SpotlightStyleControls;
}) {
	const { settings, change } = controls;
	const colorTargets = useSpotlightColors(settings, change);
	return (
		<>
			<ToolOption label="Shape">
				<OptionSegments
					label="Spotlight shape"
					variant="track"
					stretch
					options={SPOTLIGHT_SHAPE_OPTIONS}
					selected={SPOTLIGHT_SHAPE_OPTIONS.findIndex(
						(option) => option.shape === settings.shape,
					)}
					onSelect={(index) => {
						const next = SPOTLIGHT_SHAPE_OPTIONS[index]?.shape;
						if (next && next !== settings.shape) {
							change({ ...settings, shape: next });
						}
					}}
				/>
			</ToolOption>
			<ToolOption label="Dim">
				<DimOpacitySlider controls={controls} />
			</ToolOption>
			<ToolOption label="Dim color">
				<ColorSwatchRow
					value={settings.dimColor}
					customColor={colorTargets.dim.customColor}
					onPick={(dimColor) => dimColor && change({ ...settings, dimColor })}
					onPickCustom={colorTargets.dim.onPickCustom}
					onEyedropper={colorTargets.dim.onEyedropper}
				/>
			</ToolOption>
			{settings.shape === "rect" && (
				<ToolOption label="Corners">
					<CornerRadiusSlider controls={controls} />
				</ToolOption>
			)}
			<ToolOption label="Border">
				<ColorOptions
					value={settings.borderColor}
					noneLabel="No border"
					customColor={colorTargets.border.customColor}
					onPick={(borderColor) => change({ ...settings, borderColor })}
					onPickCustom={colorTargets.border.onPickCustom}
					onEyedropper={colorTargets.border.onEyedropper}
				/>
			</ToolOption>
			{settings.borderColor !== null && (
				<ToolOption label="Border width">
					<BorderWidthSlider controls={controls} />
				</ToolOption>
			)}
		</>
	);
}

/** Phone options tray card above the Focus dock. */
export function FocusTray({ controller }: { controller: FocusController }) {
	const { mode, spotlight, loupe } = controller;
	const { bottomInset, rightInset, closeTray } = useEditorContext();
	return (
		<ToolOptions
			closeLabel={
				mode === "loupe" ? "Close loupe style" : "Close spotlight style"
			}
			bottomInset={bottomInset}
			rightInset={rightInset}
			onClose={closeTray}
			dismissOnOutsidePress={false}
		>
			{mode === "loupe" ? (
				<LoupeTrayOptions controls={loupe} />
			) : (
				<SpotlightTrayOptions controls={spotlight} />
			)}
		</ToolOptions>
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
});
