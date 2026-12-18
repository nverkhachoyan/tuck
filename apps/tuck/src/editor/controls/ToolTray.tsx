import {
	createContext,
	type ReactNode,
	useContext,
	useEffect,
	useRef,
	useState,
} from "react";
import {
	Pressable,
	ScrollView,
	type ScrollViewInstance,
	StyleSheet,
	View,
	type ViewInstance,
} from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { Text } from "@/ui/Text";
import { colors, floatingShadow, radii, typography } from "@/ui/theme";
import { useScrollFocusedIntoView } from "@/ui/useKeyboardOverlap";

const TRAY_MAX_WIDTH = 520;
const CARD_MARGIN = 10;
const TRAY_TOP_MARGIN = 12;
const MIN_TRAY_HEIGHT = 80;

// Told the open tray's height, or 0 once it closes, so the canvas fits above it.
export const TrayHeight = createContext<(height: number) => void>(() => {});

// How much of the editor stage the soft keyboard currently covers (0 on web).
export const TrayKeyboardOverlap = createContext(0);

/**
 * Where a phone tray sits vertically and how tall it may grow above the dock
 * or soft keyboard without clipping past the top of the stage.
 */
export function trayLayout({
	bottomInset,
	keyboardOverlap,
	card,
	maxHeight,
	stageHeight,
}: {
	bottomInset: number;
	keyboardOverlap: number;
	card: boolean;
	maxHeight?: number;
	stageHeight: number;
}): {
	bottom: number;
	maxHeight: number | undefined;
} {
	const baseBottom =
		keyboardOverlap > 0 ? Math.max(bottomInset, keyboardOverlap) : bottomInset;
	const bottom = baseBottom + (card ? CARD_MARGIN : 0);
	const availableHeight =
		stageHeight > 0
			? Math.max(MIN_TRAY_HEIGHT, stageHeight - bottom - TRAY_TOP_MARGIN)
			: undefined;
	if (maxHeight !== undefined) {
		return {
			bottom,
			maxHeight:
				availableHeight !== undefined
					? Math.min(maxHeight, availableHeight)
					: maxHeight,
		};
	}
	return {
		bottom,
		maxHeight: keyboardOverlap > 0 ? availableHeight : undefined,
	};
}

type TrayProps = {
	bottomInset: number;
	rightInset?: number;
	dismissLabel?: string;
	onDismiss?: () => void;
	// False lets the press reach the canvas, whose tool closes the tray afterward.
	dismissOnOutsidePress?: boolean;
	// Floats just above the dock instead of joining it.
	card?: boolean;
	onStageHeight?: (height: number) => void;
	children: ReactNode;
};

export function Tray({
	bottomInset,
	rightInset = 0,
	dismissLabel,
	onDismiss,
	dismissOnOutsidePress = true,
	card = false,
	onStageHeight,
	children,
}: TrayProps) {
	const setHeight = useContext(TrayHeight);
	const keyboardOverlap = useContext(TrayKeyboardOverlap);
	const { bottom } = trayLayout({
		bottomInset,
		keyboardOverlap,
		card,
		stageHeight: 0,
	});
	useEffect(() => () => setHeight(0), [setHeight]);
	return (
		<View
			style={styles.layer}
			onLayout={
				onStageHeight
					? (event) => onStageHeight(event.nativeEvent.layout.height)
					: undefined
			}
		>
			{/* Behind the tray, not around it: on web, a click on the tray would
			    bubble up to it and close the tray. */}
			{dismissOnOutsidePress && onDismiss && (
				<Pressable
					style={StyleSheet.absoluteFill}
					onPress={onDismiss}
					accessibilityLabel={dismissLabel}
				/>
			)}
			<View
				style={[
					styles.trayArea,
					{ bottom, paddingRight: rightInset },
					card && {
						paddingLeft: CARD_MARGIN,
						paddingRight: rightInset + CARD_MARGIN,
					},
				]}
			>
				<Animated.View
					entering={FadeIn.duration(160)}
					exiting={FadeOut.duration(100)}
					style={[styles.tray, card && styles.card]}
					onLayout={(event) =>
						setHeight(
							event.nativeEvent.layout.height + (card ? CARD_MARGIN : 0),
						)
					}
				>
					{children}
				</Animated.View>
			</View>
		</View>
	);
}

