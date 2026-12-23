import { useEffect, useRef, useState } from "react";
import {
	Platform,
	Pressable,
	StyleSheet,
	View,
	type ViewInstance,
} from "react-native";
import { FadeGroup, FadeRow } from "../controls/FadeRow";
import { IconButton } from "../controls/IconButton";
import { RING_TARGET, RingChoice } from "../controls/RingChoice";
import { Slider } from "../controls/Slider";
import { chosenOnWeb, interaction } from "../interaction";
import { BottomSheet } from "../overlays/BottomSheet";
import { Modal } from "../overlays/Modal";
import { Popover } from "../overlays/Popover";
import { SheetScrollView } from "../overlays/SheetScrollView";
import { Text } from "../Text";
import {
	colors,
	compactControls,
	numerals,
	radii,
	space,
	thumbShadow,
	typography,
	webTransition,
} from "../theme";
import { CheckerFill } from "./CheckerFill";
import { ColorPicker } from "./ColorPicker";
import { gradientBackground } from "./gradient";

export type LinearGradientFill = {
	type: "linear";
	angle: number;
	colors: readonly [string, string] | readonly [string, string, string];
};

export type BackgroundFill = string | LinearGradientFill | null;

export type GradientPresetOption = {
	id: string;
	name: string;
	background: LinearGradientFill;
};

const SWATCH_SIZE = compactControls ? 22 : 26;
const CUSTOM_DOT = compactControls ? 12 : 14;
const SWATCH_BLEED = -(RING_TARGET - SWATCH_SIZE) / 2;
const ANGLE_THUMB = 16;

const QUICK_SOLIDS = [
	{ color: null, label: "Transparent background" },
	{ color: "#FFFFFF", label: "White background" },
	{ color: "#000000", label: "Black background" },
] as const;

const ANGLE_PRESETS = [0, 45, 90, 135, 180, 270] as const;
const DEFAULT_CUSTOM_SOLID = "#2F6BFF";
const DEFAULT_CUSTOM_GRADIENT: LinearGradientFill = {
	type: "linear",
	angle: 135,
	colors: ["#2F6BFF", "#38C6F4"],
};

function isGradientFill(value: BackgroundFill): value is LinearGradientFill {
	return typeof value === "object" && value !== null && value.type === "linear";
}

function normalizeAngle(angle: number): number {
	if (!Number.isFinite(angle)) return 0;
	const wrapped = ((angle % 360) + 360) % 360;
	return wrapped === 360 ? 0 : wrapped + 0;
}

function fillCss(gradient: LinearGradientFill): string {
	return `linear-gradient(${normalizeAngle(gradient.angle)}deg, ${gradient.colors.join(", ")})`;
}

function fillsEqual(left: BackgroundFill, right: BackgroundFill): boolean {
	if (left === right) return true;
	if (left === null || right === null) return false;
	if (typeof left === "string" || typeof right === "string") {
		return (
			typeof left === "string" &&
			typeof right === "string" &&
			left.toUpperCase() === right.toUpperCase()
		);
	}
	return (
		normalizeAngle(left.angle) === normalizeAngle(right.angle) &&
		left.colors.length === right.colors.length &&
		left.colors.every(
			(stop, index) => stop.toUpperCase() === right.colors[index].toUpperCase(),
		)
	);
}

function isCustomFill(
	value: BackgroundFill,
	presets: readonly GradientPresetOption[],
): boolean {
	if (value === null) return false;
	if (typeof value === "string") {
		const upper = value.toUpperCase();
		return upper !== "#FFFFFF" && upper !== "#000000";
	}
	return !presets.some((preset) => fillsEqual(preset.background, value));
}

function stopLabel(index: number, count: number): string {
	if (index === 0) return "Start";
	if (index === count - 1) return "End";
	return "Mid";
}

function withStopColor(
	gradient: LinearGradientFill,
	index: number,
	color: string,
): LinearGradientFill {
	const next = gradient.colors.map((stop, i) =>
		i === index ? color.toUpperCase() : stop,
	);
	return {
		type: "linear",
		angle: normalizeAngle(gradient.angle),
		colors: (next.length === 3
			? [next[0], next[1], next[2]]
			: [next[0], next[1]]) as LinearGradientFill["colors"],
	};
}

