import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import {
	type RefObject,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import {
	ActivityIndicator,
	Image,
	Platform,
	Pressable,
	ScrollView,
	StyleSheet,
	TextInput,
	type TextInputInstance,
	type TextStyle,
	View,
	type ViewInstance,
} from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { errorMessage } from "@/ui/errorMessage";
import { interaction } from "@/ui/interaction";
import { BottomSheet } from "@/ui/overlays/BottomSheet";
import { Popover } from "@/ui/overlays/Popover";
import { showAlert } from "@/ui/overlays/showAlert";
import { MAX_TEXT_SCALE, Text } from "@/ui/Text";
import { colors, radii, space, typography, webTransition } from "@/ui/theme";
import {
	layerBounds,
	layerVisualBounds,
} from "../../canvas/selection/layerBounds";
import type { Rect } from "../../document/geometry";
import type { EditorHost } from "../../editorHost";
import { canvasArea } from "../../layers/base";
import { KIT_NAME_MAX_LENGTH, type SavedKit } from "../../savedKits/savedKits";
import { saveKitFromSelection } from "../../savedKits/saveKit";
import { useStore } from "../../store";
import { selectSelectedLayers } from "../../store/selectors";
import { useEditorContext } from "../editorContext";
import { useSavedKits } from "./useSavedKits";

const fieldFocusStyle =
	Platform.OS === "web"
		? ({ outlineStyle: "none" } as unknown as TextStyle)
		: null;

/**
 * The Kits sheet (BottomSheet on phone) or rail-anchored Popover (wide).
 * Stays mounted while closed so exit animations finish, while kits and the
 * save action mount only when opened.
 */
export function KitSheetOverlay({
	open,
	anchor,
	onClose,
	addImage,
	visibleArea,
	notify,
}: {
	open: boolean;
	anchor: RefObject<ViewInstance | null> | undefined;
	onClose: () => void;
	addImage: EditorHost["addImage"];
	visibleArea: () => Rect | undefined;
	notify: (message: string) => void;
}) {
	// Stable, so the sheet's swipe isn't rebuilt on every render.
	const latestClose = useRef(onClose);
	latestClose.current = onClose;
	const close = useCallback(() => latestClose.current(), []);

	const body = open ? (
		<KitSheetBody
			addImage={addImage}
			visibleArea={visibleArea}
			notify={notify}
			close={close}
		/>
	) : null;

	if (anchor) {
		return (
			<Popover
				anchor={anchor}
				label="Kits"
				open={open}
				placement="beside"
				padding="none"
				onClose={close}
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
					<BottomSheet title="Kits" closeLabel="Close" onClose={close}>
						{body}
					</BottomSheet>
				)}
			</View>
		</View>
	);
}