/** A tray of `ToolOption`s, which a press outside it closes. */
export function ToolOptions({
	closeLabel,
	onClose,
	maxHeight,
	children,
	...tray
}: Omit<TrayProps, "dismissLabel" | "onDismiss" | "onStageHeight"> & {
	closeLabel: string;
	onClose: () => void;
	maxHeight?: number;
}) {
	const keyboardOverlap = useContext(TrayKeyboardOverlap);
	const [stageHeight, setStageHeight] = useState(0);
	const scrollRef = useRef<ScrollViewInstance>(null);
	const contentRef = useRef<ViewInstance>(null);
	const scrollFocus = useScrollFocusedIntoView(
		scrollRef,
		contentRef,
		keyboardOverlap,
	);
	const { maxHeight: effectiveMaxHeight } = trayLayout({
		bottomInset: tray.bottomInset,
		keyboardOverlap,
		card: Boolean(tray.card),
		maxHeight,
		stageHeight,
	});
	const options = [styles.options, tray.card && styles.cardOptions];
	return (
		<Tray
			{...tray}
			dismissLabel={closeLabel}
			onDismiss={onClose}
			onStageHeight={setStageHeight}
		>
			{/* Always a ScrollView so clamping height when the keyboard opens
			    never remounts children and drops focus from the active field. */}
			<ScrollView
				ref={scrollRef}
				style={
					effectiveMaxHeight !== undefined
						? [styles.scroll, { maxHeight: effectiveMaxHeight }]
						: styles.scroll
				}
				scrollEnabled={effectiveMaxHeight !== undefined}
				showsVerticalScrollIndicator={false}
				keyboardShouldPersistTaps="handled"
				bounces={false}
				onScroll={scrollFocus.onScroll}
				scrollEventThrottle={16}
				onLayout={scrollFocus.onLayout}
			>
				{/* Padding stays inside the scroll view, which clips, so rows that
				    bleed into it (`ToolChoices`, swatches) keep their rings. */}
				<View ref={contentRef} style={options}>
					{children}
				</View>
			</ScrollView>
		</Tray>
	);
}

export function ToolOption({
	label,
	children,
}: {
	label: string;
	children: ReactNode;
}) {
	return (
		<View style={styles.option}>
			<Text style={styles.optionLabel}>{label}</Text>
			{children}
		</View>
	);
}

export function ToolChoices({
	nowrap = false,
	spread = false,
	children,
}: {
	nowrap?: boolean;
	// Fills the width, the first and last choices at its ends.
	spread?: boolean;
	children: ReactNode;
}) {
	return (
		<View
			style={[
				styles.choices,
				nowrap && styles.choicesNowrap,
				spread && styles.choicesSpread,
			]}
		>
			{children}
		</View>
	);
}

const styles = StyleSheet.create({
	// Plain views pass touches through where there's no tray; Reanimated's
	// animated view would drop `box-none` on web.
	layer: {
		...StyleSheet.absoluteFill,
		pointerEvents: "box-none",
	},
	trayArea: {
		position: "absolute",
		left: 0,
		right: 0,
		alignItems: "center",
		pointerEvents: "box-none",
	},
	tray: {
		width: "100%",
		maxWidth: TRAY_MAX_WIDTH,
		borderTopLeftRadius: radii.large,
		borderTopRightRadius: radii.large,
		borderWidth: StyleSheet.hairlineWidth,
		borderBottomWidth: 0,
		borderColor: colors.border,
		backgroundColor: colors.surface,
	},
	card: {
		maxWidth: TRAY_MAX_WIDTH - 2 * CARD_MARGIN,
		borderRadius: radii.medium,
		borderTopLeftRadius: radii.medium,
		borderTopRightRadius: radii.medium,
		borderCurve: "continuous",
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
		boxShadow: floatingShadow,
	},
	scroll: {
		flexGrow: 0,
	},
	options: {
		gap: 6,
		paddingHorizontal: 20,
		paddingTop: 12,
		paddingBottom: 10,
	},
	cardOptions: {
		paddingHorizontal: 14,
		paddingTop: 8,
	},
	option: {
		gap: 2,
	},
	optionLabel: {
		...typography.labelStrong,
		color: colors.textSecondary,
	},
	choices: {
		flexDirection: "row",
		flexWrap: "wrap",
		// As the swatches do, so the rows' first choices line up.
		marginHorizontal: -9,
	},
	choicesNowrap: {
		flexWrap: "nowrap",
		marginHorizontal: 0,
	},
	choicesSpread: {
		justifyContent: "space-between",
	},
});
