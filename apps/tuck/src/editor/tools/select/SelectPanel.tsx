import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Announcement } from "@/ui/overlays/Announcement";
import { Text } from "@/ui/Text";
import { colors, numerals, space, typography } from "@/ui/theme";
import { BarButton, BarGroup, BarSections } from "../../controls/BarControls";
import { ToolButton } from "../../controls/ToolButton";
import { useEditorContext } from "../editorContext";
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

// Icons, and no count once something's selected, so the selection's actions
// fit beside them at 1024 points.
export function SelectBar({
	controller: { count, canSelectAll, selectAll, selectNone },
}: {
	controller: SelectController;
}) {
	return (
		<BarSections>
			<BarGroup>
				<BarButton
					label="Select all"
					icon="select-all"
					shortcut="mod+A"
					iconOnly
					disabled={!canSelectAll}
					onPress={selectAll}
				/>
				<BarButton
					label="Select none"
					icon="select-off"
					shortcut="Escape"
					iconOnly
					disabled={count === 0}
					onPress={selectNone}
				/>
				<PasteButton />
				<CountAnnouncement count={count} />
			</BarGroup>
			{count === 0 && (
				<BarGroup>
					<Text style={styles.barStatus} numberOfLines={1}>
						{statusLabel(count)}
					</Text>
				</BarGroup>
			)}
		</BarSections>
	);
}

function PasteButton() {
	const { paste, wide } = useEditorContext();
	if (!paste) return null;
	const onPress = () => void paste();
	return wide ? (
		<BarButton
			label="Paste"
			icon="content-paste"
			shortcut="mod+V"
			iconOnly
			onPress={onPress}
		/>
	) : (
		<ToolButton label="Paste" icon="content-paste" onPress={onPress} />
	);
}

export function SelectPanel({
	controller: { count, canSelectAll, selectAll, selectNone },
}: {
	controller: SelectController;
}) {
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
				onPress={selectNone}
			/>
			<PasteButton />
			<Text
				style={[styles.dockStatus, count > 0 && numerals]}
				numberOfLines={2}
			>
				{statusLabel(count)}
			</Text>
			<CountAnnouncement count={count} />
		</View>
	);
}

const styles = StyleSheet.create({
	barStatus: {
		...typography.label,
		color: colors.textSecondary,
		fontVariant: ["tabular-nums"],
		paddingHorizontal: space.xs,
	},
	dock: {
		flex: 1,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: space.md,
		paddingHorizontal: space.md,
	},
	// Fits the prompt, so the buttons hold still as the count replaces it.
	dockStatus: {
		...typography.label,
		color: colors.textSecondary,
		fontVariant: ["tabular-nums"],
		width: 160,
		flexShrink: 1,
	},
});
