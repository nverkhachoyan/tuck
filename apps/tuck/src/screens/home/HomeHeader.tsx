import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Highlight } from "@/ui/controls/Highlight";
import { IconButton } from "@/ui/controls/IconButton";
import { MarkMenu, type MarkMenuRow } from "@/ui/controls/MarkMenu";
import { TextButton } from "@/ui/controls/TextButton";
import { colors, fonts, HEADER_HEIGHT, space, typography } from "@/ui/theme";
import { useFontReady } from "@/ui/useFontReady";

export function HomeHeader({
	editing,
	onToggleEditing,
	children,
}: {
	editing: boolean;
	onToggleEditing?: () => void;
	children?: ReactNode;
}) {
	const router = useRouter();
	const rows: MarkMenuRow[] = [
		{
			icon: "settings-outline",
			label: "Settings",
			onPress: () => router.push("/settings"),
		},
		{
			icon: "help-buoy-outline",
			label: "Support",
			onPress: () => router.push("/support"),
		},
		{
			icon: "shield-checkmark-outline",
			label: "Privacy",
			onPress: () => router.push("/privacy"),
		},
		{
			icon: "document-text-outline",
			label: "Licenses",
			onPress: () => router.push("/licenses"),
		},
	];
	return (
		<View style={styles.header}>
			<MarkMenu rows={rows} />
			<Text style={styles.title} accessibilityRole="header">
				Projects
			</Text>
			{children}
			<View style={styles.spacer} />
			{onToggleEditing && (
				<TextButton
					label={editing ? "Done" : "Edit"}
					tone={editing ? "strong" : "default"}
					onPress={onToggleEditing}
				/>
			)}
			<View style={styles.settings}>
				<IconButton
					icon="settings-outline"
					label="Settings"
					onPress={() => router.push("/settings")}
				/>
			</View>
		</View>
	);
}

export function Wordmark({ size }: { size: number }) {
	const anton = useFontReady(fonts.display);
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
				key={String(anton)}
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
	header: {
		height: HEADER_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
		gap: space.xxs,
		paddingLeft: space.xs,
		paddingRight: space.md,
		backgroundColor: colors.background,
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: colors.border,
	},
	title: {
		...typography.bodyStrong,
		color: colors.textPrimary,
		marginLeft: 6,
		marginRight: space.md,
	},
	spacer: {
		flex: 1,
	},
	settings: {
		marginLeft: space.md,
	},
	wordmarkText: {
		fontFamily: fonts.display,
		color: colors.onHighlight,
	},
});