function reversedGradient(gradient: LinearGradientFill): LinearGradientFill {
	const reversed = [...gradient.colors].reverse();
	return {
		type: "linear",
		angle: normalizeAngle(gradient.angle),
		colors: (reversed.length === 3
			? [reversed[0], reversed[1], reversed[2]]
			: [reversed[0], reversed[1]]) as LinearGradientFill["colors"],
	};
}

export function BackgroundPicker({
	value,
	presets,
	layout = "popover",
	wrap = false,
	fadeColor = colors.background,
	documentColors,
	recentColors,
	onPick,
	onPickCustomColor,
	onPreview,
	onEndPreview,
	onStartEyedropper,
}: {
	value: BackgroundFill;
	presets: readonly GradientPresetOption[];
	layout?: "popover" | "sheet";
	wrap?: boolean;
	fadeColor?: string;
	documentColors?: readonly string[];
	recentColors?: readonly string[];
	onPick: (background: BackgroundFill) => void;
	onPickCustomColor?: (color: string) => void;
	onPreview?: (background: BackgroundFill) => void;
	onEndPreview?: () => void;
	onStartEyedropper?: (apply: (color: string) => void) => void;
}) {
	const customAnchor = useRef<ViewInstance>(null);
	const [open, setOpen] = useState(false);
	const [draft, setDraft] = useState<BackgroundFill | undefined>(undefined);
	const previewingRef = useRef(false);
	const endPreviewRef = useRef(onEndPreview);
	endPreviewRef.current = onEndPreview;

	const finishPreview = () => {
		if (!previewingRef.current) return;
		previewingRef.current = false;
		endPreviewRef.current?.();
	};
	useEffect(
		() => () => {
			if (!previewingRef.current) return;
			previewingRef.current = false;
			endPreviewRef.current?.();
		},
		[],
	);

	const shown = draft !== undefined ? draft : value;
	const customSelected = isCustomFill(shown, presets);

	const close = () => {
		finishPreview();
		setDraft(undefined);
		setOpen(false);
	};

	const pickPreset = (next: BackgroundFill) => {
		finishPreview();
		setDraft(undefined);
		setOpen(false);
		onPick(next);
	};

	const handlePreview = (next: BackgroundFill) => {
		previewingRef.current = true;
		setDraft(next);
		onPreview?.(next);
	};

	const handleCommit = (next: BackgroundFill, pickedHex?: string) => {
		finishPreview();
		setDraft(undefined);
		onPick(next);
		if (pickedHex) onPickCustomColor?.(pickedHex);
	};

	// Flat array (no Fragment) so `FadeGroup`'s `Children.toArray` wraps each
	// swatch in its own horizontal `MeasuredItem` instead of one vertical column.
	const swatches = [
		...QUICK_SOLIDS.map(({ color, label }) => (
			<RingChoice
				key={label}
				label={label}
				selected={fillsEqual(shown, color)}
				onPress={() => pickPreset(color)}
			>
				<View
					style={[styles.swatch, color !== null && { backgroundColor: color }]}
				>
					{color === null && (
						<CheckerFill
							width={SWATCH_SIZE}
							height={SWATCH_SIZE}
							cell={SWATCH_SIZE / 2}
						/>
					)}
				</View>
			</RingChoice>
		)),
		...presets.map((preset) => (
			<RingChoice
				key={preset.id}
				label={`${preset.name} gradient background`}
				selected={fillsEqual(shown, preset.background)}
				onPress={() => pickPreset(preset.background)}
			>
				<View
					style={[
						styles.swatch,
						gradientBackground(fillCss(preset.background)),
					]}
				/>
			</RingChoice>
		)),
		<View key="custom" ref={customAnchor} collapsable={false}>
			<RingChoice
				label="Custom background"
				selected={customSelected}
				onPress={() => (open ? close() : setOpen(true))}
			>
				<View style={[styles.swatch, styles.rainbow]}>
					{customSelected &&
						(isGradientFill(shown) ? (
							<View
								style={[styles.customDot, gradientBackground(fillCss(shown))]}
							/>
						) : (
							typeof shown === "string" && (
								<View style={[styles.customDot, { backgroundColor: shown }]} />
							)
						))}
				</View>
			</RingChoice>
		</View>,
	];

	const chosenKey =
		QUICK_SOLIDS.find(({ color }) => fillsEqual(shown, color))?.label ??
		presets.find((preset) => fillsEqual(shown, preset.background))?.id ??
		(customSelected ? "custom" : null);

	const editor = (
		<CustomBackgroundEditor
			value={shown}
			presets={presets}
			documentColors={documentColors}
			recentColors={recentColors}
			onPreview={handlePreview}
			onCommit={handleCommit}
			onStartEyedropper={
				onStartEyedropper &&
				((apply) => {
					close();
					onStartEyedropper(apply);
				})
			}
		/>
	);

	return (
		<>
			{wrap ? (
				<View style={styles.wrapRow}>{swatches}</View>
			) : (
				<FadeRow style={styles.scrollRow} fadeColor={fadeColor}>
					<FadeGroup style={styles.inlineRow} chosenKey={chosenKey}>
						{swatches}
					</FadeGroup>
				</FadeRow>
			)}
			{layout === "popover" ? (
				<Popover
					anchor={customAnchor}
					open={open}
					onClose={close}
					label="Custom background"
				>
					{editor}
				</Popover>
			) : (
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
									title="Custom background"
									closeLabel="Close background picker"
									onClose={close}
								>
									<SheetScrollView contentContainerStyle={styles.sheetBody}>
										{editor}
									</SheetScrollView>
								</BottomSheet>
							</View>
						)}
					</View>
				</Modal>
			)}
		</>
	);
}

