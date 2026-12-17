import { type Ref, useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, View, type ViewInstance } from "react-native";
import Animated, {
	useAnimatedReaction,
	useAnimatedStyle,
	withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Chip } from "@/ui/controls/Chip";
import { Slider } from "@/ui/controls/Slider";
import { Surface } from "@/ui/controls/Surface";
import { Text } from "@/ui/Text";
import { colors, radii, space, typography } from "@/ui/theme";
import type { LiveAdjustment } from "../../canvas/input/canvasInput";
import { Dial } from "../../controls/Dial";
import { PanelSection } from "../../controls/PropertyRow";
import {
	type AdjustmentKey,
	adjustmentKeys,
} from "../../layers/image/adjustments";
import type { ImageLayer } from "../../layers/image/image";
import {
	ADJUST_DIAL_MAX,
	ADJUST_DIAL_SCALE,
	type AdjustController,
	useLiveAdjustments,
} from "./useAdjustTool";

const LABELS: Record<AdjustmentKey, string> = {
	brightness: "Brightness",
	contrast: "Contrast",
	saturation: "Saturation",
	temperature: "Warmth",
};

const CHIP_HEIGHT = 30;
const SLIDER_THUMB = 16;
const SLIDER_LINE = 4;

const signed = (steps: number) => (steps > 0 ? `+${steps}` : `${steps}`);

/**
 * The Adjust tool's dock panel: a choice of adjustment, each marked while
 * the image's adjustments change it, over the dial that changes the chosen one, which
 * a sideways drag over the photo turns too. While it changes, its value
 * shows large just above the dock.
 */
export function AdjustPanel({ controller }: { controller: AdjustController }) {
	return (
		<View style={styles.panel}>
			<ChangingValue
				controller={controller}
				label={LABELS[controller.chosen]}
			/>
			<AdjustChoices controller={controller} />
			<AdjustDial controller={controller} />
		</View>
	);
}

/** The adjustments to choose from, each marked while it's changed. */
function AdjustChoices({ controller }: { controller: AdjustController }) {
	const { adjustments, chosen, choose } = controller;
	return (
		<View style={styles.choices}>
			{adjustmentKeys.map((key) => (
				<AdjustmentChoice
					key={key}
					label={LABELS[key]}
					selected={key === chosen}
					changed={(adjustments?.[key] ?? 0) !== 0}
					onPress={() => choose(key)}
				/>
			))}
		</View>
	);
}

/** The dial that changes the chosen adjustment. */
function AdjustDial({ controller }: { controller: AdjustController }) {
	const label = LABELS[controller.chosen];
	return (
		<Dial
			// A fresh dial per adjustment, so a drag never carries over.
			key={controller.chosen}
			value={controller.dialValue}
			max={ADJUST_DIAL_MAX}
			scale={ADJUST_DIAL_SCALE}
			label={label}
			increaseLabel={`Increase ${label.toLowerCase()}`}
			decreaseLabel={`Decrease ${label.toLowerCase()}`}
			readout={signed}
			valueText={signed}
			onBegin={controller.begin}
			onChange={controller.change}
			onEnd={controller.end}
		/>
	);
}

/**
 * Self-contained Adjust section in the wide editor's Properties panel for a
 * selected image, mounted only while an image is selected and Adjust isn't
 * already open as its own tool panel.
 */
export function AdjustPropertySection({
	layer,
	revealCount,
	takeReveal,
	onAdjusting,
}: {
	layer: ImageLayer;
	revealCount: number;
	takeReveal: () => boolean;
	onAdjusting: (adjusting: LiveAdjustment | null) => void;
}) {
	const controller = useLiveAdjustments(layer, false);
	useEffect(() => {
		onAdjusting(controller.adjusting);
		return () => onAdjusting(null);
	}, [controller.adjusting, onAdjusting]);
	return (
		<PanelSection title="Adjust" onReset={controller.reset}>
			<AdjustSliders
				controller={controller}
				revealCount={revealCount}
				takeReveal={takeReveal}
			/>
		</PanelSection>
	);
}

/**
 * Adjust's adjustments as rows in the wide editor's right panel. With the tool
 * open, moving one's slider makes it the one a sideways drag over the photo
 * turns.
 */
