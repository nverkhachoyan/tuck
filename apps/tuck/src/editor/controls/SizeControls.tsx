import { type ReactNode, useEffect, useRef, useState } from "react";
import {
	StyleSheet,
	useWindowDimensions,
	View,
	type ViewStyle,
} from "react-native";
import { NumberField } from "@/ui/controls/NumberField";
import { RingChoice } from "@/ui/controls/RingChoice";
import { Slider } from "@/ui/controls/Slider";
import { MAX_TEXT_SCALE, Text } from "@/ui/Text";
import {
	colors,
	compactControls,
	numerals,
	space,
	thumbShadow,
	typography,
} from "@/ui/theme";
import type { PenEnds, PenTip } from "../layers/drawing/drawing";
import { BarChip } from "./BarControls";
import { ToolChoices } from "./ToolTray";

// `color` is null for an eraser, drawn as an outline.
export function SizeChoices({
	index,
	color,
	tip,
	nowrap = false,
	onPick,
}: {
	index: number;
	color: string | null;
	tip?: PenTip;
	nowrap?: boolean;
	onPick: (index: number) => void;
}) {
	return (
		<ToolChoices nowrap={nowrap}>
			{SIZE_DOTS.map((dot, choice) => (
				<RingChoice
					key={dot}
					label={`Size ${choice + 1} of ${SIZE_DOTS.length}`}
					selected={choice === index}
					onPress={() => onPick(choice)}
				>
					<SizeDot size={dot} color={color} tip={tip} />
				</RingChoice>
			))}
		</ToolChoices>
	);
}

// The dots' diameters in points, which show the sizes' order, not their widths.
export const SIZE_DOTS = [4, 7, 11, 16, 22];

const LABEL_WIDTH = 50;
const VALUE_WIDTH = 44;
const FIELD_WIDTH = 72;
const noop = () => {};

/** Scaled column widths for `ToolSlider`, capped at `MAX_TEXT_SCALE`. */
export function sliderColumnWidths(fontScale: number) {
	const scale = Math.min(Math.max(fontScale, 1), MAX_TEXT_SCALE);
	return {
		label: Math.ceil(LABEL_WIDTH * scale),
		value: Math.ceil(VALUE_WIDTH * scale),
		field: Math.ceil(FIELD_WIDTH * scale),
	};
}

export function roundToStep(
	value: number,
	min: number,
	max: number,
	step: number,
): number {
	const stepped = Math.round(value / step) * step;
	const clamped = Math.min(max, Math.max(min, stepped));
	return Math.round(clamped * 1000) / 1000;
}

export function valueToSlider(value: number, min: number, max: number): number {
	const span = max - min;
	if (span <= 0) return 0;
	return Math.min(1, Math.max(0, (value - min) / span));
}

export function sliderToValue(
	along: number,
	min: number,
	max: number,
	step = 1,
): number {
	const clamped = Math.min(1, Math.max(0, along));
	if (max <= min) return min;
	const raw = min + clamped * (max - min);
	return step > 0 ? roundToStep(raw, min, max, step) : raw;
}

// Places a chip's dot size between the quick picks' on the slider's scale.
export function dotSizeFor(along: number, first: number, last: number): number {
	const t = Math.min(1.15, Math.max(-0.2, (along - first) / (last - first)));
	const smallest = SIZE_DOTS[0];
	const largest = SIZE_DOTS[SIZE_DOTS.length - 1];
	return Math.max(3, Math.min(26, smallest + t * (largest - smallest)));
}

// Holds a slider drag until release so it commits once; a no-op tap leaves the
// stored value alone.
export function useSliderDraft(
	at: number,
	preview: (along: number) => void,
	endPreview: () => void,
	commit: (along: number) => void,
) {
	const [draft, setDraft] = useState<number | null>(null);
	// A tap begins and ends in one go, before the draft renders.
	const latest = useRef<number | null>(null);
	const start = useRef(at);
	// A second drag can come before the first one's commit renders.
	const saved = useRef(at);
	saved.current = at;
	const endPreviewRef = useRef(endPreview);
	endPreviewRef.current = endPreview;
	// A slider taken away mid-drag never ends it. Only then: callers may pass a
	// new function on every render, and each preview renders them.
	useEffect(() => () => endPreviewRef.current(), []);
	return {
		draft,
		move: (along: number) => {
			if (latest.current === null) start.current = saved.current;
			latest.current = along;
			setDraft(along);
			preview(along);
		},
		end: () => {
			const along = latest.current;
			latest.current = null;
			setDraft(null);
			if (along !== null && along !== start.current) {
				saved.current = along;
				commit(along);
			}
			endPreview();
		},
	};
}

