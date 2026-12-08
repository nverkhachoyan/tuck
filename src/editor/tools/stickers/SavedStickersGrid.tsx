import Ionicons from "@expo/vector-icons/Ionicons";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useState } from "react";
import {
	ActivityIndicator,
	Image,
	type ImageSourcePropType,
	Pressable,
	StyleSheet,
	Text,
	View,
} from "react-native";
import Animated, { ZoomIn } from "react-native-reanimated";
import { interaction } from "@/ui/interaction";
import { showAlert } from "@/ui/overlays/showAlert";
import { colors, radii, typography, webTransition } from "@/ui/theme";
import type { ShownSticker } from "./useSavedStickers";

export const TILE = 56;

export type SavedStickerProps = {
	// Null while they load.
	savedStickers: ShownSticker[] | null;
	savedError: string | null;
	onAddSaved: (sticker: ShownSticker) => void;
	onSaveNew: () => void;
	onDeleteSaved: (sticker: ShownSticker) => void;
};

/**
 * The Yours tab: a tile that makes a new sticker, then the saved ones, with
 * a word on what they are while there are none.
 */
export function SavedStickers({
	savedStickers,
	savedError,
	onAddSaved,
	onSaveNew,
	onDeleteSaved,
	tileWidth,
}: SavedStickerProps & { tileWidth: number }) {
	const confirmDelete = (sticker: ShownSticker) =>
		showAlert(
			"Delete sticker?",
			"It's removed from your stickers. Projects that use it keep it.",
			[
				{ text: "Cancel", style: "cancel" },
				{
					text: "Delete",
					style: "destructive",
					onPress: () => onDeleteSaved(sticker),
				},
			],
		);

	return (
		<>
			<Pressable
				onPress={onSaveNew}
				accessibilityRole="button"
				accessibilityLabel="New sticker from an image"
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.tile,
						styles.newTile,
						{ width: tileWidth },
						webTransition,
						hovered && styles.hovered,
						pressed && styles.tilePressed,
					];
				}}
			>
				<MaterialCommunityIcons
					name="plus"
					size={26}
					color={colors.textPrimary}
				/>
			</Pressable>
			{savedStickers === null ? (
				<View style={[styles.tile, { width: tileWidth }]}>
					<ActivityIndicator color={colors.textSecondary} />
				</View>
			) : (
				savedStickers.map((sticker) => (
					<StickerTile
						key={sticker.id}
						label="Your sticker"
						source={{ uri: sticker.url }}
						width={tileWidth}
						onPress={() => onAddSaved(sticker)}
						onDelete={() => confirmDelete(sticker)}
					/>
				))
			)}
			{(savedError || savedStickers?.length === 0) && (
				<Text style={styles.hint}>
					{savedError
						? `Couldn't load your stickers. ${savedError}`
						: "Keep an image you use often as a sticker: add one here, or select a photo on the canvas and tap Sticker."}
				</Text>
			)}
		</>
	);
}

/**
 * A sticker to add. With `onDelete`, a long press deletes it, as does a
 * button a mouse brings up over its corner on web.
 */
export function StickerTile({
	label,
	source,
	width,
	onPress,
	onDelete,
}: {
	label: string;
	source: ImageSourcePropType;
	width: number;
	onPress: () => void;
	onDelete?: () => void;
}) {
	// Tracked around the tile and its button together, so moving onto the
	// button doesn't hide it.
	const [pointerOver, setPointerOver] = useState(false);
	return (
		<View
			style={{ width }}
			onPointerEnter={(event) => {
				if (event.nativeEvent.pointerType === "mouse") setPointerOver(true);
			}}
			onPointerLeave={() => setPointerOver(false)}
		>
			<Pressable
				onPress={onPress}
				onLongPress={onDelete}
				accessibilityRole="button"
				accessibilityLabel={label}
				accessibilityActions={
					onDelete ? [{ name: "delete", label: "Delete" }] : undefined
				}
				onAccessibilityAction={(event) => {
					if (event.nativeEvent.actionName === "delete") onDelete?.();
				}}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.tile,
						webTransition,
						hovered && styles.hovered,
						pressed && styles.tilePressed,
					];
				}}
			>
				<Image source={source} resizeMode="contain" style={styles.sticker} />
			</Pressable>
			{onDelete && pointerOver && (
				<Animated.View
					entering={ZoomIn.duration(160)}
					style={styles.deleteBadge}
				>
					<Pressable
						hitSlop={4}
						onPress={onDelete}
						accessibilityRole="button"
						accessibilityLabel="Delete sticker"
						style={(state) => [
							styles.deleteButton,
							webTransition,
							(interaction(state).hovered || state.pressed) &&
								styles.deleteButtonHovered,
						]}
					>
						<Ionicons name="close" size={14} color={colors.textPrimary} />
					</Pressable>
				</Animated.View>
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	hovered: {
		backgroundColor: colors.surfacePressed,
	},
	tile: {
		height: TILE,
		alignItems: "center",
		justifyContent: "center",
		borderRadius: radii.medium,
		borderCurve: "continuous",
	},
	tilePressed: {
		transform: [{ scale: 0.88 }],
	},
	newTile: {
		borderWidth: 1,
		borderStyle: "dashed",
		borderColor: colors.borderStrong,
	},
	deleteBadge: {
		position: "absolute",
		top: -4,
		right: -4,
	},
	deleteButton: {
		width: 22,
		height: 22,
		borderRadius: 11,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: colors.surfacePressed,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.borderStrong,
	},
	deleteButtonHovered: {
		backgroundColor: colors.danger,
		borderColor: colors.danger,
	},
	hint: {
		...typography.label,
		width: "100%",
		paddingHorizontal: 4,
		paddingTop: 8,
		lineHeight: 18,
		color: colors.textSecondary,
	},
	sticker: {
		width: 44,
		height: 44,
	},
});