export function AdjustSliders({
	controller,
	revealCount = 0,
	takeReveal,
}: {
	controller: AdjustController;
	revealCount?: number;
	takeReveal?: () => boolean;
}) {
	const first = useRef<ViewInstance>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: each reveal focuses once.
	useEffect(() => {
		if (!takeReveal?.() || Platform.OS !== "web") return;
		(first.current as unknown as HTMLElement | null)?.focus();
	}, [revealCount]);
	return (
		<View style={styles.rows}>
			{adjustmentKeys.map((key, index) => (
				<AdjustRow
					key={key}
					sliderRef={index === 0 ? first : undefined}
					adjustment={key}
					controller={controller}
				/>
			))}
		</View>
	);
}

const toFraction = (percent: number) =>
	(percent + ADJUST_DIAL_MAX) / (2 * ADJUST_DIAL_MAX);

function toPercent(fraction: number): number {
	const percent = Math.round((fraction * 2 - 1) * ADJUST_DIAL_MAX);
	return Math.abs(percent) <= ADJUST_DIAL_SCALE.snap ? 0 : percent;
}

function AdjustRow({
	sliderRef,
	adjustment,
	controller,
}: {
	sliderRef: Ref<ViewInstance> | undefined;
	adjustment: AdjustmentKey;
	controller: AdjustController;
}) {
	const { values, chosen, choose, begin, set, end } = controller;
	const label = LABELS[adjustment];
	const [percent, setPercent] = useState(() =>
		Math.round((controller.adjustments?.[adjustment] ?? 0) * ADJUST_DIAL_MAX),
	);
	// Follows the dial's drags over the photo, and undo, as well as the slider.
	useAnimatedReaction(
		() => Math.round(values.value[adjustment] * ADJUST_DIAL_MAX),
		(shown, previous) => {
			if (shown !== previous) scheduleOnRN(setPercent, shown);
		},
		[adjustment],
	);
	const step = (direction: 1 | -1) => {
		const next = percent + direction * ADJUST_DIAL_SCALE.tickEvery;
		choose(adjustment);
		begin();
		set(
			adjustment,
			Math.max(-ADJUST_DIAL_MAX, Math.min(ADJUST_DIAL_MAX, next)),
		);
		end();
	};
	const fraction = toFraction(percent);
	const chosenRow = controller.open && adjustment === chosen;
	return (
		<View style={styles.row}>
			<View style={styles.rowHead}>
				<Text style={[styles.rowLabel, chosenRow && styles.rowLabelChosen]}>
					{label}
				</Text>
				<Text style={styles.rowValue}>{signed(percent)}</Text>
			</View>
			<Slider
				ref={sliderRef}
				value={fraction}
				onBegin={() => {
					choose(adjustment);
					begin();
				}}
				onMove={(next) => set(adjustment, toPercent(next))}
				onEnd={end}
				onStep={step}
				accessibilityLabel={label}
				accessibilityValue={{
					min: -ADJUST_DIAL_MAX,
					max: ADJUST_DIAL_MAX,
					now: percent,
					text: signed(percent),
				}}
				trackStyle={styles.track}
				thumbStyle={styles.thumb}
				thumbSize={SLIDER_THUMB}
			>
				<View style={styles.line} />
				<View
					style={[
						styles.fill,
						{
							left: `${Math.min(fraction, 0.5) * 100}%`,
							width: `${Math.abs(fraction - 0.5) * 100}%`,
						},
					]}
				/>
				<View style={styles.zero} />
			</Slider>
		</View>
	);
}

/** The chosen adjustment's value, large over the canvas while it changes. */
function ChangingValue({
	controller,
	label,
}: {
	controller: AdjustController;
	label: string;
}) {
	const { dialValue, changing } = controller;
	const [steps, setSteps] = useState(0);
	useAnimatedReaction(
		() => Math.round(dialValue.value),
		(shown, previous) => {
			if (shown !== previous) scheduleOnRN(setSteps, shown);
		},
	);
	const style = useAnimatedStyle(() => ({
		opacity: withTiming(changing.value ? 1 : 0, {
			duration: changing.value ? 100 : 240,
		}),
	}));
	return (
		<View style={styles.changingArea}>
			<Animated.View style={style}>
				<Surface
					elevation="subtle"
					style={styles.changingPill}
					contentStyle={styles.changing}
				>
					<Text style={styles.changingLabel}>{label}</Text>
					<Text style={styles.changingValue}>{signed(steps)}</Text>
				</Surface>
			</Animated.View>
		</View>
	);
}