export function SizeChip({
	index,
	color,
	tip,
	onPick,
	children,
}: {
	index: number;
	color: string | null;
	tip?: PenTip;
	onPick: (index: number) => void;
	children?: ReactNode | ((close: () => void) => ReactNode);
}) {
	const size = SIZE_DOTS[index] ?? SIZE_DOTS[0];
	return (
		<BarChip
			label={`Size ${index + 1} of ${SIZE_DOTS.length}`}
			text="Size"
			shortcut="[ ]"
			glyph={
				<SizeDot
					size={size}
					color={color === null ? null : colors.textPrimary}
				/>
			}
		>
			{(close) => (
				<View style={styles.chipChoices}>
					<SizeChoices
						nowrap
						index={index}
						color={color}
						tip={tip}
						onPick={(picked) => {
							onPick(picked);
							close();
						}}
					/>
					{typeof children === "function" ? children(close) : children}
				</View>
			)}
		</BarChip>
	);
}

export function SizeDot({
	size,
	color,
	tip,
	ends = "rounded",
	opacity,
}: {
	size: number;
	color: string | null;
	tip?: PenTip;
	ends?: PenEnds;
	opacity?: number;
}) {
	const squared = color !== null && (tip === "marker" || tip === "ink");
	const corner =
		ends === "square" ? size / 10 : ends === "rounded" ? size / 4 : size / 2;
	return (
		<View
			style={[
				styles.dot,
				{ width: size, height: size, borderRadius: size / 2 },
				color === null
					? styles.eraserDot
					: { backgroundColor: color, borderColor: colors.swatchRing },
				squared && { borderRadius: corner },
				color !== null &&
					(opacity !== undefined
						? { opacity }
						: tip === "ink" && { opacity: 0.6 }),
				color !== null &&
					tip === "neon" && {
						borderColor: colors.textPrimary,
						boxShadow: `0 0 ${Math.max(4, size / 2)}px ${color}`,
					},
			]}
		/>
	);
}

export type ToolSliderNumeric = {
	value: number;
	unit: string;
	accessibilityLabel?: string;
	min?: number;
	max?: number;
	onCommit: (value: number) => void;
	onScrub?: (value: number) => void;
	onScrubEnd?: () => void;
};

