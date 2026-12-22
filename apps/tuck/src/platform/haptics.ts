import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

/** A light tick as something settles into place, like a snap or a new slot. */
export function hapticTick() {
	if (Platform.OS === "android") {
		// selectionAsync plays a fixed waveform here that is too weak to feel.
		void Haptics.performAndroidHapticsAsync(
			Haptics.AndroidHaptics.Context_Click,
		);
		return;
	}
	void Haptics.selectionAsync();
}
