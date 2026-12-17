import { useCallback, useEffect, useRef, useState } from "react";
import {
	Pressable,
	ScrollView,
	StyleSheet,
	View,
	type ViewInstance,
} from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { writePreference } from "@/platform/preferenceStore";
import { usePreference } from "@/platform/usePreference";
import { Highlight } from "@/ui/controls/Highlight";
import { interaction } from "@/ui/interaction";
import { BottomSheet } from "@/ui/overlays/BottomSheet";
import { Popover } from "@/ui/overlays/Popover";
import { Text } from "@/ui/Text";
import { colors, radii, typography, webTransition } from "@/ui/theme";
import { onStickerSaved } from "../../savedStickers/saveSticker";
import { useEditorContext } from "../editorContext";
import type { ToolEnv } from "../toolEnv";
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
import { useSavedStickers } from "./useSavedStickers";
import { useStickerActions } from "./useStickerActions";

const GRID_GAP = 4;
const GRID_PADDING = 12;
// Five rows, so switching categories doesn't resize the sheet. On a short screen
// it gives way first.
const GRID_HEIGHT = 5 * (TILE + GRID_GAP) + GRID_PADDING;
// About what a classic scrollbar takes out of the popover's grid.
const SCROLLBAR = 16;

type StickerTab = "yours" | StickerCategory;
const stickerTabs: StickerTab[] = ["yours", ...stickerCategories];

const parseTab = (saved: unknown): StickerTab =>
	stickerTabs.find((tab) => tab === saved) ?? "faces";

const TAB_LABELS: Record<StickerTab, string> = {
	yours: "Yours",
	...STICKER_CATEGORY_LABELS,
};

type StickerContentProps = SavedStickerProps & {
	onAddSticker: (sticker: Sticker) => void;
	tab: StickerTab;
	setTab: (tab: StickerTab) => void;
};

/**
 * The Stickers sheet (BottomSheet on phone) or rail-anchored Popover (wide).
 * Stays mounted while closed so exit animations and iPad's post-dismiss photo
 * picker work cleanly, while saved stickers load only when opened.
 */
export function StickerSheetOverlay({
	open,
	anchor,
	onClose,
	addLayerImage,
	pickPhoto,
}: {
	open: boolean;
	anchor: React.RefObject<ViewInstance | null> | undefined;
	onClose: () => void;
	addLayerImage: ToolEnv["addLayerImage"];
	pickPhoto: ToolEnv["pickPhoto"];
}) {
	// Stickers next opens on the one just added (from Cut or "Add to stickers").
	useEffect(
		() => onStickerSaved(() => writePreference("stickerCategory", "yours")),
		[],
	);

	// The photo picker waits for the sheet/popover to finish closing: on iPad,
	// one opened sooner goes down with the popover.
	const afterDismiss = useRef<(() => void) | null>(null);
	const scheduleAfterDismiss = useCallback((task: () => void) => {
		afterDismiss.current = task;
	}, []);
	const handleDismiss = useCallback(() => {
		const next = afterDismiss.current;
		afterDismiss.current = null;
		next?.();
	}, []);

	// Stable, so the sheet's swipe isn't rebuilt on every render.
	const latestClose = useRef(onClose);
	latestClose.current = onClose;
	const close = useCallback(() => latestClose.current(), []);

	// A phone's sheet needs nothing to finish closing first.
	const wasOpen = useRef(open);
	useEffect(() => {
		if (wasOpen.current && !open && !anchor) handleDismiss();
		wasOpen.current = open;
	}, [open, anchor, handleDismiss]);

	const body = open ? (
		<StickerSheetBody
			addLayerImage={addLayerImage}
			pickPhoto={pickPhoto}
			close={close}
			scheduleAfterDismiss={scheduleAfterDismiss}
		/>
	) : null;

	if (anchor) {
		return (
			<Popover
				anchor={anchor}
				label="Stickers"
				open={open}
				placement="beside"
				padding="none"
				onClose={close}
				onDismiss={handleDismiss}
			>
				{body}
			</Popover>
		);
	}
	return (
		<View style={styles.sheetArea} accessibilityViewIsModal={open}>
			{open && (
				<Animated.View
					entering={FadeIn.duration(200)}
					exiting={FadeOut.duration(150)}
					style={StyleSheet.absoluteFill}
				>
					{/* Behind the sheet, not around it: on web, a click on the
					    sheet would bubble up to it and close the sheet. */}
					<Pressable
						style={[StyleSheet.absoluteFill, styles.scrim]}
						onPress={close}
						accessibilityLabel="Close"
					/>
				</Animated.View>
			)}
			<View style={styles.sheetColumn}>
				{open && (
					<BottomSheet title="Stickers" closeLabel="Close" onClose={close}>
						{body}
					</BottomSheet>
				)}
			</View>
		</View>
	);
}

function StickerSheetBody({
	addLayerImage,
	pickPhoto,
	close,
	scheduleAfterDismiss,
}: {
	addLayerImage: ToolEnv["addLayerImage"];
	pickPhoto: ToolEnv["pickPhoto"];
	close: () => void;
	scheduleAfterDismiss: (task: () => void) => void;
}) {
	const { wide } = useEditorContext();
	const [tab, setTab] = usePreference("stickerCategory", parseTab);
	const savedStickers = useSavedStickers();
	const actions = useStickerActions({
		savedStickers,
		addLayerImage,
		pickPhoto,
		close,
		scheduleAfterDismiss,
	});
	const content = <StickerContent {...actions} tab={tab} setTab={setTab} />;
	return wide ? <View style={styles.popoverBody}>{content}</View> : content;
}

function StickerContent({
	onAddSticker,
	tab,
	setTab,
	...saved
}: StickerContentProps) {
	// Measured inside the scroll view, clear of a web scrollbar.
	const [gridWidth, setGridWidth] = useState(0);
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
	sheetArea: {
		...StyleSheet.absoluteFill,
		justifyContent: "flex-end",
		alignItems: "center",
		pointerEvents: "box-none",
	},
	scrim: {
		backgroundColor: colors.sheetScrim,
	},
	sheetColumn: {
		width: "100%",
		maxWidth: 560,
		maxHeight: "75%",
		pointerEvents: "box-none",
	},
	// Six tiles, the grid's padding, and a scrollbar. A card of 360 fits only five.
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
	chip: {
		paddingHorizontal: 8,
		marginHorizontal: -6,
		paddingVertical: 7,
		borderRadius: radii.small,
	},
	chipHovered: {
		backgroundColor: colors.hoverOverlay,
	},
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
