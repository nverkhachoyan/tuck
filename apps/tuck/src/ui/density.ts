import { Platform } from "react-native";

// Sizes controls for a mouse, read once at load so styles can use it. An iPad
// reports a coarse pointer even with a trackpad.
export const compactControls =
	Platform.OS === "web" &&
	typeof matchMedia === "function" &&
	matchMedia("(pointer: fine)").matches;
