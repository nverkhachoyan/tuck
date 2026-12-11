import Ionicons from "@expo/vector-icons/Ionicons";
import { type ReactNode, useState } from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	ScrollView,
	StyleSheet,
	Text,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Size } from "@/editor/core";
import { PRESETS } from "@/projects/canvasSize";
import { Button } from "@/ui/controls/Button";
import { compactControls } from "@/ui/density";
import { interaction } from "@/ui/interaction";
import { useTooltip } from "@/ui/overlays/Tooltip";
import {
	colors,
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
							style={[styles.rowDetail, more && styles.hidden]}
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

// The preset's shape, its longer side `GLYPH` long.
function RatioGlyph({ width, height }: Size) {
	const scale = GLYPH / Math.max(width, height);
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
	// iOS can keep the box measured in the stand-in font, wider than these.
	rowDetail: {
		...typography.numeral,
		color: colors.textSecondary,
		textAlign: "right",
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
});
