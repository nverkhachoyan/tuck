import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { type ComponentProps, useState } from "react";
import {
	Pressable,
	ScrollView,
	type StyleProp,
	StyleSheet,
	View,
	type ViewStyle,
} from "react-native";
import Animated, {
	type DerivedValue,
	FadeIn,
	useAnimatedReaction,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { BackgroundPicker } from "@/ui/color/BackgroundPicker";
import { Chip } from "@/ui/controls/Chip";
import { Highlight } from "@/ui/controls/Highlight";
import { interaction } from "@/ui/interaction";
import { Text } from "@/ui/Text";
import { colors, radii, typography, webTransition } from "@/ui/theme";
import { Dial } from "../../controls/Dial";
import type { DialScale } from "../../controls/dialDrag";
import { OptionSegments } from "../../controls/OptionSegments";
import { ToolButton, ToolRow } from "../../controls/ToolButton";
import { GRADIENT_PRESETS } from "../../document/background";
import { CANVAS_PADDING_PRESETS } from "../../document/documentEdits";
import type { Size } from "../../document/geometry";
import { useEditorContext } from "../editorContext";
import { MAX_STRAIGHTEN } from "./cropGeometry";
import { ASPECTS } from "./cropOptions";
import type { CropController, CropTab } from "./useCropTool";

// A degree a step, a long tick every 15, settling level from a degree away.
const DEGREES: DialScale = {
	step: Math.PI / 180,
	pxPerStep: 8,
	tickEvery: 1,
	majorEvery: 15,
	snap: 1,
};

export const PADDING_OPTIONS = [
	{ title: "None" },
	{ title: "S" },
	{ title: "M" },
	{ title: "L" },
] as const;

function cropTabs(hasAnchor: boolean): {
	tab: CropTab;
	label: string;
	icon: IconName;
}[] {
	return [
		{ tab: "crop", label: "Crop", icon: "crop" },
		{ tab: "rotate", label: "Rotate", icon: "format-rotate-90" },
		hasAnchor
			? { tab: "canvas", label: "Frame", icon: "image-frame" }
			: { tab: "canvas", label: "Fill", icon: "checkerboard" },
	];
}

const TAB_IN = FadeIn.duration(160);

// Room on a phone for the tallest tab's controls (Rotate's, whose dial needs a
// photo to level), whatever the tab, so the photo holds still.
const CONTROLS_WITH_DIAL = 120;
const CONTROLS_WITHOUT_DIAL = 80;

type RotateAction = {
	key: string;
	icon: IconName;
	label: string;
	// Set only for a switch.
	checked?: boolean;
	onPress: () => void;
};

export function rotateActions(controller: CropController): RotateAction[] {
	const { turnLabel } = controller;
	const actions: RotateAction[] = [
		{
			key: "rotate",
			icon: "rotate-left",
			label: "Rotate 90°",
			onPress: controller.rotate,
		},
		{
			key: "flip",
			icon: "flip-horizontal",
			label: "Flip",
			onPress: controller.flip,
		},
	];
	if (turnLabel === null) return actions;
	return [
		...actions,
		{
			key: "turn",
			icon: "format-text-rotation-angle-up",
			label: turnLabel,
			checked: controller.turnLayers,
			onPress: controller.toggleTurnLayers,
		},
	];
}

export function useShownSize(size: DerivedValue<Size>): Size | null {
	const [shown, setShown] = useState<Size | null>(null);
	useAnimatedReaction(
		() => size.value,
		(next, previous) => {
			if (next.width !== previous?.width || next.height !== previous.height) {
				scheduleOnRN(setShown, next);
			}
		},
	);
	return (
		shown && {
			width: Math.round(shown.width),
			height: Math.round(shown.height),
		}
	);
}

function CropSize({ size }: { size: DerivedValue<Size> }) {
	const shown = useShownSize(size);
	return (
		<Text
			style={styles.size}
			accessibilityLabel={
				shown
					? `Cropped size ${shown.width} by ${shown.height} pixels`
					: undefined
			}
		>
			{shown && `${shown.width} × ${shown.height} px`}
		</Text>
	);
}

export function StraightenDial({ controller }: { controller: CropController }) {
	return (
		<Dial
			value={controller.straighten}
			max={MAX_STRAIGHTEN}
			scale={DEGREES}
			label="Straighten"
			increaseLabel="Increase angle"
			decreaseLabel="Decrease angle"
			readout={(degrees) => `${degrees}°`}
			valueText={(degrees) => `${degrees} degrees`}
			onBegin={controller.straightenBegin}
			onChange={controller.straightenChange}
			onEnd={controller.straightenEnd}
		/>
	);
}

export function CropDock({ controller }: { controller: CropController }) {
	return (
		<ToolRow>
			{cropTabs(controller.anchor.layer !== null).map(
				({ tab, label, icon }) => (
					<ToolButton
						key={tab}
						label={label}
						icon={icon}
						selected={controller.tab === tab}
						onPress={() => controller.setTab(tab)}
					/>
				),
			)}
		</ToolRow>
	);
}

export function CropControls({ controller }: { controller: CropController }) {
	const { wide } = useEditorContext();
	const { anchor } = controller;
	if (wide) return null;
	return (
		<View
			style={[
				styles.controls,
				{ height: anchor.layer ? CONTROLS_WITH_DIAL : CONTROLS_WITHOUT_DIAL },
			]}
		>
			<TabControls controller={controller} />
		</View>
	);
}

function TabControls({ controller }: { controller: CropController }) {
	const {
		anchor,
		aspect,
		background,
		paddingPreset,
		applyPadding,
		framePhoto,
		tab,
	} = controller;
	const { documentColors, recentColors, setCustomColor } = useEditorContext();
	return (
		<Animated.View key={tab} entering={TAB_IN} style={styles.tab}>
			{tab === "crop" ? (
				<>
					<CropSize size={controller.size} />
					<ScrollView
						horizontal
						showsHorizontalScrollIndicator={false}
						contentContainerStyle={styles.aspects}
					>
						{ASPECTS.map(({ id, label }) => (
							<AspectChoice
								key={id}
								label={label}
								selected={id === aspect}
								onPress={() => controller.pickAspect(id)}
							/>
						))}
					</ScrollView>
				</>
			) : tab === "rotate" ? (
				<>
					{/* Levels a tilted photo; a canvas alone has nothing to level. */}
					{anchor.layer && <StraightenDial controller={controller} />}
					<View style={styles.actions}>
						{rotateActions(controller).map(
							({ key, icon, label, checked, onPress }) => (
								<ActionButton
									key={key}
									icon={icon}
									label={label}
									selected={checked}
									onPress={onPress}
								/>
							),
						)}
					</View>
				</>
			) : (
				<View style={styles.canvasTab}>
					{anchor.layer && (
						<View style={styles.padRow}>
							<View style={styles.padSegments}>
								<OptionSegments
									label="Canvas padding"
									variant="track"
									stretch
									options={PADDING_OPTIONS}
									selected={
										paddingPreset
											? CANVAS_PADDING_PRESETS.indexOf(paddingPreset)
											: -1
									}
									onSelect={(index) => {
										const next = CANVAS_PADDING_PRESETS[index];
										if (next) applyPadding(next);
									}}
								/>
							</View>
							<Pressable
								hitSlop={4}
								accessibilityRole="button"
								accessibilityLabel="Frame photo"
								onPress={framePhoto}
								style={(state) => {
									const { pressed, hovered } = interaction(state);
									return [
										styles.framePill,
										webTransition,
										hovered && styles.framePillHovered,
										pressed && styles.framePillPressed,
									];
								}}
							>
								<MaterialCommunityIcons
									name="image-frame"
									size={16}
									color={colors.textPrimary}
								/>
								<Text style={styles.framePillLabel}>Frame</Text>
							</Pressable>
						</View>
					)}
					<View style={styles.fill}>
						<BackgroundPicker
							value={background}
							presets={GRADIENT_PRESETS}
							layout="sheet"
							fadeColor={colors.canvasWell}
							documentColors={documentColors}
							recentColors={recentColors}
							onPick={controller.setBackground}
							onPreview={controller.setBackground}
							onPickCustomColor={setCustomColor}
						/>
					</View>
				</View>
			)}
		</Animated.View>
	);
}

export function AspectChoice({
	label,
	selected,
	variant = "plain",
	onPress,
	style,
}: {
	label: string;
	selected: boolean;
	variant?: "plain" | "track";
	onPress: () => void;
	style?: StyleProp<ViewStyle>;
}) {
	const inTrack = variant === "track";
	return (
		<Chip
			selected={selected}
			variant={variant}
			onPress={onPress}
			accessibilityLabel={`Aspect ratio ${label}`}
			hitSlop={4}
			style={[styles.target, style]}
			frameStyle={[styles.chip, inTrack && styles.chipInTrack]}
		>
			<Text
				style={[
					styles.chipLabel,
					inTrack && !selected && styles.chipLabelMuted,
					inTrack && selected && styles.chipLabelSelected,
				]}
			>
				{label}
			</Text>
		</Chip>
	);
}

type IconName = ComponentProps<typeof MaterialCommunityIcons>["name"];

function ActionButton({
	icon,
	label,
	selected,
	onPress,
}: {
	icon: IconName;
	label: string;
	selected?: boolean;
	onPress: () => void;
}) {
	return (
		<Pressable
			hitSlop={6}
			onPress={onPress}
			accessibilityRole={selected === undefined ? "button" : "switch"}
			accessibilityLabel={label}
			accessibilityState={
				selected === undefined ? undefined : { checked: selected }
			}
			aria-checked={selected}
			style={styles.action}
		>
			{(state) => {
				const { pressed, hovered } = interaction(state);
				return (
					<>
						<View
							style={[
								styles.actionIcon,
								webTransition,
								hovered && styles.actionIconHovered,
								pressed && styles.actionIconPressed,
							]}
						>
							{selected && <Highlight />}
							<MaterialCommunityIcons
								name={icon}
								size={22}
								color={colors.textPrimary}
							/>
						</View>
						<Text style={styles.actionLabel}>{label}</Text>
					</>
				);
			}}
		</Pressable>
	);
}

const styles = StyleSheet.create({
	controls: {
		justifyContent: "flex-end",
		paddingBottom: 8,
	},
	size: {
		...typography.numeral,
		minWidth: 96,
		textAlign: "center",
		color: colors.textSecondary,
	},
	tab: {
		gap: 4,
	},
	aspects: {
		gap: 8,
		paddingHorizontal: 16,
	},
	target: {
		height: 44,
		justifyContent: "center",
	},
	chip: {
		height: 32,
	},
	chipInTrack: {
		height: 28,
		paddingHorizontal: 6,
	},
	chipLabel: {
		...typography.label,
		fontVariant: ["tabular-nums"],
		textAlign: "center",
		color: colors.textPrimary,
	},
	chipLabelMuted: {
		color: colors.textSecondary,
	},
	chipLabelSelected: {
		...typography.labelStrong,
	},
	actions: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 20,
		paddingHorizontal: 20,
	},
	action: {
		minWidth: 56,
		minHeight: 44,
		alignItems: "center",
		justifyContent: "center",
		gap: 2,
	},
	actionIcon: {
		width: 36,
		height: 36,
		borderRadius: radii.small,
		alignItems: "center",
		justifyContent: "center",
	},
	actionIconHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	actionIconPressed: {
		backgroundColor: colors.pressedOverlay,
		transform: [{ scale: 0.92 }],
	},
	actionLabel: {
		...typography.caption,
		color: colors.textPrimary,
	},
	canvasTab: {
		gap: 8,
		paddingHorizontal: 16,
	},
	padRow: {
		flexDirection: "row",
		alignItems: "center",
		gap: 8,
	},
	padSegments: {
		flex: 1,
	},
	framePill: {
		height: 36,
		paddingHorizontal: 12,
		borderRadius: radii.small,
		borderCurve: "continuous",
		backgroundColor: colors.matSurface,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 6,
	},
	framePillHovered: {
		backgroundColor: colors.surfaceHover,
	},
	framePillPressed: {
		backgroundColor: colors.surfacePressed,
		transform: [{ scale: 0.96 }],
	},
	framePillLabel: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	fill: {
		justifyContent: "center",
	},
});
