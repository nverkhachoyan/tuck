import { Platform } from "react-native";

/** The ways to start a project that Home's and the editor's menus both offer. */
export const NEW_PROJECT_CHOICES = {
	photo: {
		icon: "images-outline",
		label: Platform.OS === "web" ? "Upload photo" : "Open photo",
	},
	clipboard: { icon: "clipboard-outline", label: "From clipboard" },
	canvas: { icon: "square-outline", label: "Empty canvas…" },
	template: { icon: "layers-outline", label: "From template…" },
	importProject: { icon: "archive-outline", label: "Import .tuck…" },
} as const;
