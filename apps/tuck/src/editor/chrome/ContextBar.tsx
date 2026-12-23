import { type ReactNode, useRef } from "react";
import { StyleSheet, View, type ViewInstance } from "react-native";
import { FadeRow } from "@/ui/controls/FadeRow";
import { Text } from "@/ui/Text";
import { colors, space, typography } from "@/ui/theme";
import { useKeepTextFocus } from "../canvas/input/useEditTextGesture";
import { BarSections } from "../controls/BarControls";
import { type ModeActionProps, ModeActions } from "./modeActions";

export function ContextBar({
	title,
	keepFocus = false,
	children,
	after,
	...actions
}: {
	title: string;
	after?: ReactNode;
	keepFocus?: boolean;
	children: ReactNode;
} & ModeActionProps) {
	const barRef = useRef<ViewInstance>(null);
	useKeepTextFocus(barRef, keepFocus);

	return (
		<View
			ref={barRef}
			accessibilityRole="toolbar"
			accessibilityLabel={title}
			style={styles.bar}
		>
			<Text style={styles.name} numberOfLines={1}>
				{title}
			</Text>
			<FadeRow
				style={styles.scroll}
				contentStyle={styles.scrollContent}
				fadeColor={colors.chrome2}
				contentKey={title}
			>
				<BarSections>
					{children}
					{after}
				</BarSections>
			</FadeRow>
			<ModeActions {...actions} />
		</View>
	);
}

const styles = StyleSheet.create({
	bar: {
		flex: 1,
		minWidth: 0,
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
	},
	// The title gives way long before the options do.
	name: {
		...typography.bodyStrong,
		flexShrink: 1000,
		minWidth: 0,
		color: colors.textPrimary,
	},
	scroll: {
		flexGrow: 1,
		flexShrink: 1,
		flexBasis: "auto",
	},
	scrollContent: {
		flexDirection: "row",
		alignItems: "center",
	},
});