export function ToolSlider({
	label,
	showLabel = false,
	alignWithField = false,
	value,
	min = 0,
	now,
	valueText,
	numeric,
	thumbColor,
	track,
	onMove,
	onEnd,
	onStep,
}: {
	label: string;
	showLabel?: boolean;
	// Matches a sibling numeric slider's field width so their tracks line up.
	alignWithField?: boolean;
	value: number;
	min?: number;
	now?: number;
	valueText: string;
	numeric?: ToolSliderNumeric;
	thumbColor: string;
	track?: ViewStyle;
	onMove: (value: number) => void;
	onEnd: () => void;
	onStep: (step: 1 | -1) => void;
}) {
	const { fontScale } = useWindowDimensions();
	const columns = sliderColumnWidths(fontScale);
	const clamped = Math.min(1, Math.max(0, value));
	const hasGradient = Boolean(track);
	return (
		<View style={styles.slider}>
			{showLabel && (
				<Text style={[styles.sliderLabel, { minWidth: columns.label }]}>
					{label}
				</Text>
			)}
			<View
				style={[
					styles.sliderBar,
					numeric && styles.sliderBarWithField,
					showLabel && styles.sliderBarInTray,
				]}
			>
				<Slider
					value={clamped}
					onMove={onMove}
					onEnd={onEnd}
					onStep={onStep}
					accessibilityLabel={label}
					accessibilityValue={{
						min,
						max: 100,
						now: now ?? Math.round(clamped * 100),
						text: valueText,
					}}
					trackStyle={styles.sliderTrackHit}
					thumbStyle={[
						styles.sliderThumb,
						hasGradient
							? [styles.sliderThumbSwatch, { backgroundColor: thumbColor }]
							: styles.sliderThumbInk,
					]}
					thumbSize={SLIDER_THUMB}
				>
					{hasGradient ? (
						<View style={[styles.gradientLine, track]} />
					) : (
						<>
							<View style={styles.flatLine} />
							<View style={[styles.flatFill, { width: `${clamped * 100}%` }]} />
						</>
					)}
				</Slider>
			</View>
			{numeric ? (
				<NumberField
					accessibilityLabel={numeric.accessibilityLabel ?? label}
					value={numeric.value}
					unit={numeric.unit}
					onCommit={numeric.onCommit}
					scrub={{
						min: numeric.min,
						max: numeric.max,
						onMove: numeric.onScrub,
						onEnd: numeric.onScrubEnd,
					}}
					style={[
						styles.sliderField,
						{ flexBasis: columns.field, width: columns.field },
					]}
					inputStyle={styles.sliderInput}
				/>
			) : (
				<Text
					style={[
						styles.sliderValue,
						{ minWidth: alignWithField ? columns.field : columns.value },
					]}
				>
					{valueText}
				</Text>
			)}
		</View>
	);
}

export function PixelSlider({
	label,
	showLabel = false,
	value,
	min = 0,
	max,
	step = 1,
	unit = "px",
	accessibilityMin,
	accessibilityNow,
	numeric,
	thumbColor = colors.textPrimary,
	onPreview,
	onEndPreview,
	onCommit,
}: {
	label: string;
	showLabel?: boolean;
	value: number;
	min?: number;
	max: number;
	step?: number;
	unit?: string;
	accessibilityMin?: number;
	accessibilityNow?: (shown: number, along: number) => number;
	numeric?:
		| boolean
		| {
				accessibilityLabel?: string;
				min?: number;
				max?: number;
				scrub?: boolean;
		  };
	thumbColor?: string;
	onPreview?: (value: number) => void;
	onEndPreview?: () => void;
	onCommit: (value: number) => void;
}) {
	const toAlong = (raw: number) => valueToSlider(raw, min, max);
	const toInt = (along: number) =>
		Math.round(sliderToValue(along, min, max, 1));
	const { draft, move, end } = useSliderDraft(
		toAlong(value),
		(along) => onPreview?.(toInt(along)),
		onEndPreview ?? noop,
		(along) => onCommit(toInt(along)),
	);
	const [scrubValue, setScrubValue] = useState<number | null>(null);
	const saved = useRef(value);
	saved.current = value;
	const shown = scrubValue ?? (draft === null ? value : toInt(draft));
	const shownAlong = draft ?? toAlong(shown);
	const numericConfig = numeric === true ? {} : numeric || null;
	const boundMin = numericConfig?.min ?? min;
	const boundMax = numericConfig?.max ?? max;
	const valueText = unit === "%" ? `${shown}%` : `${shown} ${unit}`;

	return (
		<ToolSlider
			label={label}
			showLabel={showLabel}
			value={shownAlong}
			min={accessibilityMin}
			now={
				accessibilityNow
					? accessibilityNow(shown, shownAlong)
					: Math.round(toAlong(shown) * 100)
			}
			valueText={valueText}
			numeric={
				numericConfig
					? {
							value: shown,
							unit,
							accessibilityLabel: numericConfig.accessibilityLabel,
							min: boundMin,
							max: boundMax,
							onCommit: (nextRaw) => {
								const clamped = Math.min(
									boundMax,
									Math.max(boundMin, Math.round(nextRaw)),
								);
								if (clamped === saved.current) return;
								saved.current = clamped;
								onCommit(clamped);
							},
							...(onPreview && numericConfig.scrub !== false
								? {
										onScrub: (nextRaw: number) => {
											const clamped = Math.min(
												boundMax,
												Math.max(boundMin, Math.round(nextRaw)),
											);
											setScrubValue(clamped);
											onPreview(clamped);
										},
										onScrubEnd: () => {
											setScrubValue(null);
											onEndPreview?.();
										},
									}
								: {}),
						}
					: undefined
			}
			thumbColor={thumbColor}
			onMove={move}
			onEnd={end}
			onStep={(dir) => {
				const next = Math.min(boundMax, Math.max(boundMin, value + dir * step));
				if (next !== value) onCommit(next);
			}}
		/>
	);
}

