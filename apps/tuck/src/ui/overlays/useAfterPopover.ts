import { useRef } from "react";
import { Platform } from "react-native";

/**
 * Runs a command chosen in a popover's menu; pass `onDismiss` to the popover.
 * iOS can't present a picker, share sheet, alert or modal until the popover's
 * own `Modal` has gone, so the command waits there. Elsewhere it runs at once:
 * the web opens a file dialog or reads the clipboard only inside the click.
 */
export function useAfterPopover(close: () => void) {
	const pending = useRef<(() => void) | null>(null);
	return {
		run(action: () => void) {
			close();
			if (Platform.OS === "ios") pending.current = action;
			else action();
		},
		onDismiss() {
			const action = pending.current;
			pending.current = null;
			action?.();
		},
	};
}