function KitSheetBody({
	addImage,
	visibleArea,
	notify,
	close,
}: {
	addImage: EditorHost["addImage"];
	visibleArea: () => Rect | undefined;
	notify: (message: string) => void;
	close: () => void;
}) {
	const { wide } = useEditorContext();
	const document = useStore((state) => state.document);
	const selectedLayers = useStore(selectSelectedLayers);
	const pasteLayers = useStore((state) => state.actions.pasteLayers);
	const { kits, error, insert, rename, remove } = useSavedKits();
	const [insertingId, setInsertingId] = useState<string | null>(null);
	const unlocked = selectedLayers.filter((layer) => !layer.locked);
	const canSave = unlocked.length > 0;
	const selectionKey = unlocked.map((layer) => layer.id).join(",");
	const [lastSave, setLastSave] = useState<{
		key: string;
		status: "saving" | "saved";
	} | null>(null);
	const saving = lastSave?.key === selectionKey && lastSave.status === "saving";
	const saved = lastSave?.key === selectionKey && lastSave.status === "saved";

	const saveSelection = async () => {
		if (saving || saved || unlocked.length === 0) return;
		const current = useStore.getState().document;
		if (!current) return;
		const key = selectionKey;
		setLastSave({ key, status: "saving" });
		try {
			const kit = await saveKitFromSelection(
				current,
				unlocked.map((layer) => layer.id),
				layerVisualBounds,
			);
			setLastSave({ key, status: "saved" });
			notify(`Saved "${kit.name}" to kits`);
		} catch (cause) {
			setLastSave(null);
			showAlert("Couldn't save kit", errorMessage(cause));
		}
	};

	const insertKit = async (kit: SavedKit) => {
		if (insertingId) return;
		setInsertingId(kit.id);
		try {
			const area = visibleArea() ?? canvasArea(document ?? kit);
			const copied = await insert(kit, addImage, area);
			pasteLayers(copied, layerBounds);
			close();
			notify(`Inserted ${kit.name}`);
		} catch (cause) {
			showAlert("Couldn't insert kit", errorMessage(cause));
		} finally {
			setInsertingId(null);
		}
	};

	const renameKitById = async (id: string, name: string) => {
		try {
			await rename(id, name);
		} catch (cause) {
			showAlert("Couldn't rename kit", errorMessage(cause));
		}
	};

	const removeKitById = async (id: string) => {
		try {
			await remove(id);
		} catch (cause) {
			showAlert("Couldn't delete kit", errorMessage(cause));
		}
	};

	const content =
		kits === null ? (
			<View style={styles.loading}>
				<ActivityIndicator color={colors.textSecondary} />
			</View>
		) : kits.length === 0 ? (
			<View style={styles.empty}>
				<MaterialCommunityIcons
					name="view-grid-outline"
					size={32}
					color={colors.textTertiary}
				/>
				<Text style={styles.emptyTitle}>
					{error ? "Couldn't load kits" : "No saved kits yet"}
				</Text>
				<Text style={styles.emptyMessage}>
					{error
						? error
						: "Select any layer or group and tap Save to kit to reuse it across projects."}
				</Text>
			</View>
		) : (
			<ScrollView
				style={styles.scroll}
				contentContainerStyle={styles.content}
				showsVerticalScrollIndicator={false}
				keyboardShouldPersistTaps="handled"
			>
				<View style={styles.grid}>
					{kits.map((kit) => (
						<KitCard
							key={kit.id}
							kit={kit}
							inserting={insertingId === kit.id}
							onInsert={() => void insertKit(kit)}
							onRename={renameKitById}
							onRemove={removeKitById}
						/>
					))}
				</View>
			</ScrollView>
		);

	return (
		<View style={wide ? styles.popoverBody : styles.sheetBody}>
			{canSave && (
				<View style={styles.saveBar}>
					<Pressable
						disabled={saving || saved}
						onPress={() => void saveSelection()}
						accessibilityRole="button"
						accessibilityLabel="Save selection to kit"
						accessibilityState={{ busy: saving, disabled: saving || saved }}
						style={(state) => {
							const { pressed, hovered } = interaction(state);
							return [
								styles.saveButton,
								webTransition,
								(saving || saved) && styles.inactive,
								hovered && !(saving || saved) && styles.saveButtonHovered,
								pressed && !(saving || saved) && styles.saveButtonPressed,
							];
						}}
					>
						{saving ? (
							<ActivityIndicator size="small" color={colors.textPrimary} />
						) : (
							<MaterialCommunityIcons
								name={saved ? "check" : "plus"}
								size={16}
								color={colors.textPrimary}
							/>
						)}
						<Text style={styles.saveLabel} numberOfLines={1}>
							{saving ? "Saving…" : saved ? "Saved" : "Save selection"}
						</Text>
					</Pressable>
				</View>
			)}
			{content}
		</View>
	);
}

