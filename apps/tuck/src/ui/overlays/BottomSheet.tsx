import { createContext, type ReactNode, useRef } from "react";
import {
	Platform,
	StyleSheet,
	View,
	type ViewInstance,
	type ViewStyle,
} from "react-native";
import {
	GestureDetector,
	type PanGesture,
	usePanGesture,
} from "react-native-gesture-handler";
import Animated, {
	Easing,
	SlideInDown,
	SlideOutDown,
	useAnimatedStyle,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { IconButton } from "../controls/IconButton";
import { Surface } from "../controls/Surface";
import { Text } from "../Text";
import { colors, radii, space, typography } from "../theme";
import { useKeyboardOverlap } from "../useKeyboardOverlap";

const DECELERATE = Easing.bezier(0.2, 0, 0, 1);
const ACCELERATE = Easing.bezier(0.3, 0, 1, 1);
const SHEET_IN = SlideInDown.duration(280).easing(DECELERATE);
const SHEET_OUT = SlideOutDown.duration(200).easing(ACCELERATE);
// How long, in seconds, a released drag is carried on at its speed to see whether
// it closes the sheet.
const SWIPE_MOMENTUM = 0.15;
const SWIPE_SETTLE = { duration: 200, easing: DECELERATE };

// The column a panel's title sits in, for content that lines up under it.
export const PANEL_COLUMN = {
	width: "100%",
	maxWidth: 560,
	alignSelf: "center",
} as const;
export const PANEL_INSET = 20;

/** How much of the window's bottom the keyboard covers below the sheet's content. */
export const SheetKeyboardContext = createContext(0);

// `onClose` should be stable, or each render rebuilds the swipe. The card drags
// inside the view that slides in and out, so they don't fight over a transform.
// The slot keeps its bottom edge and pads above the keyboard, so it stays
// measurable; put text fields in a `SheetScrollView` to scroll them into view.
export function BottomSheet({
	title,
	headerBadge,
	closeLabel,
	onClose,
	children,
}: {
	title: string;
	headerBadge?: ReactNode;
	closeLabel: string;
	onClose: () => void;
	children: ReactNode;
}) {
	const { bottom } = useSafeAreaInsets();
	const slotRef = useRef<ViewInstance>(null);
	const keyboardOverlap = useKeyboardOverlap(slotRef, true);
	const drag = useSharedValue(0);
	const height = useSharedValue(0);

	const swipe = usePanGesture({
		activeOffsetY: [-8, 8],
		onUpdate: (event) => {
			drag.value = Math.max(0, event.translationY);
		},
		onDeactivate: (event) => {
			const coast = event.translationY + event.velocityY * SWIPE_MOMENTUM;
			if (!event.canceled && coast > height.value / 3) {
				drag.value = withTiming(
					Math.max(drag.value, height.value),
					SWIPE_SETTLE,
					(finished) => {
						if (finished) scheduleOnRN(onClose);
					},
				);
			} else {
				drag.value = withTiming(0, SWIPE_SETTLE);
			}
		},
	});
	const dragged = useAnimatedStyle(() => ({
		transform: [{ translateY: drag.value }],
	}));

	return (
		<Animated.View
			ref={slotRef}
			collapsable={false}
			entering={SHEET_IN}
			exiting={SHEET_OUT}
			style={[styles.sheetSlot, { paddingBottom: keyboardOverlap }]}
		>
			<Animated.View
				onLayout={(event) => {
					height.value = event.nativeEvent.layout.height;
				}}
				style={[styles.sheet, dragged]}
			>
				<Surface
					style={styles.sheetCard}
					contentStyle={[
						styles.shrink,
						{ paddingBottom: keyboardOverlap > 0 ? 0 : bottom },
					]}
				>
					<PanelHeader
						title={title}
						headerBadge={headerBadge}
						closeLabel={closeLabel}
						onClose={onClose}
						swipe={swipe}
					/>
					<SheetKeyboardContext.Provider value={keyboardOverlap}>
						{children}
					</SheetKeyboardContext.Provider>
				</Surface>
			</Animated.View>
		</Animated.View>
	);
}

export function PanelHeader({
	title,
	headerBadge,
	closeLabel,
	onClose,
	swipe,
}: {
	title: string;
	headerBadge?: ReactNode;
	closeLabel: string;
	onClose: () => void;
	swipe?: PanGesture;
}) {
	const header = (
		<View style={[styles.header, swipe && handleCursor]}>
			{swipe && (
				<View style={styles.grabberRow}>
					<View style={styles.grabber} />
				</View>
			)}
			<View style={styles.titleRow}>
				<Text style={styles.title} numberOfLines={1} accessibilityRole="header">
					{title}
				</Text>
				{headerBadge}
			</View>
			<IconButton icon="close" label={closeLabel} onPress={onClose} />
		</View>
	);
	return swipe ? (
		<GestureDetector gesture={swipe}>{header}</GestureDetector>
	) : (
		header
	);
}

const handleCursor =
	Platform.OS === "web" ? ({ cursor: "grab" } as unknown as ViewStyle) : null;

const styles = StyleSheet.create({
	shrink: {
		flexShrink: 1,
	},
	sheetSlot: {
		maxHeight: "100%",
	},
	sheet: {
		flexShrink: 1,
	},
	sheetCard: {
		flexShrink: 1,
		borderTopLeftRadius: radii.large,
		borderTopRightRadius: radii.large,
		borderBottomLeftRadius: 0,
		borderBottomRightRadius: 0,
	},
	header: {
		...PANEL_COLUMN,
		height: 52,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		paddingLeft: PANEL_INSET,
		paddingRight: 22,
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: colors.border,
	},
	// Not `left: "50%"`, which native takes of the width inside the padding.
	grabberRow: {
		position: "absolute",
		top: 6,
		left: 0,
		right: 0,
		alignItems: "center",
	},
	grabber: {
		width: 36,
		height: 5,
		borderRadius: 2.5,
		backgroundColor: colors.borderStrong,
	},
	titleRow: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
		flexShrink: 1,
		marginRight: 12,
	},
	title: {
		...typography.bodyStrong,
		color: colors.textPrimary,
		flexShrink: 1,
	},
});
