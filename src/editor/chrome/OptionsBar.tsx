import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { compactControls } from "@/ui/density";
import { colors, space } from "@/ui/theme";

const OPTIONS_BAR_HEIGHT = compactControls ? 36 : 44;

/**
 * The row under a wide window's header that holds the armed tool's options or
 * the selection's actions. It stays mounted, so the canvas below holds still
 * as tools open and close.
 */
export function OptionsBar({ children }: { children: ReactNode }) {
	return <View style={styles.bar}>{children}</View>;
}

const styles = StyleSheet.create({
	bar: {
		height: OPTIONS_BAR_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
		paddingHorizontal: space.md,
		backgroundColor: colors.chrome2,
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: colors.border,
	},
});
