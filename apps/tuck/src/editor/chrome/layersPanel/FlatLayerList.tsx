import {
	type ReactNode,
	useCallback,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	type ScrollViewInstance,
	type StyleProp,
	StyleSheet,
	View,
	type ViewInstance,
	type ViewStyle,
} from "react-native";
import { type NativeGesture, ScrollView } from "react-native-gesture-handler";
import { useSharedValue } from "react-native-reanimated";
import { Text } from "@/ui/Text";
import { colors, space, typography } from "@/ui/theme";
import { useScrollFocusedIntoView } from "@/ui/useKeyboardOverlap";
import type { Layer } from "../../layers/layer";
import { LayerRow, type LayerRowActions, ROW_HEIGHT } from "./LayerRow";

// Rows sit at absolute positions taken from `order` on the UI thread, so a drag
// slides them without React rendering until it ends.
export function FlatLayerList({
	layers,
	selectedLayerIds,
	compact,
	keyboardOverlap,
	rowActions,
	onMove,
	contentContainerStyle,
	footer,
}: {
	layers: Layer[];
	selectedLayerIds: readonly string[];
	compact: boolean;
	keyboardOverlap: number;
	rowActions: LayerRowActions;
	onMove: (id: string, toIndex: number) => void;
	contentContainerStyle: StyleProp<ViewStyle>;
	footer: ReactNode;
}) {
	const scrollRef = useRef<ScrollViewInstance>(null);
	const contentRef = useRef<ViewInstance>(null);
	const scrollFocus = useScrollFocusedIntoView(
		scrollRef,
		contentRef,
		keyboardOverlap,
	);
	const selectedIds = useMemo(
		() => new Set(selectedLayerIds),
		[selectedLayerIds],
	);
	const rows = useMemo(() => layers.slice().reverse(), [layers]);
	const order = useSharedValue(rows.map((layer) => layer.id));
	const dragId = useSharedValue<string | null>(null);
	const [scrollGesture, setScrollGesture] = useState<NativeGesture | null>(
		null,
	);
	// On web the gesture object is new every render, and storing each one
	// re-renders forever. Its handler tag lasts as long as the scroll view.
	const scrollTag = useRef<number | null>(null);
	const takeScrollGesture = useCallback((gesture: NativeGesture) => {
		if (scrollTag.current === gesture.handlerTag) return;
		scrollTag.current = gesture.handlerTag;
		setScrollGesture(gesture);
	}, []);

	useLayoutEffect(() => {
		order.value = rows.map((layer) => layer.id);
	}, [order, rows]);

	return (
		<ScrollView
			ref={scrollRef}
			onScroll={scrollFocus.onScroll}
			scrollEventThrottle={16}
			onLayout={scrollFocus.onLayout}
			onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER={takeScrollGesture}
			contentContainerStyle={contentContainerStyle}
		>
			<View ref={contentRef} style={{ height: rows.length * ROW_HEIGHT }}>
				{rows.map((layer, slot) => (
					<LayerRow
						key={layer.id}
						layer={layer}
						slot={slot}
						count={rows.length}
						order={order}
						dragId={dragId}
						scrollGesture={scrollGesture}
						selected={selectedIds.has(layer.id)}
						compact={compact}
						onMove={onMove}
						{...rowActions}
					/>
				))}
			</View>
			{rows.length === 0 && <Text style={styles.empty}>No layers</Text>}
			{footer}
		</ScrollView>
	);
}

const styles = StyleSheet.create({
	// One line stays centered in the row. Wrapped lines use a normal line
	// height and grow the box, so they sit above Background.
	empty: {
		...typography.label,
		minHeight: ROW_HEIGHT,
		lineHeight: 18,
		paddingVertical: (ROW_HEIGHT - 18) / 2,
		paddingHorizontal: space.md,
		color: colors.textSecondary,
	},
});
