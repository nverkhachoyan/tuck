import { Platform, type PressableStateCallbackType } from "react-native";

type InteractionState = {
	pressed: boolean;
	hovered: boolean;
};

// Reads the `hovered` flag React Native Web adds at runtime but React Native's types omit.
export function interaction(
	state: PressableStateCallbackType,
): InteractionState {
	const { hovered = false } = state as PressableStateCallbackType & {
		hovered?: boolean;
	};
	return { pressed: state.pressed, hovered };
}

// Removes React Native Web's 50ms press-in delay so pressed feedback is immediate like native.
export const pressAtOnce = (
	Platform.OS === "web" ? { delayPressIn: 0 } : {}
) as object;

// React Native Web drops `accessibilityState.selected` and `aria-selected` is invalid on buttons,
// so choice buttons expose `aria-pressed` on web instead. Pass `undefined` when not a choice.
export function chosenOnWeb(chosen: boolean | undefined) {
	return (
		Platform.OS === "web" && chosen !== undefined
			? { "aria-pressed": chosen }
			: {}
	) as object;
}