/** An adjustment's name as a chip, with a dot while it's changed. */
function AdjustmentChoice({
	label,
	selected,
	changed,
	onPress,
}: {
	label: string;
	selected: boolean;
	changed: boolean;
	onPress: () => void;
}) {
	return (
		<Chip
			selected={selected}
			onPress={onPress}
			accessibilityLabel={changed ? `${label}, changed` : label}
			// To a 44pt target.
			hitSlop={{ top: 7, bottom: 7, left: 2, right: 2 }}
			frameStyle={styles.choice}
		>
			<Text
				style={[styles.choiceLabel, selected && styles.choiceLabelSelected]}
			>
				{label}
			</Text>
			{changed && (
				<View style={[styles.changed, selected && styles.changedSelected]} />
			)}
		</Chip>
	);
}

const styles = StyleSheet.create({
	// Lowered a little: the highlight's tilt reaches above the chips, and the
	// dial's ticks stop short of its track's foot.
	panel: {
		flex: 1,
		justifyContent: "center",
		paddingHorizontal: 12,
		paddingTop: 4,
		gap: 8,
	},
	// Just above the dock, over the canvas, touching nothing.
	changingArea: {
		position: "absolute",
		left: 0,
		right: 0,
		bottom: "100%",
		alignItems: "center",
		paddingBottom: 12,
		pointerEvents: "none",
	},
	changingPill: {
		borderRadius: radii.medium,
	},
	changing: {
		alignItems: "center",
		paddingHorizontal: 16,
		paddingVertical: 6,
	},
	changingLabel: {
		...typography.caption,
		color: colors.textSecondary,
	},
	changingValue: {
		...typography.figure,
		color: colors.textPrimary,
	},
	choices: {
		flexDirection: "row",
		justifyContent: "center",
		gap: 4,
	},
	choice: {
		height: CHIP_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
		gap: 4,
		paddingHorizontal: 10,
		borderCurve: "continuous",
	},
	choiceLabel: {
		...typography.label,
		color: colors.textPrimary,
	},
	// The same weight as the rest, so choosing one doesn't shift the row.
	choiceLabelSelected: {
		color: colors.onHighlight,
	},
	changed: {
		width: 6,
		height: 6,
		borderRadius: 3,
		backgroundColor: colors.primary,
	},
	changedSelected: {
		backgroundColor: colors.onHighlight,
	},
	rows: {
		paddingHorizontal: 20,
		gap: space.sm,
	},
	row: {
		gap: space.xxs,
	},
	rowHead: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "baseline",
	},
	rowLabel: {
		...typography.label,
		color: colors.textSecondary,
	},
	// The same weight as the rest, so choosing one doesn't shift the row.
	rowLabelChosen: {
		color: colors.textPrimary,
	},
	rowValue: {
		...typography.numeral,
		color: colors.textPrimary,
	},
	// A finger's height to grab, around a thin line.
	track: {
		height: 24,
		justifyContent: "center",
	},
	line: {
		height: SLIDER_LINE,
		borderRadius: SLIDER_LINE / 2,
		backgroundColor: colors.border,
	},
	fill: {
		position: "absolute",
		top: (24 - SLIDER_LINE) / 2,
		height: SLIDER_LINE,
		backgroundColor: colors.textPrimary,
	},
	zero: {
		position: "absolute",
		left: "50%",
		top: 6,
		width: 2,
		height: 12,
		marginLeft: -1,
		borderRadius: 1,
		backgroundColor: colors.borderStrong,
	},
	thumb: {
		position: "absolute",
		width: SLIDER_THUMB,
		height: SLIDER_THUMB,
		marginLeft: -SLIDER_THUMB / 2,
		marginTop: -SLIDER_THUMB / 2,
		borderRadius: SLIDER_THUMB / 2,
		backgroundColor: colors.textPrimary,
		borderWidth: 2,
		borderColor: colors.background,
		boxShadow: "0 1px 3px rgba(0, 0, 0, 0.3)",
	},
});
