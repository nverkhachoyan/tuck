import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { type ComponentProps, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, {
	type DerivedValue,
	FadeIn,
	useAnimatedReaction,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { BackgroundPicker } from "@/ui/color/BackgroundPicker";
import { Chip } from "@/ui/controls/Chip";
import { Highlight } from "@/ui/controls/Highlight";
import { interaction } from "@/ui/interaction";
import { colors, radii, typography, webTransition } from "@/ui/theme";
import type { Size } from "../../document/geometry";
import { Dial } from "../../shell/Dial";
import type { DialScale } from "../../shell/dialDrag";
import { ToolButton, ToolRow } from "../../shell/ToolButton";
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

export const CROP_TABS: { tab: CropTab; label: string; icon: IconName }[] = [
	{ tab: "crop", label: "Crop", icon: "crop" },
	{ tab: "rotate", label: "Rotate", icon: "format-rotate-90" },
	{ tab: "canvas", label: "Fill", icon: "checkerboard" },
];

const TAB_IN = FadeIn.duration(160);

// Room on a phone for the tallest tab's controls (Rotate's, whose dial needs a
// photo to level), whatever the tab, so the photo holds still.
const CONTROLS_WITH_DIAL = 120;
const CONTROLS_WITHOUT_DIAL = 80;
const DIAL_STRIP = 100;
const DIAL_WIDTH = 360;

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

export function CropSize({ size }: { size: DerivedValue<Size> }) {
	const [shown, setShown] = useState<Size | null>(null);
	useAnimatedReaction(
		() => size.value,
		(next, previous) => {
			if (next.width !== previous?.width || next.height !== previous.height) {
				scheduleOnRN(setShown, next);
			}
		},
	);
	const width = shown && Math.round(shown.width);
	const height = shown && Math.round(shown.height);
	return (
		<Text
			style={styles.size}
			accessibilityLabel={
				shown ? `Cropped size ${width} by ${height} pixels` : undefined
			}
		>
			{shown && `${width} × ${height} px`}
		</Text>
	);
}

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

function TabControls({ controller }: { controller: CropController }) {
	const { anchor, aspect, background, tab } = controller;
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

export function AspectChoice({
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
});