type CustomMode = "solid" | "gradient";

function initialGradientFrom(
	value: BackgroundFill,
	presets: readonly GradientPresetOption[],
): LinearGradientFill {
	if (isGradientFill(value)) return value;
	if (typeof value === "string") {
		const upper = value.toUpperCase();
		const fallbackEnd = presets[0]?.background.colors[1] ?? "#38C6F4";
		return {
			type: "linear",
			angle: 135,
			colors: [
				upper,
				upper === fallbackEnd.toUpperCase() ? "#171A20" : fallbackEnd,
			],
		};
	}
	return presets[0]?.background ?? DEFAULT_CUSTOM_GRADIENT;
}

function CustomBackgroundEditor({
	value,
	presets,
	documentColors,
	recentColors,
	onPreview,
	onCommit,
	onStartEyedropper,
}: {
	value: BackgroundFill;
	presets: readonly GradientPresetOption[];
	documentColors?: readonly string[];
	recentColors?: readonly string[];
	onPreview: (next: BackgroundFill) => void;
	onCommit: (next: BackgroundFill, pickedHex?: string) => void;
	onStartEyedropper?: (apply: (color: string) => void) => void;
}) {
	const [mode, setMode] = useState<CustomMode>(() =>
		isGradientFill(value) ? "gradient" : "solid",
	);
	const [solid, setSolid] = useState<string>(() =>
		typeof value === "string"
			? value.toUpperCase()
			: isGradientFill(value)
				? value.colors[0].toUpperCase()
				: DEFAULT_CUSTOM_SOLID,
	);
	const [gradient, setGradient] = useState<LinearGradientFill>(() =>
		initialGradientFrom(value, presets),
	);
	const [activeStop, setActiveStop] = useState(0);
	const latestGradient = useRef(gradient);
	latestGradient.current = gradient;

	const safeStop = Math.min(activeStop, gradient.colors.length - 1);

	const switchMode = (nextMode: CustomMode) => {
		if (nextMode === mode) return;
		setMode(nextMode);
		if (nextMode === "solid") {
			onCommit(solid);
		} else {
			onCommit(gradient);
		}
	};

	const previewSolid = (color: string) => {
		const upper = color.toUpperCase();
		setSolid(upper);
		onPreview(upper);
	};

	const commitSolid = (color: string) => {
		const upper = color.toUpperCase();
		setSolid(upper);
		onCommit(upper, upper);
	};

	const previewStop = (color: string) => {
		const next = withStopColor(latestGradient.current, safeStop, color);
		latestGradient.current = next;
		setGradient(next);
		onPreview(next);
	};

	const commitStop = (color: string) => {
		const upper = color.toUpperCase();
		const next = withStopColor(latestGradient.current, safeStop, upper);
		latestGradient.current = next;
		setGradient(next);
		onCommit(next, upper);
	};

	const previewAngle = (angle: number) => {
		const next: LinearGradientFill = {
			...latestGradient.current,
			angle: normalizeAngle(Math.round(angle)),
		};
		latestGradient.current = next;
		setGradient(next);
		onPreview(next);
	};

	const commitAngle = (angle?: number) => {
		const next: LinearGradientFill =
			angle === undefined
				? latestGradient.current
				: {
						...latestGradient.current,
						angle: normalizeAngle(Math.round(angle)),
					};
		latestGradient.current = next;
		setGradient(next);
		onCommit(next);
	};

	const swapStops = () => {
		const next = reversedGradient(latestGradient.current);
		latestGradient.current = next;
		setGradient(next);
		onCommit(next);
	};

	const extraRows = (
		activeColor: string,
		pickColor: (color: string) => void,
	) => {
		const docColors = documentColors ?? [];
		const docSet = new Set(docColors);
		const recents = (recentColors ?? []).filter((c) => !docSet.has(c));
		if (docColors.length === 0 && recents.length === 0) return null;
		return (
			<>
				{docColors.length > 0 && (
					<MiniSwatchRow
						title="In this project"
						labelPrefix="Project color"
						swatches={docColors}
						active={activeColor}
						onPick={pickColor}
					/>
				)}
				{recents.length > 0 && (
					<MiniSwatchRow
						title="Recent"
						labelPrefix="Recent color"
						swatches={recents}
						active={activeColor}
						onPick={pickColor}
					/>
				)}
			</>
		);
	};

	const angleRounded = Math.round(normalizeAngle(gradient.angle));

	return (
		<View style={styles.editor}>
			<View style={styles.segmentTrack} accessibilityRole="tablist">
				{(["solid", "gradient"] as const).map((option) => {
					const selected = mode === option;
					const label = option === "solid" ? "Solid" : "Gradient";
					return (
						<Pressable
							key={option}
							accessibilityRole="tab"
							accessibilityLabel={`${label} background`}
							accessibilityState={{ selected }}
							{...chosenOnWeb(selected)}
							onPress={() => switchMode(option)}
							style={(state) => {
								const { hovered, pressed } = interaction(state);
								return [
									styles.segmentOption,
									webTransition,
									selected && styles.segmentThumb,
									!selected && hovered && styles.segmentHovered,
									pressed && styles.segmentPressed,
								];
							}}
						>
							<Text
								style={[
									styles.segmentLabel,
									selected
										? styles.segmentLabelSelected
										: styles.segmentLabelMuted,
								]}
							>
								{label}
							</Text>
						</Pressable>
					);
				})}
			</View>

			{mode === "solid" ? (
				<View style={styles.editorBody}>
					{extraRows(solid, commitSolid)}
					<ColorPicker
						value={solid}
						onChange={previewSolid}
						onChangeEnd={commitSolid}
						onEyedropper={
							onStartEyedropper &&
							(() => onStartEyedropper((hex) => commitSolid(hex)))
						}
					/>
				</View>
			) : (
				<View style={styles.editorBody}>
					<View
						style={[styles.previewBar, gradientBackground(fillCss(gradient))]}
					/>
					<View style={styles.stopsRow}>
						<View style={[styles.segmentTrack, styles.stopsTrack]}>
							{gradient.colors.map((stopColor, index) => {
								const selected = safeStop === index;
								const name = stopLabel(index, gradient.colors.length);
								return (
									<Pressable
										key={name}
										accessibilityRole="button"
										accessibilityLabel={`${name} gradient color`}
										accessibilityState={{ selected }}
										{...chosenOnWeb(selected)}
										onPress={() => setActiveStop(index)}
										style={(state) => {
											const { hovered, pressed } = interaction(state);
											return [
												styles.stopChip,
												webTransition,
												selected && styles.segmentThumb,
												!selected && hovered && styles.segmentHovered,
												pressed && styles.segmentPressed,
											];
										}}
									>
										<View
											style={[styles.stopDot, { backgroundColor: stopColor }]}
										/>
										<Text
											style={[
												styles.segmentLabel,
												selected
													? styles.segmentLabelSelected
													: styles.segmentLabelMuted,
											]}
										>
											{name}
										</Text>
									</Pressable>
								);
							})}
						</View>
						<IconButton
							icon="swap-horizontal"
							label="Swap gradient colors"
							onPress={swapStops}
						/>
					</View>

					<View style={styles.angleSection}>
						<View style={styles.angleHeader}>
							<Text style={styles.sectionLabel}>Angle</Text>
							<Text style={styles.angleReadout}>{angleRounded}°</Text>
						</View>
						<View style={styles.segmentTrack}>
							{ANGLE_PRESETS.map((deg) => {
								const selected = angleRounded === deg;
								return (
									<Pressable
										key={deg}
										accessibilityRole="button"
										accessibilityLabel={`Gradient angle ${deg} degrees`}
										accessibilityState={{ selected }}
										{...chosenOnWeb(selected)}
										onPress={() => commitAngle(deg)}
										style={(state) => {
											const { hovered, pressed } = interaction(state);
											return [
												styles.angleChip,
												webTransition,
												selected && styles.segmentThumb,
												!selected && hovered && styles.segmentHovered,
												pressed && styles.segmentPressed,
											];
										}}
									>
										<Text
											style={[
												styles.angleChipLabel,
												selected
													? styles.segmentLabelSelected
													: styles.segmentLabelMuted,
											]}
										>
											{deg}°
										</Text>
									</Pressable>
								);
							})}
						</View>
						<View style={styles.angleSliderWrap}>
							<Slider
								value={angleRounded / 355}
								onMove={(fraction) =>
									previewAngle(Math.round((fraction * 355) / 5) * 5)
								}
								onEnd={() => commitAngle()}
								onStep={(step) => commitAngle(angleRounded + step * 15)}
								accessibilityLabel="Gradient angle"
								accessibilityValue={{
									min: 0,
									max: 355,
									now: angleRounded,
									text: `${angleRounded} degrees`,
								}}
								trackStyle={styles.angleTrack}
								thumbStyle={styles.angleThumb}
								thumbSize={ANGLE_THUMB}
							/>
						</View>
					</View>

					{extraRows(gradient.colors[safeStop], commitStop)}
					<ColorPicker
						value={gradient.colors[safeStop]}
						onChange={previewStop}
						onChangeEnd={commitStop}
						onEyedropper={
							onStartEyedropper &&
							(() => onStartEyedropper((hex) => commitStop(hex)))
						}
					/>
				</View>
			)}
		</View>
	);
}

