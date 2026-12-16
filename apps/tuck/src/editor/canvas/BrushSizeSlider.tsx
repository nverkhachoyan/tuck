import { useState } from "react";
import { Platform, StyleSheet, View, type ViewProps } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
	FadeIn,
	FadeOut,
	useAnimatedReaction,
	useAnimatedStyle,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { colorThumbStyles } from "@/ui/color/ColorSliderBar";
import {
	STEP_ACTIONS,
	stepOf,
	type WebKeyDownEvent,
} from "@/ui/controls/Slider";
import { Surface } from "@/ui/controls/Surface";
import { Text } from "@/ui/Text";
import { colors, radii, space, typography } from "@/ui/theme";
import type { Point, Size } from "../document/geometry";
import { alongOfSize, type BrushSizing, slidSize } from "./input/brushSizing";
import type { LiveBrushSize } from "./input/useBrushSizing";
import type { LiveStroke } from "./strokes/strokeTypes";
import type { ShownViewport } from "./viewport/shownViewport";

const WIDTH = 40;
const THUMB = 24;
// From the pill's end to the thumb's center at the end of its travel.
const END_INSET = WIDTH / 2;
const TRACK_WIDE = 16;
const TRACK_NARROW = 4;
// Around the thumb, where a touch holds it rather than moving it there.
const GRAB = THUMB / 2 + 8;

const READOUT_WIDTH = 160;
const READOUT_HEIGHT = 28;

const pixels = (share: number, shortSide: number) => {
	"worklet";
	return Math.max(1, Math.round(share * shortSide));
};

/** The brush's size on the canvas's left edge, for touch. */
export function BrushSizeSlider({
	sizing,
	live,
	stroke,
	thumbColor,
	brushAt,
	left,
	top,
	height,
}: {
	sizing: BrushSizing;
	live: LiveBrushSize;
	stroke: LiveStroke | null;
	thumbColor: string;
	// Where the brush is shown during a drag, in screen points.
	brushAt: Point;
	left: number;
	top: number;
	height: number;
}) {
	const { range, shortSide, share, onStep } = sizing;
	const travel = height - 2 * END_INSET;
	const held = useSharedValue(false);
	const fromShare = useSharedValue(0);
	// What a hold off the thumb's center adds.
	const offset = useSharedValue(0);

	const slide = (y: number) => {
		"worklet";
		const along = 1 - (y - END_INSET) / travel;
		live.set(
			slidSize(range, fromShare.value, along + offset.value),
			live.opacity.value,
		);
	};
	const release = (canceled: boolean) => {
		"worklet";
		if (!held.value) return;
		held.value = false;
		live.end(canceled);
	};
	const gesture = usePanGesture({
		minDistance: 0,
		hitSlop: space.xs,
		onTouchesDown: (event) => {
			if (event.numberOfTouches > 1) release(true);
		},
		onBegin: (event) => {
			if (event.numberOfPointers > 1) return;
			held.value = true;
			fromShare.value = live.share.value;
			const along = alongOfSize(range, live.share.value);
			const touched = 1 - (event.y - END_INSET) / travel;
			const onThumb = Math.abs(along - touched) * travel <= GRAB;
			offset.value = onThumb ? along - touched : 0;
			live.begin(brushAt.x, brushAt.y, false);
			if (!onThumb) slide(event.y);
		},
		onUpdate: (event) => {
			if (held.value) slide(event.y);
		},
		// iOS activates a pan only once it moves, so a tap ends here as canceled.
		onFinalize: () => release(false),
	});

	const strokeId = stroke?.id ?? null;
	const strokePoints = stroke?.points ?? null;
	const landedId = stroke?.landedId ?? 0;
	const fade = useAnimatedStyle(() => {
		const drawing =
			strokeId !== null &&
			strokePoints !== null &&
			strokeId.value > landedId &&
			strokePoints.value.length > 0;
		return {
			opacity: withTiming(drawing ? 0 : 1, { duration: drawing ? 80 : 160 }),
		};
	}, [strokeId, strokePoints, landedId]);
	const thumb = useAnimatedStyle(
		() => ({
			top: END_INSET + (1 - alongOfSize(range, live.share.value)) * travel,
		}),
		[live, range, travel],
	);

	const handleKeyDown = (event: WebKeyDownEvent) => {
		const { key } = event.nativeEvent;
		if (key === "ArrowUp" || key === "ArrowRight") onStep(1);
		else if (key === "ArrowDown" || key === "ArrowLeft") onStep(-1);
		else return;
		event.preventDefault();
		event.stopPropagation();
	};
	const webProps =
		Platform.OS === "web"
			? ({
					focusable: true,
					onKeyDown: handleKeyDown,
					"aria-orientation": "vertical",
				} as unknown as ViewProps)
			: undefined;

	return (
		<Animated.View
			entering={FadeIn.duration(160)}
			exiting={FadeOut.duration(100)}
			style={[styles.place, { left, top }]}
		>
			<Animated.View style={fade}>
				<GestureDetector gesture={gesture}>
					<View
						accessible
						accessibilityRole="adjustable"
						accessibilityLabel="Brush size"
						aria-valuemin={0}
						aria-valuemax={100}
						aria-valuenow={Math.round(alongOfSize(range, share) * 100)}
						aria-valuetext={`${pixels(share, shortSide)} px`}
						accessibilityActions={STEP_ACTIONS}
						onAccessibilityAction={(event) => onStep(stepOf(event))}
						{...webProps}
						style={{ width: WIDTH, height }}
					>
						<Surface style={[styles.pill, { height }]}>
							<View style={styles.track}>
								<View style={styles.trackTop} />
								<View style={[styles.trackTaper, { borderTopWidth: travel }]} />
								<View style={styles.trackBottom} />
							</View>
							<Animated.View
								style={[
									colorThumbStyles.thumb,
									styles.thumb,
									{ backgroundColor: thumbColor },
									thumb,
								]}
							/>
						</Surface>
					</View>
				</GestureDetector>
			</Animated.View>
		</Animated.View>
	);
}

