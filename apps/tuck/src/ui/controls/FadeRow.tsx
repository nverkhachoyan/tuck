import Ionicons from "@expo/vector-icons/Ionicons";
import {
	Children,
	createContext,
	isValidElement,
	type ReactNode,
	useContext,
	useEffect,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	Platform,
	Pressable,
	ScrollView,
	type StyleProp,
	StyleSheet,
	View,
	type ViewStyle,
} from "react-native";
import { fadeTo } from "../color/gradient";
import { colors } from "../theme";
import {
	CHEVRON_WIDTH,
	chevronTarget,
	fadeCut,
	fadeCutLeft,
	type ItemBox,
	isCovered,
	leafEdges,
	optionEdges,
	rowWindow,
} from "./rowFade";
import { useRowScroll } from "./useRowScroll";

const FADE_WIDTH = 32;

// Each position is relative to a group or a parent item; `rowFade` adds them up
// into the row's coordinates.
type RowMetricsApi = {
	reportGroup: (id: string, x: number) => void;
	reportItem: (id: string, parent: string, x: number, width: number) => void;
	forgetGroup: (id: string) => void;
	forgetItem: (id: string) => void;
	chooseItem: (id: string) => void;
	unchooseItem: (id: string) => void;
	focusItem: (id: string) => void;
};

const RowMetrics = createContext<RowMetricsApi | null>(null);
const RowParent = createContext<string | null>(null);
// Its own context, so options render only when what's covered changes.
const RowCovered = createContext<ReadonlySet<string>>(new Set());

function near(a: number, b: number) {
	return Math.abs(a - b) < 0.5;
}

// Reports its box relative to `RowParent`. Options can nest, as in a segmented
// control, and the fade stops only at the innermost ones. The row keeps the
// `chosen` one in view.
export function MeasuredItem({
	chosen = false,
	children,
}: {
	chosen?: boolean;
	children: ReactNode;
}) {
	const metrics = useContext(RowMetrics);
	const parent = useContext(RowParent);
	const id = useId();
	const covered = useContext(RowCovered).has(id);
	useEffect(() => () => metrics?.forgetItem(id), [metrics, id]);
	useLayoutEffect(() => {
		// An `Unmeasured` control's choice isn't the row's.
		if (!chosen || !parent) return;
		metrics?.chooseItem(id);
		return () => metrics?.unchooseItem(id);
	}, [metrics, id, parent, chosen]);
	return (
		<RowParent.Provider value={id}>
			<View
				collapsable={false}
				style={[styles.item, covered && styles.covered]}
				onLayout={(event) => {
					if (!parent) return;
					const { x, width } = event.nativeEvent.layout;
					metrics?.reportItem(id, parent, x, width);
				}}
				{...(Platform.OS === "web"
					? { onFocus: () => metrics?.focusItem(id) }
					: null)}
			>
				{children}
			</View>
		</RowParent.Provider>
	);
}

export function FadeGroup({
	style,
	chosenKey,
	children,
}: {
	style: StyleProp<ViewStyle>;
	// The `key` of the chosen child.
	chosenKey?: string | null;
	children: ReactNode;
}) {
	const metrics = useContext(RowMetrics);
	const measured = useContext(RowParent) != null;
	const groupId = useId();
	const items = Children.toArray(children);
	useEffect(() => () => metrics?.forgetGroup(groupId), [metrics, groupId]);
	if (items.length === 0) return null;
	return (
		<RowParent.Provider value={measured ? groupId : null}>
			<View
				style={style}
				onLayout={(event) => {
					if (measured) {
						metrics?.reportGroup(groupId, event.nativeEvent.layout.x);
					}
				}}
			>
				{items.map((item) => {
					const key = isValidElement(item) ? item.key : null;
					return (
						<MeasuredItem
							key={key ?? "item"}
							// `Children.toArray` puts a `$` before a child's own key.
							chosen={chosenKey != null && !!key?.endsWith(`$${chosenKey}`)}
						>
							{item}
						</MeasuredItem>
					);
				})}
			</View>
		</RowParent.Provider>
	);
}

