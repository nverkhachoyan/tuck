import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Slider } from "@/ui/controls/Slider";
import { chosenOnWeb, interaction } from "@/ui/interaction";
import type { PopoverProps } from "@/ui/overlays/Popover";
import { Text } from "@/ui/Text";
import {
	colors,
	compactControls,
	numerals,
	radii,
	space,
	typography,
	webTransition,
} from "@/ui/theme";
import { BarChip } from "../../controls/BarControls";
import { ToolSlider, useSliderDraft } from "../../controls/SizeControls";
import { SHAPE_ICONS } from "../../controls/shapeIcons";
import {
	MAX_POLYGON_SIDES,
	MAX_STAR_INNER_RATIO,
	MAX_STAR_POINTS,
	MIN_POLYGON_SIDES,
	MIN_STAR_INNER_RATIO,
	MIN_STAR_POINTS,
	SHAPE_NAMES,
	type ShapeKind,
} from "../../layers/shape/shape";
import {
	withPolygonSides,
	withStarInnerRatio,
	withStarPoints,
} from "./shapeSettings";
import type { ShapeStyleControls } from "./useShapeTool";

type ShapeCategory = {
	id: string;
	title: string;
	shapes: readonly ShapeKind[];
};

export const SHAPE_CATEGORIES: readonly ShapeCategory[] = [
	{
		id: "basic",
		title: "Basic",
		shapes: ["rectangle", "ellipse", "triangle", "diamond", "polygon", "star"],
	},
	{
		id: "lines",
		title: "Lines",
		shapes: ["line", "arrow"],
	},
	{
		id: "annotation",
		title: "Annotation",
		shapes: ["callout", "badge"],
	},
];

// Everyday favorites shown directly in concise top-level strips (ShapeBar, ShapePanel).
export const QUICK_SHAPES: readonly ShapeKind[] = [
	"rectangle",
	"ellipse",
	"arrow",
];

export function isQuickShape(shape: ShapeKind): boolean {
	return QUICK_SHAPES.includes(shape);
}

/**
 * Categorized multi-row shape picker grid, shared across popovers (Wide
 * ShapeBar, ShapeProperties, Phone dock popovers) and inline inside ShapeTray.
 */
export function ShapePickerGrid({
	selected,
	onSelect,
	compact = false,
}: {
	selected: ShapeKind;
	onSelect: (shape: ShapeKind) => void;
	compact?: boolean;
}) {
	return (
		<View style={[styles.picker, compact && styles.pickerCompact]}>
			{SHAPE_CATEGORIES.map((category) => (
				<View key={category.id} style={styles.category}>
					<Text style={styles.categoryTitle}>{category.title}</Text>
					<View style={styles.grid}>
						{category.shapes.map((kind) => {
							const isChosen = kind === selected;
							return (
								<Pressable
									key={kind}
									accessibilityRole="button"
									accessibilityLabel={SHAPE_NAMES[kind]}
									accessibilityState={{ selected: isChosen }}
									{...chosenOnWeb(isChosen)}
									onPress={() => onSelect(kind)}
									style={(state) => {
										const { hovered, pressed } = interaction(state);
										return [
											styles.tile,
											compact && styles.tileCompact,
											webTransition,
											isChosen && styles.tileChosen,
											!isChosen && hovered && styles.tileHovered,
											pressed && styles.tilePressed,
										];
									}}
								>
									<MaterialCommunityIcons
										name={SHAPE_ICONS[kind]}
										size={compact ? 20 : 22}
										color={colors.textPrimary}
									/>
									<Text
										numberOfLines={1}
										style={[
											styles.tileLabel,
											isChosen && styles.tileLabelChosen,
										]}
									>
										{SHAPE_NAMES[kind]}
									</Text>
								</Pressable>
							);
						})}
					</View>
				</View>
			))}
		</View>
	);
}

/**
 * Trigger chip opening the categorized ShapePickerGrid in a Popover.
 */
export function ShapePickerChip({
	selected,
	onSelect,
	label = "Choose shape",
	text,
	icon,
	placement,
}: {
	selected: ShapeKind;
	onSelect: (shape: ShapeKind) => void;
	label?: string;
	text?: string;
	icon?: (typeof SHAPE_ICONS)[ShapeKind] | "shape-outline";
	placement?: PopoverProps["placement"];
}) {
	return (
		<BarChip
			label={label}
			icon={icon ?? SHAPE_ICONS[selected]}
			text={text}
			placement={placement}
		>
			{(close) => (
				<ShapePickerGrid
					compact
					selected={selected}
					onSelect={(kind) => {
						if (kind !== selected) onSelect(kind);
						close();
					}}
				/>
			)}
		</BarChip>
	);
}

