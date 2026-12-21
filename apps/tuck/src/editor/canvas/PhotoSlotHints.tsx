import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import {
	Platform,
	Pressable,
	StyleSheet,
	View,
	type ViewStyle,
} from "react-native";
import Animated, {
	type SharedValue,
	useAnimatedStyle,
} from "react-native-reanimated";
import { interaction } from "@/ui/interaction";
import { Text } from "@/ui/Text";
import { colors, radii, space, typography, webTransition } from "@/ui/theme";
import type { EditorDocument } from "../document/document";
import { hitTestBox, type Point } from "../document/geometry";
import { type BoxShape, isPhotoSlot } from "../layers/shape/shape";
import { layerBounds } from "./selection/layerBounds";
import { SELECTION_HALO } from "./selection/SelectionOverlay";
import type { ShownViewport } from "./viewport/shownViewport";
import type { DocumentViewport } from "./viewport/viewport";

export const MIN_SLOT_HINT_PX = 48;
const COMPACT_CAPTION_MIN_WIDTH = 116;
const HINT_WRAPPER_WIDTH = 140;
const HINT_HEIGHT = 36;

function slotDocumentSize(slot: BoxShape): {
	width: number;
	height: number;
} {
	"worklet";
	const scaleX = Math.abs(slot.transform.scaleX) || 1;
	const scaleY = Math.abs(slot.transform.scaleY) || 1;
	return {
		width: slot.width * scaleX,
		height: slot.height * scaleY,
	};
}

export function isSlotHintVisible(slot: BoxShape, scale: number): boolean {
	"worklet";
	if (scale <= 0) return false;
	const { width, height } = slotDocumentSize(slot);
	return Math.min(width, height) * scale >= MIN_SLOT_HINT_PX;
}

/** Topmost visible, unlocked empty photo slot containing `point` in document space. */
export function emptySlotAtPoint(
	document: EditorDocument,
	point: Point,
): string | null {
	for (let i = document.layers.length - 1; i >= 0; i--) {
		const layer = document.layers[i];
		if (!isPhotoSlot(layer) || layer.hidden || layer.locked) continue;
		if (hitTestBox(layer.transform, layerBounds(layer), point)) {
			return layer.id;
		}
	}
	return null;
}

/**
 * Editor-only "Add photo" hint pills centered on visible, unlocked empty slots.
 * Mounted in `CanvasOverlays` so presses stay independent of canvas gestures
 * and `render/` never draws the hint into exports or thumbnails.
 */
export function PhotoSlotHints({
	slots,
	viewport,
	shownViewport,
	interacting,
	onFillSlot,
}: {
	slots: readonly BoxShape[];
	viewport: DocumentViewport;
	shownViewport: ShownViewport;
	interacting: SharedValue<boolean>;
	onFillSlot: (slotId: string) => void;
}) {
	if (slots.length === 0 || viewport.scale <= 0) return null;
	return (
		<View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
			{slots.map((slot) => {
				const { width } = slotDocumentSize(slot);
				return (
					<SlotHintPill
						key={slot.id}
						slot={slot}
						settledVisible={isSlotHintVisible(slot, viewport.scale)}
						showCaption={width * viewport.scale >= COMPACT_CAPTION_MIN_WIDTH}
						shownViewport={shownViewport}
						interacting={interacting}
						onPress={() => onFillSlot(slot.id)}
					/>
				);
			})}
		</View>
	);
}

function SlotHintPill({
	slot,
	settledVisible,
	showCaption,
	shownViewport,
	interacting,
	onPress,
}: {
	slot: BoxShape;
	settledVisible: boolean;
	showCaption: boolean;
	shownViewport: ShownViewport;
	interacting: SharedValue<boolean>;
	onPress: () => void;
}) {
	const { x, y } = slot.transform;
	const { width, height } = slotDocumentSize(slot);
	const minSide = Math.min(width, height);
	const animatedStyle = useAnimatedStyle(() => {
		const scale = shownViewport.scale.value;
		const visible = !interacting.value && minSide * scale >= MIN_SLOT_HINT_PX;
		const viewX = shownViewport.offsetX.value + x * scale;
		const viewY = shownViewport.offsetY.value + y * scale;
		return {
			opacity: visible ? 1 : 0,
			transform: [
				{ translateX: viewX - HINT_WRAPPER_WIDTH / 2 },
				{ translateY: viewY - HINT_HEIGHT / 2 },
			],
		};
	}, [x, y, minSide, shownViewport, interacting]);

	return (
		<View
			pointerEvents={settledVisible ? "box-none" : "none"}
			style={StyleSheet.absoluteFill}
		>
			<Animated.View
				pointerEvents={settledVisible ? "box-none" : "none"}
				style={[styles.anchor, animatedStyle]}
			>
				<Pressable
					disabled={!settledVisible}
					hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
					onPress={onPress}
					accessibilityRole="button"
					accessibilityLabel="Add photo"
					style={(state) => {
						const { pressed, hovered } = interaction(state);
						return [
							styles.pill,
							!showCaption && styles.pillCompact,
							webTransition,
							webCursor,
							hovered && styles.pillHovered,
							pressed && styles.pillPressed,
						];
					}}
				>
					<MaterialCommunityIcons
						name="image-plus"
						size={showCaption ? 15 : 17}
						color={colors.onSelection}
					/>
					{showCaption && (
						<Text style={styles.caption} numberOfLines={1}>
							Add photo
						</Text>
					)}
				</Pressable>
			</Animated.View>
		</View>
	);
}

const webCursor =
	Platform.OS === "web"
		? ({ cursor: "pointer" } as unknown as ViewStyle)
		: null;

const styles = StyleSheet.create({
	anchor: {
		position: "absolute",
		top: 0,
		left: 0,
		width: HINT_WRAPPER_WIDTH,
		height: HINT_HEIGHT,
		alignItems: "center",
		justifyContent: "center",
	},
	pill: {
		minHeight: HINT_HEIGHT,
		paddingHorizontal: space.sm,
		borderRadius: radii.large,
		borderCurve: "continuous",
		backgroundColor: colors.selection,
		borderWidth: 2,
		borderColor: SELECTION_HALO,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: space.xxs,
	},
	pillCompact: {
		width: HINT_HEIGHT,
		paddingHorizontal: 0,
	},
	pillHovered: {
		opacity: 0.92,
	},
	pillPressed: {
		opacity: 0.85,
		transform: [{ scale: 0.97 }],
	},
	caption: {
		...typography.caption,
		color: colors.onSelection,
	},
});
