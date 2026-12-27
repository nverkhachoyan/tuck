import { Platform, type PressableStateCallbackType } from "react-native";

export const isMac =
	typeof navigator !== "undefined" &&
	/Mac|iPhone|iPad/.test(navigator.userAgent);

type InteractionState = {
	pressed: boolean;
	hovered: boolean;
};

// React Native Web reports `hovered`, which React Native's types leave out.
export function interaction(
	state: PressableStateCallbackType,
): InteractionState {
	const { hovered = false } = state as PressableStateCallbackType & {
		hovered?: boolean;
	};
	return { pressed: state.pressed, hovered };
}

// React Native Web holds a press back 50ms in case it turns into a scroll; this
// shows it at once, as native does.
export const pressAtOnce = (
	Platform.OS === "web" ? { delayPressIn: 0 } : {}
) as object;

// React Native Web ignores `accessibilityState.selected`, and a button can't take
// `aria-selected`. `undefined` is for a button that isn't a choice.
export function chosenOnWeb(chosen: boolean | undefined) {
	return (
		Platform.OS === "web" && chosen !== undefined
			? { "aria-pressed": chosen }
			: {}
	) as object;
}

// During an IME composition, browsers report `isComposing` or `keyCode === 229`
// (notably Safari on Escape), so the key cancels the composition, not the UI.
export function isComposingKey(event: {
	isComposing?: boolean;
	keyCode?: number;
}): boolean {
	return Boolean(event.isComposing) || event.keyCode === 229;
}

// Marks an Escape handled by an inner control so an enclosing popover stays open.
export function handleEscapeKeyPress(
	event: {
		nativeEvent: { key: string; isComposing?: boolean; keyCode?: number };
		preventDefault?: () => void;
	},
	onEscape: () => void,
): boolean {
	if (event.nativeEvent.key !== "Escape" || isComposingKey(event.nativeEvent)) {
		return false;
	}
	event.preventDefault?.();
	onEscape();
	return true;
}
