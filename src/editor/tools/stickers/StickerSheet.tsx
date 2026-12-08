import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { usePreference } from "@/platform/usePreference";
import { Highlight } from "@/ui/controls/Highlight";
import { interaction } from "@/ui/interaction";
import { colors, radii, typography, webTransition } from "@/ui/theme";
import { useEditorContext } from "../editorContext";
import {
	STICKER_CATEGORY_LABELS,
	STICKERS,
	type Sticker,
	type StickerCategory,
	stickerCategories,
} from "./bundledStickers";
import {
	type SavedStickerProps,
	SavedStickers,
	StickerTile,
	TILE,
} from "./SavedStickersGrid";
import type { StickersController } from "./useStickersTool";

const GRID_GAP = 4;
const GRID_PADDING = 12;
// Tall enough for five rows of stickers, so switching categories doesn't
// resize the sheet. On a short screen it gives way first.
const GRID_HEIGHT = 5 * (TILE + GRID_GAP) + GRID_PADDING;
// A classic scrollbar takes about this much out of the scroll view. The grid
// measures the width left inside it, so the popover allows for one. An
// overlay scrollbar takes none, and the extra width still holds six tiles.
const SCROLLBAR = 16;

// The person's own stickers come first, then the bundled ones.
type StickerTab = "yours" | StickerCategory;
const stickerTabs: StickerTab[] = ["yours", ...stickerCategories];
const TAB_LABELS: Record<StickerTab, string> = {
	yours: "Yours",
	...STICKER_CATEGORY_LABELS,
};

const parseTab = (saved: unknown): StickerTab =>
	stickerTabs.find((tab) => tab === saved) ?? "faces";

type StickerContentProps = SavedStickerProps & {
	onAddSticker: (sticker: Sticker) => void;
};

/**
 * Stickers' sheet: the stickers by category, which the editor shows in a
 * bottom sheet on a phone, or in a popover beside the rail's Sticker button
 * on a wide window. There the grid is wide enough for six tiles, and tall
 * enough for five rows.
 */
export function StickerSheet({
	controller,
}: {
	controller: StickersController;
}) {
	const { wide } = useEditorContext();
	const content = <StickerContent {...controller} />;
	return wide ? <View style={styles.popoverBody}>{content}</View> : content;
}

/**
 * The stickers to add, by category, remembering the last one shown.
 * Yours holds the person's own: `onSaveNew` picks an image to keep as one,
 * and a long press (or on web, a hovered delete button) deletes one once
 * confirmed.
 */
function StickerContent({ onAddSticker, ...saved }: StickerContentProps) {
	const [tab, setTab] = usePreference("stickerCategory", parseTab);
	// Measured inside the scroll view, clear of a web scrollbar.
	const [gridWidth, setGridWidth] = useState(0);
	// As many whole tiles as fit across, spread to fill the row.
	const columns = Math.max(
		1,
		Math.floor((gridWidth + GRID_GAP) / (TILE + GRID_GAP)),
	);
	const tileWidth = (gridWidth - GRID_GAP * (columns - 1)) / columns;

	return (
		<>
			<ScrollView
				horizontal
				showsHorizontalScrollIndicator={false}
				style={styles.chipsScroll}
				contentContainerStyle={styles.chips}
			>
				{stickerTabs.map((each) => (
					<CategoryChip
						key={each}
						label={TAB_LABELS[each]}
						selected={each === tab}
						onPress={() => setTab(each)}
					/>
				))}
			</ScrollView>
			<ScrollView
				key={tab}
				style={styles.gridScroll}
				contentContainerStyle={styles.gridContent}
			>
				<View
					style={styles.grid}
					onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}
				>
					{gridWidth > 0 &&
						(tab === "yours" ? (
							<SavedStickers {...saved} tileWidth={tileWidth} />
						) : (
							STICKERS[tab].map((sticker) => (
								<StickerTile
									key={sticker.label}
									label={sticker.label}
									source={sticker.thumbnail}
									width={tileWidth}
									onPress={() => onAddSticker(sticker)}
								/>
							))
						))}
				</View>
			</ScrollView>
		</>
	);
}

function CategoryChip({
	label,
	selected,
	onPress,
}: {
	label: string;
	selected: boolean;
	onPress: () => void;
}) {
	return (
		<Pressable
			hitSlop={{ top: 8, bottom: 8 }}
			onPress={onPress}
			accessibilityRole="tab"
			accessibilityState={{ selected }}
			aria-selected={selected}
			style={(state) => {
				const { pressed, hovered } = interaction(state);
				return [
					styles.chip,
					webTransition,
					hovered && styles.chipHovered,
					pressed && styles.pressed,
				];
			}}
		>
			{selected && <Highlight under style={styles.chipUnder} />}
			<Text style={styles.chipLabel}>{label}</Text>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	// Six tiles of `TILE`, plus the grid's padding and a scrollbar. The
	// popover's card pads too, so it is wider than 360: a card of 360 would
	// measure five tiles.
	popoverBody: {
		width: 6 * TILE + 5 * GRID_GAP + GRID_PADDING * 2 + SCROLLBAR,
	},
	pressed: {
		backgroundColor: colors.pressedOverlay,
	},
	chipsScroll: {
		flexGrow: 0,
		flexShrink: 0,
	},
	chips: {
		gap: 18,
		paddingHorizontal: 16,
		paddingTop: 14,
		paddingBottom: 6,
	},
	// A tab: its label, underlined while chosen.
	// The hover tint reaches past the label, taken back by the margin.
	chip: {
		paddingHorizontal: 8,
		marginHorizontal: -6,
		paddingVertical: 7,
		borderRadius: radii.small,
	},
	chipHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	// As far past the label as on any other tab.
	chipUnder: {
		marginHorizontal: 4,
	},
	chipLabel: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	gridScroll: {
		height: GRID_HEIGHT,
		flexShrink: 1,
	},
	gridContent: {
		padding: GRID_PADDING,
	},
	grid: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: GRID_GAP,
	},
});