// For controls inside a `FadeRow` that aren't its options, such as a popover's.
export function Unmeasured({ children }: { children: ReactNode }) {
	return <RowParent.Provider value={null}>{children}</RowParent.Provider>;
}

// Hidden from screen readers and the tab order: the options it scrolls to are
// reachable there already.
function RowChevron({
	side,
	color,
	onPress,
}: {
	side: "start" | "end";
	color: string;
	onPress: () => void;
}) {
	return (
		<Pressable
			testID={`rowChevron-${side}`}
			onPress={onPress}
			accessible={false}
			focusable={false}
			tabIndex={-1}
			aria-hidden
			accessibilityElementsHidden
			importantForAccessibility="no-hide-descendants"
			// A mouse press would otherwise take focus from a text being typed.
			{...(Platform.OS === "web"
				? { onMouseDown: (event: MouseEvent) => event.preventDefault() }
				: null)}
			style={[
				styles.chevron,
				side === "start" ? styles.chevronStart : styles.chevronEnd,
				{ backgroundColor: color },
			]}
		>
			<Ionicons
				name={side === "start" ? "chevron-back" : "chevron-forward"}
				size={16}
				color={colors.textSecondary}
			/>
		</Pressable>
	);
}

// Shows a chevron at each end with more to scroll to. Its fades end between
// measured options rather than across a label; with none measured, the right
// edge fades while more is past it.
export function FadeRow({
	style,
	contentStyle,
	fadeColor = colors.background,
	contentKey,
	children,
}: {
	style?: StyleProp<ViewStyle>;
	contentStyle?: StyleProp<ViewStyle>;
	// Background color the edge fade blends into; defaults to `colors.background`.
	fadeColor?: string;
	// A change to it is new contents, which start from their beginning.
	contentKey?: string;
	children: ReactNode;
}) {
	const rowId = useId();
	const [width, setWidth] = useState(0);
	const [contentWidth, setContentWidth] = useState(0);
	const [groups, setGroups] = useState<Record<string, number>>(() => ({
		[rowId]: 0,
	}));
	const [items, setItems] = useState<Record<string, ItemBox>>({});
	const [chosenId, setChosenId] = useState<string | null>(null);
	const edges = optionEdges(groups, items);
	const leaves = leafEdges([...edges.values()]);
	const { scrollRef, offset, onScroll, page, showFocused } = useRowScroll(
		{ width, contentWidth, edges, leaves },
		chosenId,
		contentKey,
	);
	const focusRef = useRef<(id: string) => void>(() => {});
	focusRef.current = (id) => {
		// A box around smaller options leaves it to the focused one.
		if (Object.values(items).some((item) => item.parent === id)) return;
		showFocused(id);
	};
	const metrics = useMemo<RowMetricsApi>(
		() => ({
			reportGroup(id, x) {
				setGroups((prev) =>
					near(prev[id] ?? Number.NaN, x) ? prev : { ...prev, [id]: x },
				);
			},
			reportItem(id, parent, x, width) {
				if (width <= 0) return;
				setItems((prev) => {
					const current = prev[id];
					if (
						current &&
						current.parent === parent &&
						near(current.x, x) &&
						near(current.width, width)
					) {
						return prev;
					}
					return { ...prev, [id]: { parent, x, width } };
				});
			},
			forgetGroup(id) {
				setGroups((prev) => {
					if (!(id in prev)) return prev;
					const next = { ...prev };
					delete next[id];
					return next;
				});
			},
			forgetItem(id) {
				setItems((prev) => {
					if (!(id in prev)) return prev;
					const next = { ...prev };
					delete next[id];
					return next;
				});
			},
			chooseItem: setChosenId,
			unchooseItem(id) {
				setChosenId((prev) => (prev === id ? null : prev));
			},
			focusItem: (id) => focusRef.current(id),
		}),
		[],
	);
	const view = { offset, width, contentWidth };
	const clear = rowWindow(leaves, view);
	const coveredIds = [...edges]
		.filter(([, edge]) => leaves.includes(edge) && isCovered(edge, clear))
		.map(([id]) => id)
		.join(" ");
	const covered = useMemo(() => new Set(coveredIds.split(" ")), [coveredIds]);
	const cut = fadeCut(leaves, clear.end, clear.start);
	const cutLeft = fadeCutLeft(leaves, clear.start, clear.end);
	const customFade = fadeColor !== colors.background;
	const fadeRightStyle = customFade ? fadeTo("right", fadeColor) : undefined;
	const fadeLeftStyle = customFade ? fadeTo("left", fadeColor) : undefined;
	const coverColorStyle = customFade
		? { backgroundColor: fadeColor }
		: undefined;
	return (
		<RowMetrics.Provider value={metrics}>
			<RowParent.Provider value={rowId}>
				<View style={[styles.row, style]}>
					<ScrollView
						ref={scrollRef}
						horizontal
						showsHorizontalScrollIndicator={false}
						keyboardShouldPersistTaps="handled"
						contentContainerStyle={contentStyle}
						scrollEventThrottle={32}
						onLayout={(event) => {
							const next = event.nativeEvent.layout.width;
							setWidth((prev) => (near(prev, next) ? prev : next));
						}}
						onContentSizeChange={(next) =>
							setContentWidth((prev) => (near(prev, next) ? prev : next))
						}
						onScroll={onScroll}
					>
						<RowCovered.Provider value={covered}>
							{children}
						</RowCovered.Provider>
					</ScrollView>
					{(cut != null || cutLeft != null) && (
						<View pointerEvents="none" style={styles.overlay}>
							{cutLeft != null && (
								<>
									<View
										style={[
											styles.coverLeft,
											coverColorStyle,
											{ width: cutLeft - offset },
										]}
									/>
									<View
										style={[
											styles.fadeLeft,
											fadeLeftStyle,
											{ left: cutLeft - offset },
										]}
									/>
								</>
							)}
							{cut != null && (
								<>
									<View
										style={[
											styles.fade,
											fadeRightStyle,
											{ left: cut - offset - FADE_WIDTH },
										]}
									/>
									<View
										style={[
											styles.cover,
											coverColorStyle,
											{ left: cut - offset },
										]}
									/>
								</>
							)}
						</View>
					)}
					{cut == null &&
						cutLeft == null &&
						clear.after &&
						leaves.length === 0 && (
							<View
								pointerEvents="none"
								style={[styles.fadeEnd, fadeRightStyle]}
							/>
						)}
					{clear.before && (
						<RowChevron
							side="start"
							color={fadeColor}
							onPress={() =>
								page((at) =>
									chevronTarget(leaves, { ...view, offset: at }, "start"),
								)
							}
						/>
					)}
					{clear.after && (
						<RowChevron
							side="end"
							color={fadeColor}
							onPress={() =>
								page((at) =>
									chevronTarget(leaves, { ...view, offset: at }, "end"),
								)
							}
						/>
					)}
				</View>
			</RowParent.Provider>
		</RowMetrics.Provider>
	);
}

