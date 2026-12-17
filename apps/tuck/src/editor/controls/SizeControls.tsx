import { type ReactNode, useEffect, useRef, useState } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import { NumberField } from "@/ui/controls/NumberField";
import { RingChoice } from "@/ui/controls/RingChoice";
import { Slider } from "@/ui/controls/Slider";
import { Text } from "@/ui/Text";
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

const FIELD_WIDTH = 72;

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
	// A slider taken away mid-drag never ends it.
	useEffect(() => endPreview, [endPreview]);
	return {
		draft,
		move: (along: number) => {
			if (latest.current === null) start.current = at;
			latest.current = along;
			setDraft(along);
			preview(along);
		},
		end: () => {
			const along = latest.current;
			latest.current = null;
			setDraft(null);
			if (along !== null && along !== start.current) commit(along);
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
	const clamped = Math.min(1, Math.max(0, value));
	const hasGradient = Boolean(track);
	return (
		<View style={styles.slider}>
			{showLabel && <Text style={styles.sliderLabel}>{label}</Text>}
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
					style={[styles.sliderField, showLabel && styles.sliderFieldInTray]}
					inputStyle={styles.sliderInput}
				/>
			) : (
				<Text
					style={[styles.sliderValue, showLabel && styles.sliderValueInTray]}
				>
					{valueText}
				</Text>
			)}
		</View>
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
		minWidth: 150,
	},
	sliderBarWithField: {
		flexShrink: 1,
		minWidth: 120,
	},
	sliderBarInTray: {
		flexShrink: 1,
		minWidth: 110,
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
	// The same for every slider, so their tracks line up.
	sliderLabel: {
		minWidth: 50,
		...typography.labelStrong,
		color: colors.textSecondary,
	},
	sliderValue: {
		...typography.label,
		minWidth: 44,
		textAlign: "right",
		color: colors.textSecondary,
		...numerals,
	},
	sliderValueInTray: {
		minWidth: FIELD_WIDTH,
	},
	sliderField: {
		flex: undefined,
		width: FIELD_WIDTH,
		gap: 3,
		paddingHorizontal: 6,
	},
	// React Native Web ignores an undefined `flex`, so the field would grow.
	sliderFieldInTray: {
		flexGrow: 0,
		flexShrink: 0,
		flexBasis: FIELD_WIDTH,
	},
	sliderInput: {
		textAlign: "right",
	},
});
