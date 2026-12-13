import Ionicons from "@expo/vector-icons/Ionicons";
import { type ReactNode, useState } from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	ScrollView,
	StyleSheet,
	useWindowDimensions,
	View,
	type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Size } from "@/editor/core";
import { PRESETS } from "@/projects/canvasSize";
import { Button } from "@/ui/controls/Button";
import { compactControls } from "@/ui/density";
import { interaction } from "@/ui/interaction";
import { BottomSheet } from "@/ui/overlays/BottomSheet";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { MAX_TEXT_SCALE, Text } from "@/ui/Text";
import {
	colors,
	floatingShadow,
	NUMERAL_FAMILY,
	radii,
	space,
	typography,
	webTransition,
} from "@/ui/theme";
import { useFontReady } from "@/ui/useFontReady";
import { AboutLinks } from "./AboutLinks";
import { START_PANEL_WIDTH } from "./projectGrid";
import type { HomeBusyAction } from "./useHomeProjects";

const GLYPH = 16;
const TILE_GLYPH = 24;
// "Landscape" and its tile's padding.
const TILE_MIN_WIDTH = 72;
const SHEET_MAX_WIDTH = 560;
const PLUS_SIZE = 60;
// Room under the last project so the floating + doesn't cover it.
export const NEW_PROJECT_CLEARANCE = PLUS_SIZE + space.md * 2;

const FOOT_NOTE =
	Platform.OS === "web"
		? "Drop an image anywhere to open it. Projects stay in this browser."
		: "Projects stay on this device.";

/** Home's ways to start, docked left from 768 pt. */
export function StartPanel({
	busyAction,
	blocked,
	onChoosePhoto,
	onPaste,
	onPreset,
	onPresetSettings,
	onCustomSize,
}: {
	busyAction: HomeBusyAction;
	blocked: boolean;
	onChoosePhoto: () => void;
	onPaste: () => void;
	onPreset: (size: Size, key: string) => void;
	onPresetSettings: (size: Size) => void;
	onCustomSize: () => void;
}) {
	const { bottom } = useSafeAreaInsets();
	return (
		<View style={styles.panel}>
			<ScrollView
				contentContainerStyle={[
					styles.content,
					{ paddingBottom: space.md + bottom },
				]}
				showsVerticalScrollIndicator={false}
			>
				<Text style={styles.heading} accessibilityRole="header">
					New
				</Text>
				<View style={styles.actions}>
					<Button
						label="Open a photo"
						icon="images-outline"
						variant="primary"
						shortcut="mod+O"
						busy={busyAction === "choose"}
						disabled={blocked}
						onPress={onChoosePhoto}
					/>
					<Button
						label="Paste"
						icon="clipboard-outline"
						shortcut="mod+V"
						busy={busyAction === "paste"}
						disabled={blocked}
						onPress={onPaste}
					/>
				</View>
				<Text style={styles.section} accessibilityRole="header">
					Blank canvas
				</Text>
				<View>
					{PRESETS.map((preset) => (
						<StartRow
							key={preset.name}
							glyph={<RatioGlyph width={preset.width} height={preset.height} />}
							label={preset.name}
							detail={`${preset.width} × ${preset.height}`}
							accessibilityLabel={`${preset.name} canvas, ${preset.width} by ${preset.height}`}
							busy={busyAction === `canvas:${preset.name}`}
							disabled={blocked}
							onPress={() => onPreset(preset, preset.name)}
							onMore={() => onPresetSettings(preset)}
						/>
					))}
					<StartRow
						glyph={
							<Ionicons
								name="options-outline"
								size={GLYPH}
								color={colors.textPrimary}
							/>
						}
						label="Custom size…"
						disabled={blocked}
						onPress={onCustomSize}
					/>
				</View>
				<View style={styles.foot}>
					<Text style={styles.note}>{FOOT_NOTE}</Text>
					<AboutLinks align="start" />
				</View>
			</ScrollView>
		</View>
	);
}