const styles = StyleSheet.create({
	row: {
		minWidth: 0,
		overflow: "hidden",
	},
	item: {
		flexShrink: 0,
	},
	covered: {
		pointerEvents: "none",
	},
	chevron: {
		position: "absolute",
		top: 0,
		bottom: 0,
		width: CHEVRON_WIDTH,
		alignItems: "center",
		justifyContent: "center",
	},
	chevronStart: {
		left: 0,
	},
	chevronEnd: {
		right: 0,
	},
	overlay: {
		...StyleSheet.absoluteFill,
	},
	fade: {
		position: "absolute",
		top: 0,
		bottom: 0,
		width: FADE_WIDTH,
		...fadeTo("right", colors.background),
	},
	fadeLeft: {
		position: "absolute",
		top: 0,
		bottom: 0,
		width: FADE_WIDTH,
		...fadeTo("left", colors.background),
	},
	coverLeft: {
		position: "absolute",
		top: 0,
		bottom: 0,
		left: 0,
		backgroundColor: colors.background,
	},
	fadeEnd: {
		position: "absolute",
		top: 0,
		bottom: 0,
		right: CHEVRON_WIDTH,
		width: FADE_WIDTH,
		...fadeTo("right", colors.background),
	},
	cover: {
		position: "absolute",
		top: 0,
		bottom: 0,
		right: 0,
		backgroundColor: colors.background,
	},
});
