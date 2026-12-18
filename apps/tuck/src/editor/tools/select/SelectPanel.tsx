import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Announcement } from "@/ui/overlays/Announcement";
import { Text } from "@/ui/Text";
import { colors, numerals, space, typography } from "@/ui/theme";
import { BarButton, BarGroup, BarSections } from "../../controls/BarControls";
import { ToolButton } from "../../controls/ToolButton";
import { useEditorContext } from "../editorContext";
import { BUILT_IN_SPECS } from "../toolSpecs";
import type { SelectController } from "./useSelectTool";

const statusLabel = (count: number) =>
	count > 0 ? `${count} selected` : "Nothing selected";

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

// Labeled actions plus quick photo shortcuts while idle on wide so the options
// bar stays useful; icon-only once something's selected so selection actions fit.
export function SelectBar({
	controller: { count, canSelectAll, selectAll, selectNone },
}: {
	controller: SelectController;
}) {
	const { paste, quickPhotoActions } = useEditorContext();
	const idle = count === 0;
	return (
		<BarSections>
			<BarGroup key="select">
				<BarButton
					label="Select all"
					icon="select-all"
					shortcut="mod+A"
					iconOnly={!idle}
					disabled={!canSelectAll}
					onPress={selectAll}
				/>
				{!idle && (
					<BarButton
						label="Select none"
						icon="select-off"
						shortcut="Escape"
						iconOnly
						onPress={selectNone}
					/>
				)}
				{idle ? (
					<BarButton
						label="Paste"
						icon="content-paste"
						shortcut="mod+V"
						disabled={!paste}
						onPress={() => void paste?.()}
					/>
				) : (
					<PasteButton />
				)}
				<CountAnnouncement count={count} />
			</BarGroup>
			{idle && quickPhotoActions && (
				<BarGroup key="quick-photo">
					<BarButton
						label={BUILT_IN_SPECS.find.label}
						icon={BUILT_IN_SPECS.find.icon}
						shortcut={BUILT_IN_SPECS.find.key}
						spotlight
						onPress={quickPhotoActions.find}
					/>
					{quickPhotoActions.removeBg && (
						<BarButton
							label={BUILT_IN_SPECS.removeBg.label}
							icon={BUILT_IN_SPECS.removeBg.icon}
							shortcut={BUILT_IN_SPECS.removeBg.key}
							spotlight
							busy={quickPhotoActions.removeBgBusy}
							onPress={quickPhotoActions.removeBg}
						/>
					)}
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