function KitCard({
	kit,
	inserting,
	onInsert,
	onRename,
	onRemove,
}: {
	kit: SavedKit;
	inserting: boolean;
	onInsert: () => void;
	onRename: (id: string, name: string) => Promise<void>;
	onRemove: (id: string) => Promise<void>;
}) {
	const [menuOpen, setMenuOpen] = useState(false);
	const [renaming, setRenaming] = useState(false);
	const [focused, setFocused] = useState(false);
	const [draft, setDraft] = useState(kit.name);
	const inputRef = useRef<TextInputInstance>(null);

	useEffect(() => {
		if (!renaming) return;
		const input = inputRef.current;
		input?.focus();
		if (Platform.OS === "web") {
			(input as unknown as HTMLInputElement | null)?.setSelectionRange?.(
				0,
				kit.name.length,
			);
		}
	}, [renaming, kit.name.length]);

	const startRename = () => {
		setMenuOpen(false);
		setDraft(kit.name);
		setRenaming(true);
	};

	const cancelRename = () => {
		setRenaming(false);
		setFocused(false);
	};

	const commitRename = async () => {
		const next = draft.trim();
		if (next.length > 0 && next !== kit.name) {
			await onRename(kit.id, draft);
		}
		setRenaming(false);
		setFocused(false);
	};

	return (
		<View style={styles.card}>
			<Pressable
				onPress={onInsert}
				disabled={inserting}
				accessibilityRole="button"
				accessibilityLabel={`Insert ${kit.name}`}
				accessibilityState={{ busy: inserting }}
				style={(state) => {
					const { pressed } = interaction(state);
					return [
						styles.preview,
						webTransition,
						pressed && styles.previewPressed,
					];
				}}
			>
				{kit.thumbnail ? (
					<Image
						source={{ uri: kit.thumbnail }}
						resizeMode="contain"
						style={styles.thumb}
					/>
				) : (
					<MaterialCommunityIcons
						name="view-grid-outline"
						size={32}
						color={colors.textTertiary}
					/>
				)}
				{inserting && (
					<View style={styles.previewBusy}>
						<ActivityIndicator color={colors.textPrimary} />
					</View>
				)}
			</Pressable>
			<View style={styles.footer}>
				{renaming ? (
					<View style={styles.renameBlock}>
						<TextInput
							ref={inputRef}
							value={draft}
							onChangeText={setDraft}
							onFocus={() => setFocused(true)}
							onBlur={() => setFocused(false)}
							onSubmitEditing={() => void commitRename()}
							onKeyPress={(event) => {
								if (event.nativeEvent.key === "Escape") cancelRename();
							}}
							maxFontSizeMultiplier={MAX_TEXT_SCALE}
							maxLength={KIT_NAME_MAX_LENGTH}
							autoFocus
							selectTextOnFocus
							returnKeyType="done"
							autoCorrect={false}
							accessibilityLabel={`Kit name for ${kit.name}`}
							style={[
								styles.nameInput,
								focused && styles.nameInputFocused,
								fieldFocusStyle,
							]}
						/>
						<View style={styles.renameActions}>
							<Pressable
								onPress={() => void commitRename()}
								accessibilityRole="button"
								accessibilityLabel="Save name"
								style={(state) => [
									styles.renameAction,
									webTransition,
									interaction(state).hovered && styles.menuItemHovered,
								]}
							>
								<Text style={styles.renameActionLabel}>Save</Text>
							</Pressable>
							<Pressable
								onPress={cancelRename}
								accessibilityRole="button"
								accessibilityLabel="Cancel rename"
								style={(state) => [
									styles.renameAction,
									webTransition,
									interaction(state).hovered && styles.menuItemHovered,
								]}
							>
								<Text style={styles.renameActionLabel}>Cancel</Text>
							</Pressable>
						</View>
					</View>
				) : (
					<View style={styles.footerRow}>
						<View style={styles.nameColumn}>
							<Text numberOfLines={1} style={styles.name}>
								{kit.name}
							</Text>
							<View style={styles.countBadge}>
								<Text style={styles.countText} numberOfLines={1}>
									{`${kit.layerCount} ${kit.layerCount === 1 ? "layer" : "layers"}`}
								</Text>
							</View>
						</View>
						<Pressable
							hitSlop={6}
							onPress={() => setMenuOpen((shown) => !shown)}
							accessibilityRole="button"
							accessibilityLabel={`More options for ${kit.name}`}
							accessibilityState={{ expanded: menuOpen }}
							aria-expanded={menuOpen}
							style={(state) => {
								const { pressed, hovered } = interaction(state);
								return [
									styles.moreButton,
									webTransition,
									menuOpen && styles.moreButtonExpanded,
									hovered && styles.menuItemHovered,
									pressed && styles.itemPressed,
								];
							}}
						>
							<MaterialCommunityIcons
								name="dots-horizontal"
								size={18}
								color={colors.textPrimary}
							/>
						</Pressable>
					</View>
				)}
			</View>
			{menuOpen && !renaming && (
				<View style={styles.menuRow}>
					<Pressable
						onPress={startRename}
						accessibilityRole="button"
						accessibilityLabel={`Rename ${kit.name}`}
						style={(state) => {
							const { pressed, hovered } = interaction(state);
							return [
								styles.menuItem,
								webTransition,
								hovered && styles.menuItemHovered,
								pressed && styles.itemPressed,
							];
						}}
					>
						<Text style={styles.menuItemLabel}>Rename</Text>
					</Pressable>
					<Pressable
						onPress={() => {
							setMenuOpen(false);
							void onRemove(kit.id);
						}}
						accessibilityRole="button"
						accessibilityLabel={`Delete ${kit.name}`}
						style={(state) => {
							const { pressed, hovered } = interaction(state);
							return [
								styles.menuItem,
								webTransition,
								hovered && styles.menuItemHovered,
								pressed && styles.itemPressed,
							];
						}}
					>
						<Text style={[styles.menuItemLabel, styles.menuItemDanger]}>
							Delete
						</Text>
					</Pressable>
				</View>
			)}
		</View>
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
	sheetBody: {
		width: "100%",
	},
	popoverBody: {
		width: 340,
	},
	saveBar: {
		paddingHorizontal: space.sm,
		paddingTop: space.sm,
	},
	saveButton: {
		alignSelf: "flex-start",
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 6,
		minHeight: 34,
		paddingHorizontal: space.sm,
		borderRadius: radii.small,
		borderCurve: "continuous",
		backgroundColor: colors.controlFill,
	},
	saveButtonHovered: {
		backgroundColor: colors.controlFillHover,
	},
	saveButtonPressed: {
		backgroundColor: colors.controlFillPressed,
		transform: [{ scale: 0.98 }],
	},
	inactive: {
		opacity: 0.4,
	},
	saveLabel: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	scroll: {
		maxHeight: 380,
	},
	content: {
		padding: space.sm,
	},
	grid: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: space.sm,
	},
	loading: {
		padding: space.lg,
		alignItems: "center",
		justifyContent: "center",
	},
	empty: {
		paddingHorizontal: space.lg,
		paddingVertical: space.xl,
		alignItems: "center",
		gap: space.xs,
	},
	emptyTitle: {
		...typography.bodyStrong,
		color: colors.textPrimary,
		textAlign: "center",
	},
	emptyMessage: {
		...typography.label,
		color: colors.textSecondary,
		textAlign: "center",
		lineHeight: 18,
	},
	card: {
		flexGrow: 1,
		flexBasis: "40%",
		maxWidth: "48%",
		borderRadius: radii.medium,
		borderCurve: "continuous",
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
		backgroundColor: colors.background,
		overflow: "hidden",
	},
	preview: {
		height: 92,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: colors.canvasWell,
	},
	previewPressed: {
		opacity: 0.86,
	},
	thumb: {
		width: "100%",
		height: "100%",
	},
	previewBusy: {
		...StyleSheet.absoluteFill,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: colors.hoverOverlay,
	},
	footer: {
		padding: space.xs,
	},
	footerRow: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xxs,
	},
	nameColumn: {
		flex: 1,
		minWidth: 0,
		gap: 5,
	},
	name: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	countBadge: {
		alignSelf: "flex-start",
		paddingHorizontal: 6,
		paddingVertical: 1,
		borderRadius: radii.small,
		borderCurve: "continuous",
		backgroundColor: colors.controlFill,
	},
	countText: {
		...typography.caption,
		color: colors.textSecondary,
	},
	moreButton: {
		width: 26,
		height: 26,
		borderRadius: radii.small,
		alignItems: "center",
		justifyContent: "center",
	},
	moreButtonExpanded: {
		backgroundColor: colors.selectedFill,
	},
	menuItemHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	itemPressed: {
		backgroundColor: colors.pressedOverlay,
	},
	menuRow: {
		flexDirection: "row",
		gap: 2,
		paddingHorizontal: space.xxs,
		paddingBottom: space.xxs,
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: colors.border,
		paddingTop: space.xxs,
	},
	menuItem: {
		flex: 1,
		minHeight: 30,
		borderRadius: radii.small,
		alignItems: "center",
		justifyContent: "center",
	},
	menuItemLabel: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	menuItemDanger: {
		color: colors.danger,
	},
	renameBlock: {
		gap: space.xxs,
	},
	nameInput: {
		...typography.labelStrong,
		height: 30,
		paddingHorizontal: 7,
		paddingVertical: 0,
		borderRadius: radii.small,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
		backgroundColor: colors.field,
		color: colors.textPrimary,
	},
	nameInputFocused: {
		borderWidth: 2,
		borderColor: colors.textPrimary,
		paddingHorizontal: 6,
	},
	renameActions: {
		flexDirection: "row",
		gap: 2,
	},
	renameAction: {
		flex: 1,
		minHeight: 28,
		borderRadius: radii.small,
		alignItems: "center",
		justifyContent: "center",
	},
	renameActionLabel: {
		...typography.caption,
		color: colors.textPrimary,
	},
});
