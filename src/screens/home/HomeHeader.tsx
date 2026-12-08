import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Highlight } from "@/ui/controls/Highlight";
import { IconButton } from "@/ui/controls/IconButton";
import { TextButton } from "@/ui/controls/TextButton";
import { colors, fonts, HEADER_HEIGHT, space } from "@/ui/theme";
import { HOME_MAX_WIDTH } from "./ProjectList";

/** Home's header over its projects: the wordmark, start actions on wide screens, Edit, and Settings. */
export function HomeHeader({
	editing,
	onToggleEditing,
	onSettings,
	children,
}: {
	editing: boolean;
	onToggleEditing: () => void;
	onSettings: () => void;
	children: ReactNode;
}) {
	return (
		<View style={styles.header}>
			<View style={[styles.column, styles.headerRow]}>
				<View style={styles.headerStart}>
					<Wordmark size={34} />
					{children}
				</View>
				<View style={styles.headerActions}>
					<TextButton
						label={editing ? "Done" : "Edit"}
						tone={editing ? "strong" : "default"}
						onPress={onToggleEditing}
					/>
					<IconButton
						icon="settings-outline"
						label="Settings"
						onPress={onSettings}
					/>
				</View>
			</View>
		</View>
	);
}

/**
 * "Tuck" in Anton, the captions' typeface, in black on a highlighter swipe:
 * one mark that reads on paper and on the night palette's graphite, and
 * matches the app icon. It swipes in as it appears.
 */
export function Wordmark({ size }: { size: number }) {
	return (
		<View accessibilityRole="header">
			<Highlight
				style={{
					top: size * 0.16,
					bottom: size * 0.06,
					left: -size * 0.12,
					right: -size * 0.16,
				}}
			/>
			<Text
				style={[
					styles.wordmarkText,
					{ fontSize: size, lineHeight: size * 1.2 },
				]}
			>
				Tuck
			</Text>
		</View>
	);
}

const styles = StyleSheet.create({
	column: {
		width: "100%",
		maxWidth: HOME_MAX_WIDTH,
		alignSelf: "center",
		paddingHorizontal: space.md,
	},
	header: {
		backgroundColor: colors.background,
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: colors.border,
	},
	headerRow: {
		minHeight: HEADER_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.md,
		paddingVertical: space.xs,
	},
	headerStart: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.lg,
	},
	headerActions: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.md,
	},
	wordmarkText: {
		fontFamily: fonts.display,
		color: colors.onHighlight,
	},
});
