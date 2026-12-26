import {
	type ReactElement,
	type ReactNode,
	useCallback,
	useContext,
	useRef,
} from "react";
import {
	type GestureResponderEvent,
	type Insets,
	Platform,
} from "react-native";
import { GestureDetector, useTapGesture } from "react-native-gesture-handler";
import { useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { EditorContext } from "../tools/editorContext";

const MAX_PRESS_MS = 60_000;

type QueuedPressProps = {
	/** The button's own. */
	hitSlop?: number | Insets;
	disabled?: boolean;
	onPress: () => void;
	children: (onPress: (event: GestureResponderEvent) => void) => ReactElement;
};

/**
 * A button that changes what the canvas also changes, such as Undo or Delete.
 * React Native delivers touches in batches, and one can reach JavaScript before
 * a stroke lifted earlier. The tap comes from the UI thread instead, as strokes
 * and drags do, so it acts after those before it and before those after it. A
 * press that starts with a finger on the canvas is ignored.
 */
export function QueuedPress(props: QueuedPressProps): ReactNode {
	if (Platform.OS !== "web") return <NativeQueuedPress {...props} />;
	return props.children(props.onPress);
}

function NativeQueuedPress({
	hitSlop = 0,
	disabled = false,
	onPress,
	children,
}: QueuedPressProps) {
	const canvasTouched = useContext(EditorContext)?.canvasTouched;
	const ignored = useSharedValue(false);
	// Stable, so a render in between neither leaves the tap with an old
	// `onPress` nor sends the gesture to the UI thread again.
	const onPressRef = useRef(onPress);
	onPressRef.current = onPress;
	const press = useCallback(() => onPressRef.current(), []);
	const tap = useTapGesture({
		enabled: !disabled,
		hitSlop,
		maxDuration: MAX_PRESS_MS,
		shouldCancelWhenOutside: true,
		onBegin: () => {
			ignored.value = canvasTouched?.value ?? false;
		},
		onDeactivate: (event) => {
			if (!event.canceled && !ignored.value) scheduleOnRN(press);
		},
	});
	return (
		<GestureDetector gesture={tap}>
			{children((event) => {
				// A screen reader or a keyboard presses without a touch.
				if (!("touches" in event.nativeEvent)) onPress();
			})}
		</GestureDetector>
	);
}
