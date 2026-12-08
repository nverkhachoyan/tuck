import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ComponentProps } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BackgroundPicker, backgroundLabel } from "@/ui/color/BackgroundPicker";
import { SwatchChip } from "@/ui/color/SwatchChip";
import { Chip } from "@/ui/controls/Chip";
import { Highlight } from "@/ui/controls/Highlight";
import { interaction } from "@/ui/interaction";
import { colors, radii, typography, webTransition } from "@/ui/theme";
import {
	BarButton,
	BarChip,
	BarGroup,
	BarSections,
} from "../../shell/ContextBar";
import { OptionSegments } from "../../shell/OptionSegments";
import { Dial } from "../../shell/Dial";
import type { DialScale } from "../../shell/dialDrag";
import { ToolButton, ToolRow } from "../../shell/ToolButton";
import { useEditorContext } from "../editorContext";
import { MAX_STRAIGHTEN } from "./cropGeometry";
import { ASPECT_ROWS, ASPECTS, type AspectId } from "./cropOptions";
import type { CropController, CropTab } from "./useCropTool";

// A degree a step, a long tick every 15, settling level from a degree away.
const DEGREES: DialScale = {
	step: Math.PI / 180,
	pxPerStep: 8,
	tickEvery: 1,
	majorEvery: 15,
	snap: 1,
};

export const CROP_TABS: { tab: CropTab; label: string; icon: IconName }[] = [
	{ tab: "crop", label: "Crop", icon: "crop" },
	{ tab: "rotate", label: "Rotate", icon: "format-rotate-90" },
	{ tab: "canvas", label: "Fill", icon: "checkerboard" },
];

const TAB_IN = FadeIn.duration(160);

// Room for the tallest tab's controls on a phone: Rotate's dial over its
// actions, or the actions alone when there's no photo to level.
const CONTROLS_WITH_DIAL = 120;
const CONTROLS_WITHOUT_DIAL = 64;
// The wide layout's strip for the straighten dial.
const DIAL_STRIP = 100;
const DIAL_WIDTH = 360;

type RotateAction = {
	key: string;
	icon: IconName;
	label: string;
	// Set for a switch, which each layout draws its own way.
	checked?: boolean;
	onPress: () => void;
};

/**
 * Rotate's actions, in order: Rotate 90°, Flip, and the switch to turn other
 * layers with the photo, only while `turnLabel` names it.
 */
