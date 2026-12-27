import { useCallback, useEffect, useState } from "react";
import {
	ActivityIndicator,
	type LayoutChangeEvent,
	StyleSheet,
	View,
	type ViewStyle,
} from "react-native";
import Animated, {
	Easing,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { Text } from "../Text";
import { colors, radii, space, subtleShadow, typography } from "../theme";
import { Announcement } from "./Announcement";
import { clampNoticeBottom, type NoticeInset } from "./Toast";

const RISE = { duration: 160, easing: Easing.out(Easing.cubic) };
const MIN_BANNER_HEIGHT = 44;
// How long work runs before `detail` shows, to say it isn't stuck.
const SLOW_MS = 1800;

// `delayMs` waits before showing or announcing it, so quick work doesn't flash.
export function BusyBanner({
	message,
	detail,
	delayMs = 0,
	inset,
}: {
	message: string;
	detail?: string;
	delayMs?: number;
	inset: NoticeInset;
}) {
	return (
		<TimedBusyBanner
			key={message}
			message={message}
			detail={detail}
			delayMs={delayMs}
			inset={inset}
		/>
	);
}

function TimedBusyBanner({
	message,
	detail,
	delayMs,
	inset,
}: {
	message: string;
	detail?: string;
	delayMs: number;
	inset: NoticeInset;
}) {
	const [visible, setVisible] = useState(delayMs <= 0);
	const [showDetail, setShowDetail] = useState(false);

	useEffect(() => {
		if (delayMs <= 0) {
			setVisible(true);
			return;
		}
		setVisible(false);
		const timer = setTimeout(() => setVisible(true), delayMs);
		return () => clearTimeout(timer);
	}, [delayMs]);

	useEffect(() => {
		setShowDetail(false);
		if (!visible || !detail) return;
		const timer = setTimeout(() => setShowDetail(true), SLOW_MS);
		return () => clearTimeout(timer);
	}, [visible, detail]);

	if (!visible) return null;
	return (
		<BusyBannerView
			message={message}
			detail={showDetail ? detail : undefined}
			inset={inset}
		/>
	);
}

function BusyBannerView({
	message,
	detail,
	inset,
}: {
	message: string;
	detail?: string;
	inset: NoticeInset;
}) {
	const reduceMotion = useReducedMotion();
	const [measuredHeight, setMeasuredHeight] = useState(MIN_BANNER_HEIGHT);
	const progress = useSharedValue(reduceMotion ? 1 : 0);
	useEffect(() => {
		progress.value = withTiming(1, RISE);
	}, [progress]);
	const appear = useAnimatedStyle(() => ({
		opacity: progress.value,
		transform: [{ translateY: (1 - progress.value) * 6 }],
	}));
	const handleLayout = useCallback((event: LayoutChangeEvent) => {
		const next = Math.ceil(event.nativeEvent.layout.height);
		if (next > 0) setMeasuredHeight((prev) => (prev === next ? prev : next));
	}, []);
	const areaInset: Pick<ViewStyle, "left" | "right" | "bottom"> = {
		left: inset.left,
		right: inset.right,
		bottom:
			typeof inset.bottom === "number"
				? clampNoticeBottom({
						bottom: inset.bottom,
						overlayHeight: measuredHeight,
						availableHeight: inset.availableHeight,
					})
				: inset.bottom,
	};
	return (
		<View style={[styles.area, areaInset]}>
			<Announcement message={message} />
			<Animated.View
				onLayout={handleLayout}
				accessibilityRole="progressbar"
				accessibilityLabel={detail ? `${message} ${detail}` : message}
				style={[styles.banner, appear]}
			>
				<ActivityIndicator size="small" color={colors.textPrimary} />
				<View style={styles.copy}>
					<Text style={styles.message} numberOfLines={1}>
						{message}
					</Text>
					{detail && <Text style={styles.detail}>{detail}</Text>}
				</View>
			</Animated.View>
		</View>
	);
}

const styles = StyleSheet.create({
	// Kept on a plain View because Reanimated drops `pointerEvents: "none"` on web.
	area: {
		position: "absolute",
		alignItems: "center",
		paddingHorizontal: space.md,
		pointerEvents: "none",
	},
	banner: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.sm,
		minHeight: 44,
		maxWidth: 420,
		paddingHorizontal: space.md,
		paddingVertical: 10,
		borderRadius: radii.medium,
		borderCurve: "continuous",
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
		backgroundColor: colors.surface,
		boxShadow: subtleShadow,
	},
	copy: {
		flexShrink: 1,
		gap: 2,
	},
	message: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	detail: {
		...typography.caption,
		color: colors.textSecondary,
	},
});