/** The ways to start under 768 pt, in the sheet the floating + opens. */
export function StartSheet({
	busyAction,
	blocked,
	onClose,
	onChoosePhoto,
	onPaste,
	onPreset,
	onCustomSize,
}: {
	busyAction: HomeBusyAction;
	blocked: boolean;
	onClose: () => void;
	onChoosePhoto: () => void;
	onPaste: () => void;
	onPreset: (size: Size, key: string) => void;
	onCustomSize: () => void;
}) {
	const { width, fontScale } = useWindowDimensions();
	const fourAcross =
		Math.min(width, SHEET_MAX_WIDTH) - space.md * 2 >=
		TILE_MIN_WIDTH * Math.min(fontScale, MAX_TEXT_SCALE) * 4 + space.xs * 3;
	// Two by two when larger text leaves no room, never three and one.
	const tileWidth: ViewStyle = { flexBasis: fourAcross ? "20%" : "40%" };
	return (
		<BottomSheet title="New project" closeLabel="Close" onClose={onClose}>
			<ScrollView
				contentContainerStyle={styles.sheetContent}
				showsVerticalScrollIndicator={false}
			>
				<View style={styles.actions}>
					<Button
						label="Open a photo"
						icon="images-outline"
						variant="primary"
						size="large"
						busy={busyAction === "choose"}
						disabled={blocked}
						onPress={onChoosePhoto}
					/>
					<Button
						label="Paste"
						icon="clipboard-outline"
						shortcut="mod+V"
						busy={busyAction === "paste"}
						disabled={blocked}
						onPress={onPaste}
					/>
				</View>
				<Text style={styles.section} accessibilityRole="header">
					Blank canvas
				</Text>
				<View style={styles.tiles}>
					{PRESETS.map((preset) => (
						<PresetTile
							key={preset.name}
							size={preset}
							label={preset.name}
							style={tileWidth}
							busy={busyAction === `canvas:${preset.name}`}
							disabled={blocked}
							onPress={() => onPreset(preset, preset.name)}
						/>
					))}
				</View>
				<View style={styles.sheetRows}>
					<StartRow
						glyph={
							<Ionicons
								name="options-outline"
								size={GLYPH}
								color={colors.textPrimary}
							/>
						}
						label="Custom size and fill…"
						disabled={blocked}
						onPress={onCustomSize}
					/>
				</View>
			</ScrollView>
		</BottomSheet>
	);
}

function PresetTile({
	size,
	label,
	style,
	busy,
	disabled,
	onPress,
}: {
	size: Size;
	label: string;
	style: ViewStyle;
	busy: boolean;
	disabled: boolean;
	onPress: () => void;
}) {
	const numeralsReady = useFontReady(NUMERAL_FAMILY);
	return (
		<Pressable
			disabled={disabled || busy}
			onPress={onPress}
			accessibilityRole="button"
			accessibilityLabel={`${label} canvas, ${size.width} by ${size.height}`}
			accessibilityState={{ disabled: disabled || busy, busy }}
			style={(state) => {
				const { pressed, hovered } = interaction(state);
				return [
					styles.tile,
					style,
					webTransition,
					hovered && !disabled && styles.tileHovered,
					pressed && styles.tilePressed,
					disabled && !busy && styles.rowDisabled,
				];
			}}
		>
			<View style={styles.tileGlyph}>
				{busy ? (
					<ActivityIndicator size="small" color={colors.textPrimary} />
				) : (
					<RatioGlyph
						width={size.width}
						height={size.height}
						side={TILE_GLYPH}
					/>
				)}
			</View>
			<Text style={styles.tileLabel} numberOfLines={1}>
				{label}
			</Text>
			<Text key={String(numeralsReady)} style={styles.rowDetail}>
				{size.width} × {size.height}
			</Text>
		</Pressable>
	);
}

/** Home's one round ink action, bottom right under 768 pt. */
export function NewProjectButton({
	disabled,
	onPress,
}: {
	disabled: boolean;
	onPress: () => void;
}) {
	const { bottom } = useSafeAreaInsets();
	const { anchor, tooltip } = useTooltip("New project");
	return (
		<>
			<Pressable
				{...anchor}
				disabled={disabled}
				onPress={onPress}
				accessibilityRole="button"
				accessibilityLabel="New project"
				accessibilityState={{ disabled }}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.plus,
						{ bottom: space.md + bottom },
						webTransition,
						hovered && styles.plusHovered,
						pressed && styles.plusPressed,
						disabled && styles.rowDisabled,
					];
				}}
			>
				<Ionicons name="add" size={32} color={colors.onPrimary} />
			</Pressable>
			{tooltip}
		</>
	);
}

function StartRow({
	glyph,
	label,
	detail,
	accessibilityLabel,
	busy = false,
	disabled,
	onPress,
	onMore,
}: {
	glyph: ReactNode;
	label: string;
	detail?: string;
	accessibilityLabel?: string;
	busy?: boolean;
	disabled: boolean;
	onPress: () => void;
	// Shown as ⋯ in place of the detail while a mouse is over the row.
	onMore?: () => void;
}) {
	const numeralsReady = useFontReady(NUMERAL_FAMILY);
	const [pointerOver, setPointerOver] = useState(false);
	const more = pointerOver && onMore && !disabled && !busy;
	return (
		<View
			style={styles.rowSlot}
			onPointerEnter={(event) => {
				if (event.nativeEvent.pointerType === "mouse") setPointerOver(true);
			}}
			onPointerLeave={() => setPointerOver(false)}
		>
			<Pressable
				disabled={disabled || busy}
				onPress={onPress}
				accessibilityRole="button"
				accessibilityLabel={accessibilityLabel ?? label}
				accessibilityState={{ disabled: disabled || busy, busy }}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.row,
						webTransition,
						hovered && !disabled && styles.rowHovered,
						pressed && styles.rowPressed,
						disabled && !busy && styles.rowDisabled,
					];
				}}
			>
				<View style={styles.glyph}>{glyph}</View>
				<Text style={styles.rowLabel} numberOfLines={1}>
					{label}
				</Text>
				{busy ? (
					<ActivityIndicator size="small" color={colors.textPrimary} />
				) : (
					detail && (
						<Text
							key={String(numeralsReady)}
							style={[
								styles.rowDetail,
								!numeralsReady && styles.standIn,
								more && styles.hidden,
							]}
						>
							{detail}
						</Text>
					)
				)}
			</Pressable>
			{more && <MoreButton label={label} onPress={onMore} />}
		</View>
	);
}