function rotateActions(controller: CropController): RotateAction[] {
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

/** The dial that levels a tilted photo, a degree a step. */
function StraightenDial({
	value,
	onBegin,
	onChange,
	onEnd,
}: Pick<
	ComponentProps<typeof Dial>,
	"value" | "onBegin" | "onChange" | "onEnd"
>) {
	return (
		<Dial
			value={value}
			max={MAX_STRAIGHTEN}
			scale={DEGREES}
			label="Straighten"
			increaseLabel="Increase angle"
			decreaseLabel="Decrease angle"
			readout={(degrees) => `${degrees}°`}
			valueText={(degrees) => `${degrees} degrees`}
			onBegin={onBegin}
			onChange={onChange}
			onEnd={onEnd}
		/>
	);
}

/** The phone dock's tabs. */
export function CropDock({ controller }: { controller: CropController }) {
	return (
		<ToolRow>
			{CROP_TABS.map(({ tab, label, icon }) => (
				<ToolButton
					key={tab}
					label={label}
					icon={icon}
					selected={controller.tab === tab}
					onPress={() => controller.setTab(tab)}
				/>
			))}
		</ToolRow>
	);
}

/**
 * The strip under the photo, as tall in every tab so the photo holds still
 * as tabs change. A phone keeps the chosen tab's controls in it, over the
 * dock; a wide window keeps the straighten dial there, centered, while
 * Rotate is chosen.
 */
export function CropControls({ controller }: { controller: CropController }) {
	const { wide } = useEditorContext();
	const { bottom } = useSafeAreaInsets();
	const { anchor } = controller;
	if (wide) {
		if (controller.tab !== "rotate" || !anchor.layer) {
			return null;
		}
		return (
			<View
				style={[
					styles.dialStrip,
					{ height: DIAL_STRIP + bottom, paddingBottom: bottom },
				]}
			>
				<View style={styles.dial}>
					<StraightenDial
						value={controller.straighten}
						onBegin={controller.straightenBegin}
						onChange={controller.straightenChange}
						onEnd={controller.straightenEnd}
					/>
				</View>
			</View>
		);
	}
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

/**
 * The phone's controls for the chosen tab, fading in as it changes: the
 * ratios in a row, Rotate's dial over its actions, or the backgrounds.
 */
function TabControls({ controller }: { controller: CropController }) {
	const { anchor, aspect, background, tab } = controller;
	return (
		<Animated.View key={tab} entering={TAB_IN} style={styles.tab}>
			{tab === "crop" ? (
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
			) : tab === "rotate" ? (
				<>
					{/* Levels a tilted photo; a canvas alone has nothing to level. */}
					{anchor.layer && (
						<StraightenDial
							value={controller.straighten}
							onBegin={controller.straightenBegin}
							onChange={controller.straightenChange}
							onEnd={controller.straightenEnd}
						/>
					)}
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
				<View style={styles.fill}>
					<Text style={styles.fillLabel}>Background</Text>
					<BackgroundPicker
						value={background}
						onPick={controller.setBackground}
					/>
				</View>
			)}
		</Animated.View>
	);
}

/** The wide header's modes, then the options for the one that's chosen. */
export function CropBar({ controller }: { controller: CropController }) {
	const { aspect, background, tab } = controller;
	const current = ASPECTS.find((option) => option.id === aspect);
	return (
		<BarSections>
			<BarGroup>
				<OptionSegments
					label="Crop"
					options={CROP_TABS.map(({ label, icon }) => ({ title: label, icon }))}
					selected={CROP_TABS.findIndex((item) => item.tab === tab)}
					onSelect={(index) => {
						const next = CROP_TABS[index];
						if (next) controller.setTab(next.tab);
					}}
				/>
			</BarGroup>
			{/* Each option is its own child. A fragment would be one slot, and
			    the buttons would stack in it. */}
			<BarGroup>
				{tab === "crop" && (
					<AspectMenu
						label={current?.label ?? "Free"}
						selected={aspect}
						onPick={controller.pickAspect}
					/>
				)}
				{tab === "rotate" &&
					rotateActions(controller).map(
						({ key, icon, label, checked, onPress }) => (
							<BarButton
								key={key}
								icon={
									checked === undefined
										? icon
										: checked
											? "checkbox-marked"
											: "checkbox-blank-outline"
								}
								label={label}
								checked={checked}
								onPress={onPress}
							/>
						),
					)}
				{tab === "canvas" && (
					<BackgroundChip
						value={background}
						onPick={controller.setBackground}
					/>
				)}
			</BarGroup>
		</BarSections>
	);
}

/** The current ratio, opening the three rows of choices. */
function AspectMenu({
	label,
	selected,
	onPick,
}: {
	label: string;
	selected: AspectId;
	onPick: (id: AspectId) => void;
}) {
	return (
		<BarChip label={`Aspect ratio ${label}`} icon="aspect-ratio" text={label}>
			{(close) => (
				<View style={styles.aspectMenu}>
					{ASPECT_ROWS.map((group) => (
						<View key={group.join()} style={styles.aspectRow}>
							{group.map((id) => {
								const choice = ASPECTS.find((option) => option.id === id);
								if (!choice) return null;
								return (
									<AspectChoice
										key={id}
										label={choice.label}
										selected={id === selected}
										onPress={() => {
											onPick(id);
											close();
										}}
									/>
								);
							})}
						</View>
					))}
				</View>
			)}
		</BarChip>
	);
}

/** One ratio, highlighted while it's the crop's. */
function AspectChoice({
	label,
	selected,
	onPress,
}: {
	label: string;
	selected: boolean;
	onPress: () => void;
}) {
	return (
		<Chip
			selected={selected}
			onPress={onPress}
			accessibilityLabel={`Aspect ratio ${label}`}
			hitSlop={4}
			style={styles.target}
			frameStyle={styles.chip}
		>
			<Text style={[styles.chipLabel, selected && styles.chipLabelSelected]}>
				{label}
			</Text>
		</Chip>
	);
}

/** The canvas fill, as a swatch that opens the three backgrounds. */
function BackgroundChip({
	value,
	onPick,
}: {
	value: string | null;
	onPick: (background: string | null) => void;
}) {
	return (
		<SwatchChip
			label={backgroundLabel(value)}
			title="Background"
			value={value}
			empty="transparent"
		>
			{(close) => (
				<BackgroundPicker
					value={value}
					onPick={(background) => {
						onPick(background);
						close();
					}}
				/>
			)}
		</SwatchChip>
	);
}

type IconName = ComponentProps<typeof MaterialCommunityIcons>["name"];

/** An icon over a small label; `selected` highlights a toggle that's on. */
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
								color={selected ? colors.onHighlight : colors.textPrimary}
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
	// Each tab's controls sit on the dock, over any room they don't need.
	controls: {
		justifyContent: "flex-end",
		paddingBottom: 8,
	},
	dialStrip: {
		alignItems: "center",
		justifyContent: "center",
	},
	dial: {
		width: DIAL_WIDTH,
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
	chipLabel: {
		...typography.label,
		fontVariant: ["tabular-nums"],
		color: colors.textPrimary,
	},
	chipLabelSelected: {
		color: colors.onHighlight,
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
	// Its own row keeps the picker reachable beside all three actions on a
	// narrow phone.
	fill: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 4,
		paddingHorizontal: 20,
	},
	fillLabel: {
		...typography.label,
		color: colors.textSecondary,
	},
	aspectMenu: {
		gap: 4,
	},
	aspectRow: {
		flexDirection: "row",
		gap: 8,
	},
});