function MiniSwatchRow({
	title,
	labelPrefix,
	swatches,
	active,
	onPick,
}: {
	title: string;
	labelPrefix: string;
	swatches: readonly string[];
	active: string;
	onPick: (color: string) => void;
}) {
	const current = active.toUpperCase();
	return (
		<View style={styles.extraSection}>
			<Text style={styles.sectionLabel}>{title}</Text>
			<FadeRow style={styles.extraRow} fadeColor={colors.surface}>
				<FadeGroup style={styles.inlineRow} chosenKey={current}>
					{swatches.map((color) => (
						<RingChoice
							key={color}
							label={`${labelPrefix} ${color}`}
							selected={current === color}
							onPress={() => onPick(color)}
						>
							<View style={[styles.swatch, { backgroundColor: color }]} />
						</RingChoice>
					))}
				</FadeGroup>
			</FadeRow>
		</View>
	);
}

const styles = StyleSheet.create({
	wrapRow: {
		flexDirection: "row",
		flexWrap: "wrap",
		marginHorizontal: SWATCH_BLEED,
	},
	scrollRow: {
		marginHorizontal: SWATCH_BLEED,
	},
	inlineRow: {
		flexDirection: "row",
		flexWrap: "nowrap",
	},
	swatch: {
		width: SWATCH_SIZE,
		height: SWATCH_SIZE,
		borderRadius: SWATCH_SIZE / 2,
		borderWidth: 1,
		borderColor: colors.swatchRing,
		alignItems: "center",
		justifyContent: "center",
		overflow: "hidden",
	},
	rainbow: gradientBackground(
		"linear-gradient(135deg, #FF3B30, #FFD60A, #34C759, #0A84FF, #BF5AF2)",
	),
	customDot: {
		width: CUSTOM_DOT,
		height: CUSTOM_DOT,
		borderRadius: CUSTOM_DOT / 2,
		borderWidth: 1.5,
		borderColor: colors.surface,
	},
	sheetHost: {
		flex: 1,
		justifyContent: "flex-end",
	},
	sheetScrim: {
		backgroundColor: colors.sheetScrim,
	},
	sheetColumn: {
		maxHeight: "82%",
	},
	sheetBody: {
		paddingHorizontal: space.md,
		paddingTop: space.sm,
		paddingBottom: space.md,
	},
	editor: {
		gap: space.sm,
	},
	editorBody: {
		gap: space.xs,
	},
	segmentTrack: {
		flexDirection: "row",
		padding: 3,
		gap: 3,
		borderRadius: radii.small + 2,
		borderCurve: "continuous",
		backgroundColor: colors.segmentTrack,
	},
	segmentOption: {
		flex: 1,
		height: compactControls ? 28 : 34,
		borderRadius: radii.small,
		borderCurve: "continuous",
		alignItems: "center",
		justifyContent: "center",
	},
	segmentThumb: {
		backgroundColor: colors.segmentThumb,
		boxShadow: thumbShadow,
	},
	segmentHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	segmentPressed: {
		transform: [{ scale: 0.97 }],
	},
	segmentLabel: {
		...typography.label,
	},
	segmentLabelSelected: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	segmentLabelMuted: {
		color: colors.textSecondary,
	},
	previewBar: {
		height: 26,
		borderRadius: radii.small,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
	},
	stopsRow: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
	},
	stopsTrack: {
		flex: 1,
	},
	stopChip: {
		flex: 1,
		height: compactControls ? 28 : 34,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 6,
		borderRadius: radii.small,
		borderCurve: "continuous",
		paddingHorizontal: 6,
	},
	stopDot: {
		width: 14,
		height: 14,
		borderRadius: 7,
		borderWidth: 1,
		borderColor: colors.swatchRing,
	},
	angleSection: {
		gap: 6,
	},
	angleHeader: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
	},
	sectionLabel: {
		...typography.caption,
		color: colors.textSecondary,
	},
	angleReadout: {
		...typography.numeral,
		color: colors.textSecondary,
	},
	angleChip: {
		flex: 1,
		height: compactControls ? 26 : 32,
		borderRadius: radii.small,
		borderCurve: "continuous",
		alignItems: "center",
		justifyContent: "center",
	},
	angleChipLabel: {
		...typography.caption,
		...numerals,
	},
	angleSliderWrap: {
		height: 24,
		justifyContent: "center",
		paddingHorizontal: ANGLE_THUMB / 2,
	},
	angleTrack: {
		height: 4,
		borderRadius: 2,
		backgroundColor: colors.segmentTrack,
	},
	angleThumb: {
		position: "absolute",
		width: ANGLE_THUMB,
		height: ANGLE_THUMB,
		borderRadius: ANGLE_THUMB / 2,
		marginLeft: -ANGLE_THUMB / 2,
		marginTop: -ANGLE_THUMB / 2,
		backgroundColor: colors.textPrimary,
		borderWidth: 2,
		borderColor: colors.surface,
		...(Platform.OS === "web"
			? ({ cursor: "grab" } as unknown as Record<string, unknown>)
			: null),
	},
	extraSection: {
		gap: 2,
	},
	extraRow: {
		marginHorizontal: SWATCH_BLEED,
	},
});
