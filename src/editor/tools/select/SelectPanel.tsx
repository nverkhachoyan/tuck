import { type RefObject, useRef, useState } from "react";
import {
	Platform,
	type StyleProp,
	StyleSheet,
	Text,
	View,
	type ViewInstance,
	type ViewStyle,
} from "react-native";
import { Announcement } from "@/ui/overlays/Announcement";
import { colors, space, typography } from "@/ui/theme";
import { BarButton, BarGroup, BarSections } from "../../shell/ContextBar";
import { ToolButton } from "../../shell/ToolButton";
import type { SelectController } from "./useSelectTool";

const statusLabel = (count: number) =>
	count > 0 ? `${count} selected` : "Tap or drag over layers";

/**
 * Reads out the selection count to a screen reader each time it changes
 * while the tool is open (not when it opens), since the canvas has no focus
 * to announce it from.
 */
function CountAnnouncement({ count }: { count: number }) {
	const [shown, setShown] = useState(count);
	const [message, setMessage] = useState<string | null>(null);
	if (count !== shown) {
		setShown(count);
		setMessage(count > 0 ? `${count} selected` : "Nothing selected");
	}
	return <Announcement message={message} />;
}

function SelectionCount({
	ref,
	count,
	lines,
	style,
}: {
	ref: RefObject<ViewInstance | null>;
	count: number;
	lines: number;
	style?: StyleProp<ViewStyle>;
}) {
	return (
		<View ref={ref} tabIndex={-1} style={[styles.count, style]}>
			<Text style={styles.status} numberOfLines={lines}>
				{statusLabel(count)}
			</Text>
			<CountAnnouncement count={count} />
		</View>
	);
}

// Select none disables itself, which on web drops its focus to the page's body
// unless the focus moves first.
function useSelectNone(selectNone: () => void) {
	const countRef = useRef<ViewInstance>(null);
	const clear = () => {
		if (Platform.OS === "web") countRef.current?.focus();
		selectNone();
	};
	return { countRef, clear };
}

export function SelectBar({
	controller: { count, canSelectAll, selectAll, selectNone },
}: {
	controller: SelectController;
}) {
	const { countRef, clear } = useSelectNone(selectNone);
	return (
		<BarSections>
			<BarGroup>
				<BarButton
					label="Select all"
					icon="select-all"
					shortcut="mod+A"
					disabled={!canSelectAll}
					onPress={selectAll}
				/>
				<BarButton
					label="Select none"
					icon="select-off"
					shortcut="Escape"
					disabled={count === 0}
					onPress={clear}
				/>
			</BarGroup>
			<BarGroup>
				<SelectionCount ref={countRef} count={count} lines={1} />
			</BarGroup>
		</BarSections>
	);
}

export function SelectPanel({
	controller: { count, canSelectAll, selectAll, selectNone },
}: {
	controller: SelectController;
}) {
	const { countRef, clear } = useSelectNone(selectNone);
	return (
		<View style={styles.dock}>
			<ToolButton
				label="Select all"
				icon="select-all"
				disabled={!canSelectAll}
				onPress={selectAll}
			/>
			<ToolButton
				label="Select none"
				icon="select-off"
				disabled={count === 0}
				onPress={clear}
			/>
			<SelectionCount
				ref={countRef}
				count={count}
				lines={2}
				style={styles.dockCount}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	count: {
		flexShrink: 1,
		paddingHorizontal: space.xs,
	},
	// Fits the prompt, so the buttons hold still as the count replaces it.
	dockCount: {
		width: 160,
	},
	status: {
		...typography.label,
		color: colors.textSecondary,
		fontVariant: ["tabular-nums"],
	},
	dock: {
		flex: 1,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: space.md,
		paddingHorizontal: space.md,
	},
});
