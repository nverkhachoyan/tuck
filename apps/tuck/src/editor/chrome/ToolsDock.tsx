import { type RefObject, useEffect, useRef, useState } from "react";
import {
	BackHandler,
	Platform,
	Pressable,
	ScrollView,
	StyleSheet,
	type TextStyle,
	View,
	type ViewInstance,
} from "react-native";
import { FadeRow, MeasuredItem } from "@/ui/controls/FadeRow";
import { interaction } from "@/ui/interaction";
import { BottomSheet } from "@/ui/overlays/BottomSheet";
import { FadePresence } from "@/ui/overlays/FadePresence";
import { Text } from "@/ui/Text";
import {
	colors,
	radii,
	space,
	thumbShadow,
	typography,
	webTransition,
} from "@/ui/theme";
import { PenGlyph } from "../controls/PenGlyph";
import { ToolButton } from "../controls/ToolButton";
import { ToolGlyph } from "../controls/ToolGlyph";
import type { ToolSection, ToolStarters } from "../controls/toolList";
import { isSpotlightTool, phoneDockTabMode } from "./editorChrome";
import { LayersButton, type LayersToggle } from "./HeaderActions";
import { ToolSections } from "./ToolSections";
import { ToolFlyoutPopover } from "./ToolsPanel";

const oneLineTab =
	Platform.OS === "web"
		? undefined
		: ({
				adjustsFontSizeToFit: true,
				minimumFontScale: 0.8,
			} as const);
const unwrapped =
	Platform.OS === "web"
		? ({ whiteSpace: "nowrap" } as unknown as TextStyle)
		: null;

/**
 * Fixed-height hybrid idle dock for narrow windows (< 1024 pt):
 * - Category row: recessed `segmentTrack` + lifted `segmentThumb` with a 2.5 px
 *   `#FFD21F` active underline when `sections.length <= 4`, auto-upgrading to a
 *   scrollable `FadeRow` pill strip + pinned `⊞` All Tools sheet button above 4.
 * - Tool row: horizontally scrollable `FadeRow` of >= 48 pt tool tiles (with
 *   tonal `colors.selectedFill` spotlighting on Find and Remove BG) beside a
 *   hairline divider and pinned thumb-arc `Layers (N)` button on `< 900 pt`.
 */