/** The size under the brush while a drag changes it, with its opacity if that changes too. */
export function BrushSizeReadout({
	live,
	shortSide,
	shown,
	area,
}: {
	live: LiveBrushSize;
	shortSide: number;
	shown: ShownViewport;
	// What nothing covers of the canvas, from its top left.
	area: Size;
}) {
	const [text, setText] = useState("");
	useAnimatedReaction(
		() => {
			if (!live.active.value) return null;
			const size = `${pixels(live.share.value, shortSide)} px`;
			const opacity = live.opacity.value;
			return live.setsOpacity.value && opacity !== null
				? `${size} · ${Math.round(opacity * 100)}%`
				: size;
		},
		(now, before) => {
			if (now !== null && now !== before) scheduleOnRN(setText, now);
		},
		[live, shortSide],
	);
	const { width, height } = area;
	const place = useAnimatedStyle(() => {
		const radius = (live.share.value * shortSide * shown.scale.value) / 2;
		return {
			opacity: live.active.value ? 1 : 0,
			transform: [
				{
					translateX: Math.max(
						0,
						Math.min(width - READOUT_WIDTH, live.x.value - READOUT_WIDTH / 2),
					),
				},
				{
					translateY: Math.min(
						height - READOUT_HEIGHT - space.sm,
						live.y.value + radius + space.sm,
					),
				},
			],
		};
	}, [live, shortSide, shown, width, height]);
	return (
		<Animated.View
			aria-hidden
			importantForAccessibility="no-hide-descendants"
			accessibilityElementsHidden
			style={[styles.readout, place]}
		>
			{text !== "" && (
				<Surface style={styles.readoutPill} contentStyle={styles.readoutText}>
					<Text style={styles.readoutLabel}>{text}</Text>
				</Surface>
			)}
		</Animated.View>
	);
}

const styles = StyleSheet.create({
	place: {
		position: "absolute",
	},
	pill: {
		width: WIDTH,
		borderRadius: WIDTH / 2,
	},
	track: {
		position: "absolute",
		top: END_INSET,
		left: 0,
		right: 0,
		alignItems: "center",
	},
	trackTop: {
		position: "absolute",
		top: -TRACK_WIDE / 2,
		width: TRACK_WIDE,
		height: TRACK_WIDE,
		borderRadius: TRACK_WIDE / 2,
		backgroundColor: colors.borderStrong,
	},
	// A top border between clear side borders is drawn as a taper.
	trackTaper: {
		width: TRACK_WIDE,
		height: 0,
		borderTopColor: colors.borderStrong,
		borderLeftWidth: (TRACK_WIDE - TRACK_NARROW) / 2,
		borderLeftColor: "transparent",
		borderRightWidth: (TRACK_WIDE - TRACK_NARROW) / 2,
		borderRightColor: "transparent",
	},
	trackBottom: {
		width: TRACK_NARROW,
		height: TRACK_NARROW,
		marginTop: -TRACK_NARROW / 2,
		borderRadius: TRACK_NARROW / 2,
		backgroundColor: colors.borderStrong,
	},
	thumb: {
		left: "50%",
	},
	readout: {
		position: "absolute",
		top: 0,
		left: 0,
		width: READOUT_WIDTH,
		alignItems: "center",
		pointerEvents: "none",
	},
	readoutPill: {
		borderRadius: radii.small,
	},
	readoutText: {
		height: READOUT_HEIGHT,
		justifyContent: "center",
		paddingHorizontal: 9,
	},
	readoutLabel: {
		...typography.numeral,
		color: colors.textPrimary,
	},
});
