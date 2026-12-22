import { afterEach, expect, jest, test } from "@jest/globals";
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";
import { hapticTick } from "../haptics";

jest.mock("expo-haptics", () => ({
	AndroidHaptics: { Context_Click: "context-click" },
	performAndroidHapticsAsync: jest.fn(async () => {}),
	selectionAsync: jest.fn(async () => {}),
}));

afterEach(() => {
	jest.restoreAllMocks();
	jest.clearAllMocks();
});

test("ticks with the system effect on Android, where the selection waveform can't be felt", () => {
	jest.replaceProperty(Platform, "OS", "android");
	hapticTick();
	expect(Haptics.performAndroidHapticsAsync).toHaveBeenCalledWith(
		Haptics.AndroidHaptics.Context_Click,
	);
	expect(Haptics.selectionAsync).not.toHaveBeenCalled();
});

test("ticks with the selection effect on iOS", () => {
	jest.replaceProperty(Platform, "OS", "ios");
	hapticTick();
	expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
	expect(Haptics.performAndroidHapticsAsync).not.toHaveBeenCalled();
});