function MoreButton({
	label,
	onPress,
}: {
	label: string;
	onPress: () => void;
}) {
	const { anchor, tooltip } = useTooltip("Size and fill");
	return (
		<>
			<Pressable
				{...anchor}
				onPress={onPress}
				accessibilityRole="button"
				accessibilityLabel={`${label} size and fill`}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.more,
						webTransition,
						hovered && styles.rowHovered,
						pressed && styles.rowPressed,
					];
				}}
			>
				<Ionicons
					name="ellipsis-horizontal"
					size={16}
					color={colors.textPrimary}
				/>
			</Pressable>
			{tooltip}
		</>
	);
}

// The preset's shape, its longer side `side` long.
function RatioGlyph({ width, height, side = GLYPH }: Size & { side?: number }) {
	const scale = side / Math.max(width, height);
	return (
		<View
			style={[
				styles.ratio,
				{
					width: Math.round(width * scale),
					height: Math.round(height * scale),
				},
			]}
		/>
	);
}

const styles = StyleSheet.create({
	panel: {
		width: START_PANEL_WIDTH,
		backgroundColor: colors.background,
		borderRightWidth: StyleSheet.hairlineWidth,
		borderRightColor: colors.border,
	},
	content: {
		flexGrow: 1,
		padding: space.md,
	},
	heading: {
		...typography.title,
		color: colors.textPrimary,
		marginBottom: space.sm,
	},
	actions: {
		gap: space.xs,
	},
	section: {
		...typography.labelStrong,
		color: colors.textSecondary,
		marginTop: space.lg,
		marginBottom: space.xxs,
	},
	rowSlot: {
		marginHorizontal: -space.xs,
		justifyContent: "center",
	},
	row: {
		minHeight: compactControls ? 36 : 44,
		flexDirection: "row",
		alignItems: "center",
		gap: space.sm,
		paddingHorizontal: space.xs,
		borderRadius: radii.small,
	},
	more: {
		position: "absolute",
		right: 2,
		width: 32,
		height: compactControls ? 28 : 36,
		alignItems: "center",
		justifyContent: "center",
		borderRadius: radii.small,
	},
	hidden: {
		opacity: 0,
	},
	rowHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	rowPressed: {
		backgroundColor: colors.pressedOverlay,
	},
	rowDisabled: {
		opacity: 0.4,
	},
	glyph: {
		width: GLYPH,
		height: GLYPH,
		alignItems: "center",
		justifyContent: "center",
	},
	ratio: {
		borderWidth: 1.5,
		borderColor: colors.textPrimary,
		borderRadius: 2,
	},
	rowLabel: {
		...typography.labelStrong,
		flex: 1,
		color: colors.textPrimary,
	},
	rowDetail: {
		...typography.numeral,
		color: colors.textSecondary,
	},
	// iOS would keep the stand-in font's wider box and cut the label short.
	standIn: {
		fontFamily: undefined,
	},
	foot: {
		marginTop: "auto",
		paddingTop: space.lg,
		gap: space.xs,
	},
	note: {
		...typography.caption,
		lineHeight: 17,
		color: colors.textSecondary,
	},
	sheetContent: {
		width: "100%",
		maxWidth: SHEET_MAX_WIDTH,
		alignSelf: "center",
		padding: space.md,
	},
	tiles: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: space.xs,
	},
	tile: {
		flexGrow: 1,
		alignItems: "center",
		gap: 2,
		paddingVertical: space.sm,
		paddingHorizontal: space.xxs,
		borderRadius: radii.small,
		borderWidth: 1,
		borderColor: colors.border,
		backgroundColor: colors.surface,
	},
	tileHovered: {
		backgroundColor: colors.surfaceHover,
		borderColor: colors.borderStrong,
	},
	tilePressed: {
		backgroundColor: colors.surfacePressed,
		transform: [{ scale: 0.98 }],
	},
	tileGlyph: {
		height: TILE_GLYPH + space.xs,
		alignItems: "center",
		justifyContent: "center",
	},
	tileLabel: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	sheetRows: {
		marginTop: space.sm,
	},
	plus: {
		position: "absolute",
		right: space.md,
		width: PLUS_SIZE,
		height: PLUS_SIZE,
		alignItems: "center",
		justifyContent: "center",
		borderRadius: 18,
		borderCurve: "continuous",
		backgroundColor: colors.primary,
		boxShadow: floatingShadow,
	},
	plusHovered: {
		backgroundColor: colors.primaryHover,
	},
	plusPressed: {
		backgroundColor: colors.primaryPressed,
		transform: [{ scale: 0.98 }],
	},
});
