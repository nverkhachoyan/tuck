import { type ReactNode, useEffect, useRef, useState } from "react";
import {
	BackHandler,
	Platform,
	Pressable,
	ScrollView,
	StyleSheet,
	useWindowDimensions,
	View,
	type ViewInstance,
} from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
	Easing,
	interpolate,
	type SharedValue,
	useAnimatedStyle,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { interaction } from "@/ui/interaction";
import { Text } from "@/ui/Text";
import { colors, space, typography, webTransition } from "@/ui/theme";
import { ToolGlyph } from "../controls/ToolGlyph";
import {
	DOCK_MAX_WIDTH,
	dockBottom,
	PANEL_IN,
	PANEL_OUT,
	useDockHeights,
} from "./Dock";
import { InertArea } from "./InertArea";

// Of the window, so some of the photo always shows above. The rest scrolls.
const MAX_SHARE = 0.6;
// The canvas's own easing, so the photo shrinks in step (`shownViewport.ts`).
const SETTLE = { duration: 250, easing: Easing.bezier(0.2, 0, 0, 1) };
// How long, in seconds, a released drag is carried on at its speed.
const MOMENTUM = 0.15;
// How far a drag has to go to open or close the dock, of the whole way.
const COMMIT = 0.3;

/**
 * The phone's dock with no tool open: its everyday tools (`children`) over a
 * Tools handle. Dragged up, or by its handle, it shows `sections` instead.
 */
export function ToolsDock({
	open,
	onOpenChange,
	onRise,
	sections,
	rightInset = 0,
	children,
}: {
	open: boolean;
	// Stable, or each render rebuilds the drag.
	onOpenChange: (open: boolean) => void;
	// How much taller it is open than at rest.
	onRise: (rise: number) => void;
	sections: ReactNode;
	rightInset?: number;
	children: ReactNode;
}) {
	const { height: windowHeight } = useWindowDimensions();
	const bottom = dockBottom(useSafeAreaInsets().bottom);
	const { toolRows: restHeight, handle } = useDockHeights();
	const [contentHeight, setContentHeight] = useState(0);
	const panelHeight = Math.max(
		restHeight,
		Math.min(contentHeight, windowHeight * MAX_SHARE),
	);
	const scrolls = contentHeight > panelHeight;
	const rise = panelHeight - restHeight;
	useEffect(() => onRise(rise), [onRise, rise]);

	const progress = useSharedValue(open ? 1 : 0);
	useEffect(() => {
		progress.value = withTiming(open ? 1 : 0, SETTLE);
	}, [open, progress]);

	useEffect(() => {
		if (!open || Platform.OS !== "android") return;
		const subscription = BackHandler.addEventListener(
			"hardwareBackPress",
			() => {
				onOpenChange(false);
				return true;
			},
		);
		return () => subscription.remove();
	}, [open, onOpenChange]);

	const { ref, onDrag } = useDragWithoutClick();
	const drag = { open, rise, progress, onDrag, onOpenChange };
	const panelDrag = useDockDrag({
		...drag,
		// The open list's own scroll takes the drag instead.
		enabled: !(open && scrolls),
	});
	const handleDrag = useDockDrag(drag);

	const risen = useAnimatedStyle(() => ({
		transform: [{ translateY: (1 - progress.value) * rise }],
	}));
	const restFade = useAnimatedStyle(() => ({
		opacity: interpolate(progress.value, [0, 0.4], [1, 0], "clamp"),
	}));
	const sectionsFade = useAnimatedStyle(() => ({
		opacity: interpolate(progress.value, [0.2, 0.7], [0, 1], "clamp"),
	}));

	const handleHeight = handle + bottom;
	return (
		// As tall as what shows: any taller at rest, it would take the canvas's
		// presses, and any shorter open, Android wouldn't deliver its own.
		<Animated.View
			ref={ref}
			entering={PANEL_IN}
			exiting={PANEL_OUT}
			style={[
				styles.dock,
				{ height: (open ? panelHeight : restHeight) + handleHeight },
			]}
		>
			<GestureDetector gesture={panelDrag}>
				<Animated.View
					style={[
						styles.panel,
						{ bottom: handleHeight, height: panelHeight },
						{ paddingRight: rightInset },
						risen,
					]}
				>
					<View style={styles.column}>
						{/* Each inert area is outside its fade, so the hidden one, over the
						    other, lets presses through. */}
						<InertArea inert={!open} dimmed={false} style={styles.fill}>
							<Animated.View style={[styles.fill, sectionsFade]}>
								<ScrollView
									scrollEnabled={scrolls}
									showsVerticalScrollIndicator={scrolls}
									onContentSizeChange={(_, height) => setContentHeight(height)}
									contentContainerStyle={styles.sections}
								>
									{sections}
								</ScrollView>
							</Animated.View>
						</InertArea>
						<InertArea
							inert={open}
							dimmed={false}
							style={{ ...styles.rest, height: restHeight }}
						>
							<Animated.View style={[styles.restRows, restFade]}>
								{children}
							</Animated.View>
						</InertArea>
					</View>
				</Animated.View>
			</GestureDetector>
			<GestureDetector gesture={handleDrag}>
				<View
					style={[
						styles.handleArea,
						{ height: handleHeight, paddingRight: rightInset },
					]}
				>
					<Pressable
						onPress={() => onOpenChange(!open)}
						accessibilityRole="button"
						accessibilityLabel={open ? "Close tools" : "Tools"}
						accessibilityState={{ expanded: open }}
						aria-expanded={open}
						style={styles.handle}
					>
						{(state) => {
							const { hovered, pressed } = interaction(state);
							return (
								<View
									style={[
										styles.handleLabel,
										webTransition,
										hovered && styles.handleHovered,
										pressed && styles.handlePressed,
									]}
								>
									<ToolGlyph
										icon={open ? "chevron-down" : "chevron-up"}
										size={18}
										color={colors.textPrimary}
									/>
									<Text style={styles.handleText}>
										{open ? "Close" : "Tools"}
									</Text>
								</View>
							);
						}}
					</Pressable>
				</View>
			</GestureDetector>
		</Animated.View>
	);
}

