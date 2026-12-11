import { Alert, type AlertButton, type AlertOptions } from "react-native";

// Kept as `.tsx` so Metro resolves `showAlert.web.tsx` over it on web.
export function showAlert(
	title: string,
	message?: string,
	buttons?: AlertButton[],
	options?: AlertOptions,
) {
	Alert.alert(title, message, buttons, options);
}