export function ToolsDock({
	sections,
	activeTab,
	onSelectTab,
	busy,
	startTool,
	layers,
	onOpenAllTools,
}: {
	sections: readonly ToolSection[];
	activeTab: string | null;
	onSelectTab: (title: string) => void;
	busy: readonly string[];
	startTool: ToolStarters;
	layers?: LayersToggle;
	onOpenAllTools?: () => void;
}) {
	const [flyoutOpenId, setFlyoutOpenId] = useState<string | null>(null);
	const localRefs = useRef<Record<string, RefObject<ViewInstance | null>>>({});

	const getRef = (id: string): RefObject<ViewInstance | null> => {
		if (!localRefs.current[id]) {
			localRefs.current[id] = { current: null };
		}
		return localRefs.current[id];
	};

	const activeSection =
		sections.find((section) => section.title === activeTab) ??
		sections[0] ??
		null;
	const tabMode = phoneDockTabMode(sections.length);
	const activeFlyoutEntry = activeSection?.tools.find(
		(entry) => entry.id === flyoutOpenId,
	);
	const selectTab = (title: string) => {
		setFlyoutOpenId(null);
		onSelectTab(title);
	};

	return (
		<View style={styles.dock}>
			{sections.length > 0 && (
				<View style={styles.tabRow}>
					{tabMode === "segmented" ? (
						<View
							style={styles.segmentTrack}
							accessibilityRole="tablist"
							accessibilityLabel="Tool categories"
						>
							{sections.map((section) => {
								const selected = section.title === activeSection?.title;
								return (
									<Pressable
										key={section.title}
										hitSlop={{ top: 6, bottom: 6 }}
										onPress={() => selectTab(section.title)}
										accessibilityRole="tab"
										accessibilityLabel={section.title}
										accessibilityState={{ selected }}
										aria-selected={selected}
										style={(state) => {
											const { hovered, pressed } = interaction(state);
											return [
												styles.segmentTab,
												webTransition,
												selected
													? styles.segmentTabActive
													: [
															hovered && styles.tabHovered,
															pressed && styles.tabPressed,
														],
											];
										}}
									>
										<Text
											numberOfLines={1}
											{...oneLineTab}
											style={[
												styles.tabLabel,
												selected && styles.tabLabelActive,
											]}
										>
											{section.title}
										</Text>
										{selected && (
											<View pointerEvents="none" style={styles.tabUnderline} />
										)}
									</Pressable>
								);
							})}
						</View>
					) : (
						<View style={styles.scrollableTabsRow}>
							<FadeRow
								style={styles.pillStrip}
								contentStyle={styles.pillStripContent}
							>
								{sections.map((section) => {
									const selected = section.title === activeSection?.title;
									return (
										<MeasuredItem key={section.title} chosen={selected}>
											<Pressable
												hitSlop={{ top: 6, bottom: 6 }}
												onPress={() => selectTab(section.title)}
												accessibilityRole="tab"
												accessibilityLabel={section.title}
												accessibilityState={{ selected }}
												aria-selected={selected}
												style={(state) => {
													const { hovered, pressed } = interaction(state);
													return [
														styles.pillTab,
														webTransition,
														selected
															? styles.pillTabActive
															: [
																	hovered && styles.pillTabHovered,
																	pressed && styles.pillTabPressed,
																],
													];
												}}
											>
												<Text
													numberOfLines={1}
													style={[
														styles.tabLabel,
														unwrapped,
														selected && styles.tabLabelActive,
													]}
												>
													{section.title}
												</Text>
												{selected && (
													<View
														pointerEvents="none"
														style={styles.tabUnderline}
													/>
												)}
											</Pressable>
										</MeasuredItem>
									);
								})}
							</FadeRow>
							{onOpenAllTools && (
								<Pressable
									hitSlop={6}
									onPress={onOpenAllTools}
									accessibilityRole="button"
									accessibilityLabel="All tools"
									style={(state) => {
										const { hovered, pressed } = interaction(state);
										return [
											styles.allToolsBtn,
											webTransition,
											hovered && styles.allToolsHovered,
											pressed && styles.allToolsPressed,
										];
									}}
								>
									<ToolGlyph
										icon="ion:grid-outline"
										size={18}
										color={colors.textPrimary}
									/>
								</Pressable>
							)}
						</View>
					)}
				</View>
			)}

			<View style={styles.toolRow}>
				<FadeRow
					key={activeSection?.title ?? "empty"}
					style={styles.toolStrip}
					contentStyle={styles.toolStripContent}
				>
					{(activeSection?.tools ?? []).map((entry) => {
						const hasFlyout = Boolean(
							entry.variants && entry.variants.length > 0,
						);
						const penGlyph = entry.penGlyph;
						return (
							<MeasuredItem key={entry.id}>
								<ToolButton
									label={entry.label}
									icon={entry.icon}
									glyph={
										penGlyph
											? (ink) => <PenGlyph {...penGlyph} ink={ink} size={22} />
											: undefined
									}
									shortcut={entry.key}
									singleLine
									spotlight={isSpotlightTool(entry.id)}
									open={hasFlyout ? flyoutOpenId === entry.id : undefined}
									busy={busy.includes(entry.id)}
									buttonRef={getRef(entry.id)}
									hasFlyout={hasFlyout}
									chosenFill="ink"
									onFlyout={
										hasFlyout ? () => setFlyoutOpenId(entry.id) : undefined
									}
									onPress={startTool[entry.id]}
								/>
							</MeasuredItem>
						);
					})}
				</FadeRow>

				{layers && (
					<View style={styles.layersSlot}>
						<View style={styles.divider} />
						<LayersButton {...layers} variant="tile" />
					</View>
				)}
			</View>

			{activeFlyoutEntry && (
				<ToolFlyoutPopover
					entry={activeFlyoutEntry}
					anchor={getRef(activeFlyoutEntry.id)}
					placement="above"
					onClose={() => setFlyoutOpenId(null)}
				/>
			)}
		</View>
	);
}

/**
 * BottomSheet fallback displaying every category via `ToolSections` when more
 * than 4 sections exist and the user taps the pinned `⊞` All Tools button.
 */