function ShapeCountControl({
	label,
	value,
	min,
	max,
	onPreview,
	onEndPreview,
	onChange,
}: {
	label: string;
	value: number;
	min: number;
	max: number;
	onPreview: (next: number) => void;
	onEndPreview: () => void;
	onChange: (next: number) => void;
}) {
	const span = Math.max(1, max - min);
	const toCount = (along: number) =>
		Math.min(max, Math.max(min, Math.round(min + along * span)));
	const toAlong = (count: number) =>
		Math.min(1, Math.max(0, (count - min) / span));
	const { draft, move, end } = useSliderDraft(
		toAlong(value),
		(along) => onPreview(toCount(along)),
		onEndPreview,
		(along) => onChange(toCount(along)),
	);
	const shown = draft === null ? value : toCount(draft);
	const clamped = Math.min(1, Math.max(0, draft ?? toAlong(shown)));
	const canDec = shown > min;
	const canInc = shown < max;
	const lower = label.toLowerCase();

	return (
		<View style={styles.countRow}>
			<View style={styles.countSliderWrap}>
				<Slider
					value={clamped}
					onMove={move}
					onEnd={end}
					onStep={(step) => {
						const next = Math.min(max, Math.max(min, shown + step));
						if (next !== value) onChange(next);
					}}
					accessibilityLabel={label}
					accessibilityValue={{
						min,
						max,
						now: shown,
						text: `${shown}`,
					}}
					trackStyle={styles.sliderTrackHit}
					thumbStyle={styles.sliderThumb}
					thumbSize={SLIDER_THUMB}
				>
					<View style={styles.flatLine} />
					<View style={[styles.flatFill, { width: `${clamped * 100}%` }]} />
				</Slider>
			</View>
			<View style={styles.stepper}>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={`Decrease ${lower}`}
					accessibilityState={{ disabled: !canDec }}
					disabled={!canDec}
					hitSlop={6}
					onPress={() => canDec && onChange(shown - 1)}
					style={(state) => {
						const { hovered, pressed } = interaction(state);
						return [
							styles.stepButton,
							webTransition,
							!canDec && styles.stepDisabled,
							canDec && hovered && styles.stepHovered,
							canDec && pressed && styles.stepPressed,
						];
					}}
				>
					<MaterialCommunityIcons
						name="minus"
						size={15}
						color={colors.textPrimary}
					/>
				</Pressable>
				<Text style={styles.countValue}>{shown}</Text>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={`Increase ${lower}`}
					accessibilityState={{ disabled: !canInc }}
					disabled={!canInc}
					hitSlop={6}
					onPress={() => canInc && onChange(shown + 1)}
					style={(state) => {
						const { hovered, pressed } = interaction(state);
						return [
							styles.stepButton,
							webTransition,
							!canInc && styles.stepDisabled,
							canInc && hovered && styles.stepHovered,
							canInc && pressed && styles.stepPressed,
						];
					}}
				>
					<MaterialCommunityIcons
						name="plus"
						size={15}
						color={colors.textPrimary}
					/>
				</Pressable>
			</View>
		</View>
	);
}

export function ShapeSidesControl({
	controller: { settings, change, preview, endPreview },
}: {
	controller: ShapeStyleControls;
}) {
	return (
		<ShapeCountControl
			label="Sides"
			value={settings.sides}
			min={MIN_POLYGON_SIDES}
			max={MAX_POLYGON_SIDES}
			onPreview={(sides) => preview(withPolygonSides(settings, sides))}
			onEndPreview={endPreview}
			onChange={(sides) => {
				const next = withPolygonSides(settings, sides);
				if (next !== settings) change(next);
			}}
		/>
	);
}

export function ShapePointsControl({
	controller: { settings, change, preview, endPreview },
}: {
	controller: ShapeStyleControls;
}) {
	return (
		<ShapeCountControl
			label="Points"
			value={settings.points}
			min={MIN_STAR_POINTS}
			max={MAX_STAR_POINTS}
			onPreview={(points) => preview(withStarPoints(settings, points))}
			onEndPreview={endPreview}
			onChange={(points) => {
				const next = withStarPoints(settings, points);
				if (next !== settings) change(next);
			}}
		/>
	);
}