export function RangeSlider({
	label,
	showLabel = false,
	value,
	min,
	max,
	step,
	dragStep = step,
	accessibilityMin,
	accessibilityNow,
	formatValue,
	thumbColor = colors.textPrimary,
	onPreview,
	onEndPreview,
	onCommit,
}: {
	label: string;
	showLabel?: boolean;
	value: number;
	min: number;
	max: number;
	step: number;
	dragStep?: number;
	accessibilityMin?: number;
	accessibilityNow?: (shown: number) => number;
	formatValue: (value: number, isDraft: boolean) => string;
	thumbColor?: string;
	onPreview: (value: number) => void;
	onEndPreview: () => void;
	onCommit: (value: number) => void;
}) {
	const toAlong = (raw: number) => valueToSlider(raw, min, max);
	const fromAlong = (along: number) => sliderToValue(along, min, max, dragStep);
	const { draft, move, end } = useSliderDraft(
		toAlong(value),
		(along) => onPreview(fromAlong(along)),
		onEndPreview,
		(along) => onCommit(fromAlong(along)),
	);
	const shown = draft === null ? value : fromAlong(draft);
	return (
		<ToolSlider
			label={label}
			showLabel={showLabel}
			value={draft ?? toAlong(value)}
			min={accessibilityMin}
			now={accessibilityNow?.(shown)}
			valueText={formatValue(shown, draft !== null)}
			thumbColor={thumbColor}
			onMove={move}
			onEnd={end}
			onStep={(dir) => {
				const next = roundToStep(value + dir * step, min, max, step);
				if (next !== value) onCommit(next);
			}}
		/>
	);
}

const SLIDER_THUMB = compactControls ? 14 : 18;
const SLIDER_HIT = compactControls ? 24 : 30;
const FLAT_LINE = 4;
const GRADIENT_LINE = 6;

const styles = StyleSheet.create({
	chipChoices: {
		gap: space.sm,
	},
	dot: {
		borderWidth: StyleSheet.hairlineWidth,
	},
	eraserDot: {
		borderWidth: 1.5,
		borderColor: colors.textPrimary,
	},
	slider: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.sm,
		minHeight: compactControls ? 30 : 36,
	},
	// It grows to fill a tray, and keeps a usable width in a popover, which
	// is only as wide as its content.
	sliderBar: {
		flexGrow: 1,
		flexShrink: 1,
		minWidth: 150,
	},
	sliderBarWithField: {
		flexShrink: 1,
		minWidth: 120,
	},
	sliderBarInTray: {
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
	gradientLine: {
		height: GRADIENT_LINE,
		borderRadius: GRADIENT_LINE / 2,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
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
	},
	sliderThumbInk: {
		backgroundColor: colors.textPrimary,
	},
	sliderThumbSwatch: {
		boxShadow: thumbShadow,
	},
	// Shrinks so multi-word labels wrap in fixed-width popovers at large text sizes.
	sliderLabel: {
		flexShrink: 1,
		...typography.labelStrong,
		color: colors.textSecondary,
	},
	sliderValue: {
		...typography.label,
		flexShrink: 0,
		textAlign: "right",
		color: colors.textSecondary,
		...numerals,
	},
	// React Native Web ignores an undefined `flex`, so fix the basis explicitly.
	sliderField: {
		flexGrow: 0,
		flexShrink: 0,
		gap: 3,
		paddingHorizontal: 6,
	},
	sliderInput: {
		textAlign: "right",
	},
});