export function AllToolsSheet({
	open,
	sections,
	busy,
	hasImage,
	onPick,
	onClose,
}: {
	open: boolean;
	sections: readonly ToolSection[];
	busy: readonly string[];
	hasImage: boolean;
	onPick: (id: string) => void;
	onClose: () => void;
}) {
	useEffect(() => {
		if (!open || Platform.OS !== "android") return;
		const subscription = BackHandler.addEventListener(
			"hardwareBackPress",
			() => {
				onClose();
				return true;
			},
		);
		return () => subscription.remove();
	}, [open, onClose]);

	return (
		<View style={styles.sheetArea} accessibilityViewIsModal={open}>
			<View
				pointerEvents={open ? "auto" : "none"}
				style={StyleSheet.absoluteFill}
			>
				<FadePresence
					open={open}
					enterDuration={200}
					exitDuration={150}
					style={StyleSheet.absoluteFill}
				>
					<Pressable
						style={[StyleSheet.absoluteFill, styles.scrim]}
						onPress={onClose}
						accessibilityLabel="Close all tools"
					/>
				</FadePresence>
			</View>
			<View style={styles.sheetColumn}>
				{open && (
					<BottomSheet
						title="All tools"
						closeLabel="Close all tools"
						onClose={onClose}
					>
						<ScrollView
							showsVerticalScrollIndicator={false}
							contentContainerStyle={styles.sheetContent}
						>
							<ToolSections
								sections={sections}
								busy={busy}
								hasImage={hasImage}
								onPick={onPick}
							/>
						</ScrollView>
					</BottomSheet>
				)}
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	dock: {
		flex: 1,
		justifyContent: "space-between",
	},
	tabRow: {
		paddingTop: space.xs,
		paddingHorizontal: space.sm,
	},
	segmentTrack: {
		flexDirection: "row",
		gap: 3,
		padding: 3,
		borderRadius: radii.small + 2,
		borderCurve: "continuous",
		backgroundColor: colors.segmentTrack,
	},
	segmentTab: {
		flex: 1,
		minWidth: 0,
		minHeight: 32,
		paddingHorizontal: space.xxs,
		paddingTop: 4,
		paddingBottom: 6,
		borderRadius: radii.small - 1,
		borderCurve: "continuous",
		alignItems: "center",
		justifyContent: "center",
	},
	segmentTabActive: {
		backgroundColor: colors.segmentThumb,
		boxShadow: thumbShadow,
	},
	tabHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	tabPressed: {
		backgroundColor: colors.pressedOverlay,
	},
	tabLabel: {
		...typography.caption,
		color: colors.textSecondary,
		textAlign: "center",
	},
	tabLabelActive: {
		fontWeight: "600",
		color: colors.textPrimary,
	},
	// One Marker Rule: highlighter yellow lives on the active category underline.
	tabUnderline: {
		position: "absolute",
		bottom: 2,
		width: 22,
		height: 2.5,
		borderRadius: 1.5,
		alignSelf: "center",
		backgroundColor: colors.highlight,
	},
	scrollableTabsRow: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
	},
	pillStrip: {
		flex: 1,
		minWidth: 0,
	},
	pillStripContent: {
		flexDirection: "row",
		alignItems: "center",
		gap: 6,
		paddingVertical: 3,
	},
	pillTab: {
		minHeight: 32,
		paddingHorizontal: space.sm,
		paddingTop: 4,
		paddingBottom: 6,
		borderRadius: radii.small,
		borderCurve: "continuous",
		backgroundColor: colors.segmentTrack,
		alignItems: "center",
		justifyContent: "center",
	},
	pillTabActive: {
		backgroundColor: colors.segmentThumb,
		boxShadow: thumbShadow,
	},
	pillTabHovered: {
		backgroundColor: colors.controlFillHover,
	},
	pillTabPressed: {
		backgroundColor: colors.controlFillPressed,
	},
	allToolsBtn: {
		width: 36,
		height: 32,
		borderRadius: radii.small,
		borderCurve: "continuous",
		backgroundColor: colors.controlFill,
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
	},
	allToolsHovered: {
		backgroundColor: colors.controlFillHover,
	},
	allToolsPressed: {
		backgroundColor: colors.controlFillPressed,
		transform: [{ scale: 0.94 }],
	},
	toolRow: {
		flex: 1,
		flexDirection: "row",
		alignItems: "center",
	},
	toolStrip: {
		flex: 1,
		minWidth: 0,
	},
	toolStripContent: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
		paddingHorizontal: space.sm,
		paddingVertical: space.xxs,
	},
	layersSlot: {
		flexDirection: "row",
		alignItems: "center",
		flexShrink: 0,
		paddingRight: space.xs,
	},
	divider: {
		width: StyleSheet.hairlineWidth,
		height: 44,
		marginRight: space.xs,
		backgroundColor: colors.borderStrong,
	},
	sheetArea: {
		...StyleSheet.absoluteFill,
		justifyContent: "flex-end",
		pointerEvents: "box-none",
	},
	scrim: {
		backgroundColor: colors.sheetScrim,
	},
	sheetColumn: {
		maxHeight: "70%",
		justifyContent: "flex-end",
		pointerEvents: "box-none",
	},
	sheetContent: {
		width: "100%",
		maxWidth: 560,
		alignSelf: "center",
		paddingHorizontal: space.xs,
		paddingTop: space.xxs,
		paddingBottom: space.md,
	},
});