function useDockDrag({
	open,
	rise,
	progress,
	onDrag,
	onOpenChange,
	enabled = true,
}: {
	open: boolean;
	rise: number;
	progress: SharedValue<number>;
	onDrag: () => void;
	onOpenChange: (open: boolean) => void;
	enabled?: boolean;
}) {
	const start = useSharedValue(0);
	return usePanGesture({
		enabled: enabled && rise > 0,
		activeOffsetY: [-8, 8],
		onActivate: () => {
			start.value = progress.value;
			scheduleOnRN(onDrag);
		},
		onUpdate: (event) => {
			const moved = start.value - event.translationY / rise;
			progress.value = Math.min(1, Math.max(0, moved));
		},
		onDeactivate: (event) => {
			const coasted =
				start.value - (event.translationY + event.velocityY * MOMENTUM) / rise;
			const next = event.canceled
				? open
				: coasted > (open ? 1 - COMMIT : COMMIT);
			progress.value = withTiming(next ? 1 : 0, SETTLE);
			if (next !== open) scheduleOnRN(onOpenChange, next);
		},
	});
}

// On web, a mouse drag ends in a click on what it started on, which would press
// it. React Native Web passes no capture props on, so this listens itself.
function useDragWithoutClick() {
	const ref = useRef<ViewInstance>(null);
	const dragged = useRef(false);
	const [onDrag] = useState(() => () => {
		dragged.current = true;
	});
	useEffect(() => {
		if (Platform.OS !== "web") return;
		const node = ref.current as unknown as HTMLElement | null;
		const press = () => {
			dragged.current = false;
		};
		const click = (event: MouseEvent) => {
			if (dragged.current) event.stopPropagation();
		};
		node?.addEventListener("pointerdown", press, true);
		node?.addEventListener("click", click, true);
		return () => {
			node?.removeEventListener("pointerdown", press, true);
			node?.removeEventListener("click", click, true);
		};
	}, []);
	return { ref, onDrag };
}

const styles = StyleSheet.create({
	dock: {
		position: "absolute",
		left: 0,
		right: 0,
		bottom: 0,
	},
	panel: {
		position: "absolute",
		left: 0,
		right: 0,
		backgroundColor: colors.background,
	},
	column: {
		flex: 1,
		width: "100%",
		maxWidth: DOCK_MAX_WIDTH,
		alignSelf: "center",
	},
	fill: {
		flex: 1,
	},
	sections: {
		paddingTop: space.xxs,
		paddingBottom: space.xs,
		paddingHorizontal: space.xs,
	},
	rest: {
		position: "absolute",
		left: 0,
		right: 0,
		top: 0,
	},
	restRows: {
		flex: 1,
		flexDirection: "row",
	},
	// Over the panel, which slides down behind it.
	handleArea: {
		position: "absolute",
		left: 0,
		right: 0,
		bottom: 0,
		alignItems: "center",
		backgroundColor: colors.background,
	},
	handle: {
		flex: 1,
		minWidth: 120,
		alignItems: "center",
	},
	handleLabel: {
		alignItems: "center",
	},
	handleText: {
		...typography.labelStrong,
		color: colors.textPrimary,
		marginTop: -space.xxs,
	},
	handleHovered: {
		opacity: 0.7,
	},
	handlePressed: {
		opacity: 0.5,
	},
});