export function ShapeInnerRatioSlider({
	controller: { settings, change, preview, endPreview },
}: {
	controller: ShapeStyleControls;
}) {
	const minPct = Math.round(MIN_STAR_INNER_RATIO * 100);
	const maxPct = Math.round(MAX_STAR_INNER_RATIO * 100);
	const span = maxPct - minPct;
	const savedPct = Math.round(settings.innerRatio * 100);
	const toPct = (along: number) =>
		Math.min(maxPct, Math.max(minPct, Math.round(minPct + along * span)));
	const toAlong = (pct: number) =>
		Math.min(1, Math.max(0, (pct - minPct) / span));

	const { draft, move, end } = useSliderDraft(
		toAlong(savedPct),
		(along) => preview(withStarInnerRatio(settings, toPct(along) / 100)),
		endPreview,
		(along) => change(withStarInnerRatio(settings, toPct(along) / 100)),
	);
	const [scrubPct, setScrubPct] = useState<number | null>(null);
	const pct = scrubPct ?? (draft === null ? savedPct : toPct(draft));

	return (
		<ToolSlider
			label="Inner radius"
			value={draft ?? toAlong(pct)}
			min={minPct}
			now={pct}
			valueText={`${pct}%`}
			numeric={{
				value: pct,
				unit: "%",
				accessibilityLabel: "Star inner radius percentage",
				min: minPct,
				max: maxPct,
				onCommit: (nextPct) => {
					const next = withStarInnerRatio(settings, nextPct / 100);
					if (next !== settings) change(next);
				},
				onScrub: (nextPct) => {
					const clamped = Math.min(maxPct, Math.max(minPct, nextPct));
					setScrubPct(clamped);
					preview(withStarInnerRatio(settings, clamped / 100));
				},
				onScrubEnd: () => {
					setScrubPct(null);
					endPreview();
				},
			}}
			thumbColor={settings.color}
			onMove={move}
			onEnd={end}
			onStep={(step) => {
				const next = withStarInnerRatio(
					settings,
					Math.min(maxPct, Math.max(minPct, savedPct + step * 5)) / 100,
				);
				if (next !== settings) change(next);
			}}
		/>
	);
}

const STEP_SIZE = compactControls ? 26 : 30;
const SLIDER_THUMB = compactControls ? 14 : 18;
const SLIDER_HIT = compactControls ? 24 : 30;
const FLAT_LINE = 4;

const styles = StyleSheet.create({
	picker: {
		gap: space.sm,
	},
	pickerCompact: {
		width: 248,
	},
	category: {
		gap: space.xxs,
	},
	categoryTitle: {
		...typography.caption,
		color: colors.textSecondary,
		paddingHorizontal: 2,
	},
	grid: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: space.xxs,
	},
	tile: {
		width: 78,
		minHeight: 54,
		paddingVertical: 6,
		paddingHorizontal: 4,
		borderRadius: radii.small,
		borderCurve: "continuous",
		alignItems: "center",
		justifyContent: "center",
		gap: 3,
	},
	tileCompact: {
		width: 80,
		minHeight: compactControls ? 50 : 54,
	},
	tileChosen: {
		backgroundColor: colors.rowSelected,
	},
	tileHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	tilePressed: {
		backgroundColor: colors.pressedOverlay,
	},
	tileLabel: {
		...typography.caption,
		color: colors.textPrimary,
	},
	tileLabelChosen: {
		fontWeight: "600",
	},
	countRow: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.sm,
		minHeight: compactControls ? 30 : 36,
	},
	countSliderWrap: {
		flexGrow: 1,
		flexShrink: 1,
		minWidth: 96,
	},
	sliderTrackHit: {
		height: SLIDER_HIT,
		justifyContent: "center",
	},
	flatLine: {
		height: FLAT_LINE,
		borderRadius: FLAT_LINE / 2,
		backgroundColor: colors.segmentTrack,
	},
	flatFill: {
		position: "absolute",
		left: 0,
		top: (SLIDER_HIT - FLAT_LINE) / 2,
		height: FLAT_LINE,
		borderRadius: FLAT_LINE / 2,
		backgroundColor: colors.textPrimary,
	},
	sliderThumb: {
		position: "absolute",
		width: SLIDER_THUMB,
		height: SLIDER_THUMB,
		marginLeft: -SLIDER_THUMB / 2,
		marginTop: -SLIDER_THUMB / 2,
		borderRadius: SLIDER_THUMB / 2,
		borderWidth: 2,
		borderColor: colors.background,
		backgroundColor: colors.textPrimary,
	},
	stepper: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xxs,
	},
	countValue: {
		...typography.label,
		...numerals,
		minWidth: 22,
		textAlign: "center",
		color: colors.textPrimary,
	},
	stepButton: {
		width: STEP_SIZE,
		height: STEP_SIZE,
		borderRadius: radii.small,
		borderCurve: "continuous",
		backgroundColor: colors.controlFill,
		alignItems: "center",
		justifyContent: "center",
	},
	stepHovered: {
		backgroundColor: colors.controlFillHover,
	},
	stepPressed: {
		backgroundColor: colors.controlFillPressed,
	},
	stepDisabled: {
		opacity: 0.4,
	},
});
