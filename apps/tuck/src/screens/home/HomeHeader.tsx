import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { IconButton } from "@/ui/controls/IconButton";
import { MarkMenu, type MarkMenuRow } from "@/ui/controls/MarkMenu";
import { Text } from "@/ui/Text";
import { colors, HEADER_HEIGHT, space, typography } from "@/ui/theme";
import { useWindowButtonsInset } from "@/ui/useWindowButtonsInset";
import { SearchField } from "./ProjectsBar";

type HeaderSearch = {
	open: boolean;
	value: string;
	onChange: (value: string) => void;
	onOpen: () => void;
	onCancel: () => void;
};

/** With `search`, a Search button takes Settings' place and swaps the title for a field. */
export function HomeHeader({ search }: { search?: HeaderSearch }) {
	const router = useRouter();
	const windowButtons = useWindowButtonsInset();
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
		<View style={[styles.header, { paddingLeft: space.xs + windowButtons }]}>
			<MarkMenu rows={rows} />
			{search?.open ? (
				<>
					<SearchField
						value={search.value}
						onChange={search.onChange}
						autoFocus
						style={styles.search}
					/>
					<Pressable
						hitSlop={8}
						onPress={search.onCancel}
						accessibilityRole="button"
						style={styles.cancel}
					>
						<Text style={styles.cancelLabel}>Cancel</Text>
					</Pressable>
				</>
			) : (
				<>
					<Text style={styles.title} accessibilityRole="header">
						Projects
					</Text>
					<View style={styles.spacer} />
					{search ? (
						<IconButton
							icon="search"
							label="Search projects"
							onPress={search.onOpen}
						/>
					) : (
						<IconButton
							icon="settings-outline"
							label="Settings"
							onPress={() => router.push("/settings")}
						/>
					)}
				</>
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	header: {
		height: HEADER_HEIGHT,
		flexDirection: "row",
		alignItems: "center",
		gap: space.xxs,
		paddingRight: space.md,
		backgroundColor: colors.background,
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: colors.border,
	},
	title: {
		...typography.bodyStrong,
		color: colors.textPrimary,
		marginLeft: 6,
	},
	spacer: {
		flex: 1,
	},
	search: {
		flex: 1,
		width: "auto",
		height: 36,
		marginLeft: space.xxs,
	},
	cancel: {
		paddingHorizontal: space.xs,
		paddingVertical: space.xs,
	},
	cancelLabel: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
});
