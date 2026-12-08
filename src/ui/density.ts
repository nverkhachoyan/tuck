import { Platform } from "react-native";

// Read once at load for fine-pointer web viewports so styles size for a mouse; iPads report a coarse pointer and keep touch sizes.
export const compactControls =
	Platform.OS === "web" &&
	typeof matchMedia === "function" &&
	matchMedia("(pointer: fine)").matches;
