import { usePanGesture } from "react-native-gesture-handler";
import { type SharedValue, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { rectFromCorners } from "../../document/geometry";
import { isMouseWithKeys } from "../input/useModifierKeys";
import {
	type DocumentViewport,
	viewPointToDocument,
} from "../viewport/viewport";
import { type LayerTarget, layersInRect } from "./hitTest";

// Above the tap gesture's 10px maxDistance so a gesture is cleanly either a
// tap or a marquee drag, never both.
const MIN_DRAG_DISTANCE = 11;

export type LiveMarquee = {
	active: SharedValue<boolean>;
	replaces: SharedValue<boolean>;
	caught: SharedValue<readonly string[]>;
	x: SharedValue<number>;
	y: SharedValue<number>;
	width: SharedValue<number>;
	height: SharedValue<number>;
};

export function useMarqueeGesture({
	viewport,
	layers,
	altHeld,
	shiftHeld,
	touchReplaces = false,
	shouldTakeDrag,
	onFinish,
	enabled = false,
}: {
	viewport: DocumentViewport;
	layers: SharedValue<readonly LayerTarget[]>;
	altHeld: SharedValue<boolean>;
	shiftHeld: SharedValue<boolean>;
	// A box drawn by touch replaces the selection rather than adding to it.
	touchReplaces?: boolean;
	// Worklet; returns true when this gesture owns the touch-down point.
	shouldTakeDrag?: (screenX: number, screenY: number) => boolean;
	onFinish: (ids: readonly string[], replace: boolean) => void;
	enabled?: boolean;
}) {
	const active = useSharedValue(false);
	const x = useSharedValue(0);
	const y = useSharedValue(0);
	const width = useSharedValue(0);
	const height = useSharedValue(0);
	const startX = useSharedValue(0);
	const startY = useSharedValue(0);
	const replaces = useSharedValue(false);
	const caught = useSharedValue<readonly string[]>([]);
	const ownsDrag = useSharedValue(false);
	const canceled = useSharedValue(false);

	// Keeps the same array for the same layers, so their outlines aren't rebuilt.
	const setCaught = (ids: readonly string[]) => {
		"worklet";
		const last = caught.value;
		if (
			ids.length !== last.length ||
			ids.some((id, index) => id !== last[index])
		) {
			caught.value = ids;
		}
	};

	const endBox = () => {
		"worklet";
		active.value = false;
		setCaught([]);
	};

	// Ends the box with the new selection, or the old one it hid shows for a frame.
	const finish = (ids: readonly string[], replace: boolean) => {
		onFinish(ids, replace);
		endBox();
	};

	const updateBox = (currentX: number, currentY: number) => {
		"worklet";
		x.value = Math.min(startX.value, currentX);
		y.value = Math.min(startY.value, currentY);
		width.value = Math.abs(currentX - startX.value);
		height.value = Math.abs(currentY - startY.value);
		const start = viewPointToDocument(viewport, {
			x: startX.value,
			y: startY.value,
		});
		const current = viewPointToDocument(viewport, { x: currentX, y: currentY });
		setCaught(layersInRect(layers.value, rectFromCorners(start, current)));
	};

	const marqueeGesture = usePanGesture({
		enabled,
		minDistance: MIN_DRAG_DISTANCE,
		onTouchesDown: (event) => {
			if (event.numberOfTouches > 1) {
				canceled.value = true;
				endBox();
			}
		},
		onBegin: (event) => {
			canceled.value = event.numberOfPointers > 1;
			ownsDrag.value = shouldTakeDrag?.(event.x, event.y) ?? true;
			replaces.value =
				altHeld.value ||
				(isMouseWithKeys(event.pointerType) ? !shiftHeld.value : touchReplaces);
			startX.value = event.x;
			startY.value = event.y;
		},
		onActivate: (event) => {
			if (!ownsDrag.value || canceled.value || event.numberOfPointers > 1) {
				canceled.value = true;
				endBox();
				return;
			}
			updateBox(event.x, event.y);
			active.value = true;
		},
		onUpdate: (event) => {
			if (!ownsDrag.value || canceled.value) return;
			if (event.numberOfPointers > 1) {
				canceled.value = true;
				endBox();
				return;
			}
			updateBox(event.x, event.y);
		},
		onDeactivate: (event) => {
			if (
				active.value &&
				ownsDrag.value &&
				!canceled.value &&
				!event.canceled
			) {
				scheduleOnRN(finish, caught.value, replaces.value);
			} else {
				endBox();
			}
		},
		onFinalize: () => {
			ownsDrag.value = false;
			canceled.value = false;
		},
	});

	const marqueeBox: LiveMarquee = {
		active,
		replaces,
		caught,
		x,
		y,
		width,
		height,
	};
	return { marqueeGesture, marqueeBox };
}
