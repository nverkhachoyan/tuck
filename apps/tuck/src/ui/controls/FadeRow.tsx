import {
	Children,
	createContext,
	isValidElement,
	type ReactNode,
	useContext,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	ScrollView,
	type StyleProp,
	StyleSheet,
	View,
	type ViewStyle,
} from "react-native";
import { fadeTo } from "../color/gradient";
import { colors } from "../theme";
import {
	fadeCut,
	fadeCutLeft,
	type ItemBox,
	leafEdges,
	rowEdges,
} from "./rowFade";

const FADE_WIDTH = 32;
// Debounce scroll events so the fade snaps once scrolling settles.
const FADE_SETTLE_MS = 120;

// Each position is relative to a group or a parent item; `rowFade` adds them up
// into the row's coordinates.
type RowMetricsApi = {
	reportGroup: (id: string, x: number) => void;
	reportItem: (id: string, parent: string, x: number, width: number) => void;
	forgetGroup: (id: string) => void;
	forgetItem: (id: string) => void;
};

const RowMetrics = createContext<RowMetricsApi | null>(null);
const RowParent = createContext<string | null>(null);

function near(a: number, b: number) {
	return Math.abs(a - b) < 0.5;
}

// Reports its box relative to `RowParent`. Options can nest, as in a segmented
// control, and the fade stops only at the innermost ones.
export function MeasuredItem({ children }: { children: ReactNode }) {
	const metrics = useContext(RowMetrics);
	const parent = useContext(RowParent);
	const id = useId();
	useEffect(() => () => metrics?.forgetItem(id), [metrics, id]);
	return (
		<RowParent.Provider value={id}>
			<View
				collapsable={false}
				style={styles.item}
				onLayout={(event) => {
					if (!parent) return;
					const { x, width } = event.nativeEvent.layout;
					metrics?.reportItem(id, parent, x, width);
				}}
			>
				{children}
			</View>
		</RowParent.Provider>
	);
}

export function FadeGroup({
	style,
	children,
}: {
	style: StyleProp<ViewStyle>;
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
				{items.map((item) => (
					<MeasuredItem key={isValidElement(item) ? item.key : "item"}>
						{item}
					</MeasuredItem>
				))}
			</View>
		</RowParent.Provider>
	);
}

// For controls inside a `FadeRow` that aren't its options, such as a popover's.
export function Unmeasured({ children }: { children: ReactNode }) {
	return <RowParent.Provider value={null}>{children}</RowParent.Provider>;
}

// Its fades end between measured options rather than across a label. With none
// measured, the right edge fades while more is past it.
export function FadeRow({
	style,
	contentStyle,
	fadeColor = colors.background,
	children,
}: {
	style?: StyleProp<ViewStyle>;
	contentStyle?: StyleProp<ViewStyle>;
	// Background color the edge fade blends into; defaults to `colors.background`.
	fadeColor?: string;
	children: ReactNode;
}) {
	const rowId = useId();
	const [width, setWidth] = useState(0);
	const [contentWidth, setContentWidth] = useState(0);
	const [offset, setOffset] = useState(0);
	const [groups, setGroups] = useState<Record<string, number>>(() => ({
		[rowId]: 0,
	}));
	const [items, setItems] = useState<Record<string, ItemBox>>({});
	const offsetRef = useRef(0);
	const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
	useEffect(
		() => () => {
			if (settle.current) clearTimeout(settle.current);
		},
		[],
	);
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
		}),
		[],
	);
	const leaves = leafEdges(rowEdges(groups, items));
	const visibleRight = offset + width;
	const cut = fadeCut(leaves, visibleRight);
	const cutLeft = fadeCutLeft(leaves, offset);
	const overflows = contentWidth - offset - width > 1;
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
						onScroll={(event) => {
							offsetRef.current = event.nativeEvent.contentOffset.x;
							if (settle.current) clearTimeout(settle.current);
							settle.current = setTimeout(() => {
								const x = offsetRef.current;
								setOffset((prev) => (near(prev, x) ? prev : x));
							}, FADE_SETTLE_MS);
						}}
					>
						{children}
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
						overflows &&
						leaves.length === 0 && (
							<View
								pointerEvents="none"
								style={[styles.fadeEnd, fadeRightStyle]}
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
		right: 0,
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
