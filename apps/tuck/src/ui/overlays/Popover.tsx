import {
	type ReactNode,
	type RefObject,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import {
	Platform,
	Pressable,
	ScrollView,
	type ScrollViewInstance,
	StyleSheet,
	useWindowDimensions,
	View,
	type ViewInstance,
} from "react-native";
import Animated, {
	Easing,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { finishTypingNumber } from "../controls/NumberField";
import { colors, floatingShadow, radii, space } from "../theme";
import {
	useKeyboardOverlap,
	useScrollFocusedIntoView,
} from "../useKeyboardOverlap";
import { Modal } from "./Modal";
import {
	type PopoverPlacement,
	type PopoverRect,
	placePopover,
	popoverMaxHeight,
} from "./popoverPlacement";

export type PopoverPadding = "default" | "compact" | "none";

export type PopoverProps = {
	anchor: RefObject<ViewInstance | null>;
	open: boolean;
	onClose: () => void;
	label: string;
	placement?: PopoverPlacement;
	padding?: PopoverPadding;
	restoreFocus?: () => void;
	onDismiss?: () => void;
	children: ReactNode;
};

const DECELERATE = Easing.bezier(0.2, 0, 0, 1);
const ENTRANCE_MS = 160;

export function Popover({
	anchor,
	open,
	onClose,
	label,
	placement = "below",
	padding = "default",
	restoreFocus,
	onDismiss,
	children,
}: PopoverProps) {
	useDismissElsewhere(open, onDismiss);
	return (
		<Modal
			transparent
			visible={open}
			animationType="none"
			onRequestClose={onClose}
			onDismiss={onDismiss}
			statusBarTranslucent
		>
			{open && (
				<PopoverFrame
					open={open}
					anchor={anchor}
					label={label}
					onClose={onClose}
					placement={placement}
					padding={padding}
					restoreFocus={restoreFocus}
				>
					{children}
				</PopoverFrame>
			)}
		</Modal>
	);
}

// Android's Modal has no `onDismiss`, so it's called as `open` turns false.
function useDismissElsewhere(open: boolean, onDismiss?: () => void) {
	const wasOpen = useRef(open);
	useEffect(() => {
		if (wasOpen.current && !open && Platform.OS !== "ios") onDismiss?.();
		wasOpen.current = open;
	}, [open, onDismiss]);
}

function PopoverFrame({
	open,
	anchor,
	label,
	onClose,
	placement,
	padding,
	restoreFocus,
	children,
}: {
	open: boolean;
	anchor: RefObject<ViewInstance | null>;
	label: string;
	onClose: () => void;
	placement: PopoverPlacement;
	padding: PopoverPadding;
	restoreFocus?: () => void;
	children: ReactNode;
}) {
	const windowSize = useWindowDimensions();
	const { top: safeTop } = useSafeAreaInsets();
	const frameRef = useRef<ViewInstance>(null);
	const scrollRef = useRef<ScrollViewInstance>(null);
	const contentRef = useRef<ViewInstance>(null);
	const [frameSize, setFrameSize] = useState<{
		width: number;
		height: number;
	} | null>(null);
	const keyboardOverlap = useKeyboardOverlap(frameRef, open);
	const scrollFocus = useScrollFocusedIntoView(
		scrollRef,
		contentRef,
		keyboardOverlap,
	);
	const [anchorRect, setAnchorRect] = useState<PopoverRect | null>(null);
	const [cardSize, setCardSize] = useState<{ width: number; height: number }>();
	useLayoutEffect(() => {
		anchor.current?.measureInWindow((x, y, width, height) => {
			setAnchorRect({ x, y, width, height });
		});
	}, [anchor]);

	const restoreRef = useRef(restoreFocus);
	restoreRef.current = restoreFocus;
	useEffect(() => {
		return () => restoreRef.current?.();
	}, []);

	const viewport = frameSize ?? windowSize;
	const insets = { top: safeTop, bottom: keyboardOverlap };
	const cardPadding =
		padding === "none" ? 0 : padding === "compact" ? space.xxs : space.sm;
	const scrollMaxHeight =
		keyboardOverlap > 0
			? Math.max(
					48,
					popoverMaxHeight(viewport.height, insets) - cardPadding * 2 - 2,
				)
			: undefined;

	const position =
		anchorRect && cardSize
			? placePopover(anchorRect, cardSize, viewport, placement, insets)
			: undefined;

	const reduceMotion = useReducedMotion();
	const progress = useSharedValue(reduceMotion ? 1 : 0);
	useEffect(() => {
		if (position) {
			progress.value = reduceMotion
				? 1
				: withTiming(1, { duration: ENTRANCE_MS, easing: DECELERATE });
		}
	}, [position, reduceMotion, progress]);

	const animatedStyle = useAnimatedStyle(() => {
		if (!position) return {};
		const p = progress.value;
		const isAbove = anchorRect
			? position.top < anchorRect.y
			: placement === "above";
		const isBeside = placement === "beside";
		return {
			opacity: p,
			transform: [
				isBeside
					? { translateX: (1 - p) * -4 }
					: { translateY: (1 - p) * (isAbove ? 4 : -4) },
			],
		};
	});

	return (
		<View
			ref={frameRef}
			style={styles.frame}
			onTouchStart={finishTypingNumber}
			onLayout={(event) => {
				const { width, height } = event.nativeEvent.layout;
				setFrameSize((size) =>
					size?.width === width && size.height === height
						? size
						: { width, height },
				);
			}}
		>
			{/* Behind the card, not around it, so a press on the card doesn't close it. */}
			<Pressable
				style={StyleSheet.absoluteFill}
				onPress={onClose}
				accessible={false}
			/>
			<Animated.View
				onLayout={(event) => {
					const { width, height } = event.nativeEvent.layout;
					setCardSize((size) =>
						size?.width === width && size.height === height
							? size
							: { width, height },
					);
				}}
				accessibilityViewIsModal
				accessibilityLabel={label}
				role="dialog"
				style={[
					styles.card,
					padding === "compact" && styles.cardCompact,
					padding === "none" && styles.cardFlush,
					position ?? styles.measuring,
					position ? animatedStyle : null,
				]}
			>
				<ScrollView
					ref={scrollRef}
					style={
						scrollMaxHeight !== undefined
							? [styles.scroll, { maxHeight: scrollMaxHeight }]
							: styles.scroll
					}
					scrollEnabled={scrollMaxHeight !== undefined}
					showsVerticalScrollIndicator={false}
					keyboardShouldPersistTaps="handled"
					bounces={false}
					onScroll={scrollFocus.onScroll}
					scrollEventThrottle={16}
					onLayout={scrollFocus.onLayout}
				>
					<View ref={contentRef}>{children}</View>
				</ScrollView>
			</Animated.View>
		</View>
	);
}

const styles = StyleSheet.create({
	frame: {
		flex: 1,
	},
	card: {
		position: "absolute",
		maxWidth: "100%",
		padding: space.sm,
		borderRadius: radii.medium,
		borderCurve: "continuous",
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
		backgroundColor: colors.surface,
		boxShadow: floatingShadow,
	},
	scroll: {
		flexGrow: 0,
	},
	cardCompact: {
		padding: space.xxs,
	},
	cardFlush: {
		padding: 0,
	},
	// Measured once drawn, still invisible, then placed.
	measuring: {
		opacity: 0,
	},
});
