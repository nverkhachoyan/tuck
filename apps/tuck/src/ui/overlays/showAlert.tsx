import {
	Alert,
	type AlertButton,
	type AlertOptions,
	AppState,
	Platform,
} from "react-native";

// Android hides the keyboard when the alert's window closes, so a button that
// focuses a field has to run after that.
function afterClosing(action: NonNullable<AlertButton["onPress"]>) {
	const subscription = AppState.addEventListener("focus", () => {
		subscription.remove();
		action();
	});
}

// Kept as `.tsx` so Metro resolves `showAlert.web.tsx` over it on web.
export function showAlert(
	title: string,
	message?: string,
	buttons?: AlertButton[],
	options?: AlertOptions,
) {
	Alert.alert(
		title,
		message,
		Platform.OS === "android"
			? buttons?.map(({ onPress, ...button }) => ({
					...button,
					onPress: onPress && (() => afterClosing(onPress)),
				}))
			: buttons,
		options,
	);
}
