import { useState } from "react";
import { StyleSheet } from "react-native";
import Animated, {
	useAnimatedReaction,
	useAnimatedStyle,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Surface } from "@/ui/controls/Surface";
import { Text } from "@/ui/Text";
import { colors, radii, space, typography } from "@/ui/theme";
import type { Size } from "../document/geometry";
import type { LiveBrushSize } from "./input/useBrushSizing";
import type { ShownViewport } from "./viewport/shownViewport";

const READOUT_WIDTH = 160;
const READOUT_HEIGHT = 28;

/** The size under the brush while a drag changes it, with its opacity if it has one. */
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
			const size = `${Math.max(1, Math.round(live.share.value * shortSide))} px`;
			const opacity = live.opacity.value;
			return opacity !== null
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
				<Surface
					elevation="subtle"
					style={styles.readoutPill}
					contentStyle={styles.readoutText}
				>
					<Text style={styles.readoutLabel}>{text}</Text>
				</Surface>
			)}
		</Animated.View>
	);
}

const styles = StyleSheet.create({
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
