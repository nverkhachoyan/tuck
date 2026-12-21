import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps, ReactNode } from "react";
import {
	ActivityIndicator,
	Platform,
	Pressable,
	StyleSheet,
	View,
} from "react-native";
import { Button } from "@/ui/controls/Button";
import { interaction } from "@/ui/interaction";
import { useTooltip } from "@/ui/overlays/Tooltip";
import { Text } from "@/ui/Text";
import {
	colors,
	fonts,
	radii,
	space,
	typography,
	webTransition,
} from "@/ui/theme";
import { useFontReady } from "@/ui/useFontReady";
import { HOME_MAX_WIDTH } from "./projectGrid";
import type { HomeBusyAction } from "./useHomeProjects";

// The web export renders its HTML ahead of time, with no projects to list, so it
// always shows the hero. `window` is defined on native too.
export const prerendering =
	Platform.OS === "web" && typeof window === "undefined";

const PHOTO_LABEL = Platform.OS === "web" ? "Upload photo" : "Open photo";

/** Empty Home: wordmark, tagline, and the three ways to start, mid-mat. */
export function HomeHero({
	wide = false,
	busyAction,
	blocked,
	onChoosePhoto,
	onPaste,
	onEmptyCanvas,
	onFromTemplate,
	onImportProject,
}: {
	wide?: boolean;
	busyAction: HomeBusyAction;
	blocked: boolean;
	onChoosePhoto: () => void;
	onPaste: () => void;
	onEmptyCanvas: () => void;
	onFromTemplate: () => void;
	onImportProject: () => void;
}) {
	if (wide) {
		return (
			<View style={styles.hero}>
				<View style={styles.wideColumn}>
					<Wordmark size={48} />
					<Tagline onMat />
					<View style={styles.wideActions}>
						<CompactAction
							label={PHOTO_LABEL}
							icon="images-outline"
							primary
							shortcut="mod+O"
							busy={busyAction === "choose"}
							disabled={blocked}
							onPress={onChoosePhoto}
						/>
						<CompactAction
							label="From clipboard"
							icon="clipboard-outline"
							shortcut="mod+V"
							busy={busyAction === "paste"}
							disabled={blocked}
							onPress={onPaste}
						/>
						<CompactAction
							label="Empty canvas…"
							icon="square-outline"
							disabled={blocked}
							onPress={onEmptyCanvas}
						/>
						<CompactAction
							label="From template…"
							icon="layers-outline"
							disabled={blocked}
							onPress={onFromTemplate}
						/>
						<CompactAction
							label="Import .tuck…"
							icon="archive-outline"
							busy={busyAction === "import"}
							disabled={blocked}
							onPress={onImportProject}
						/>
					</View>
				</View>
			</View>
		);
	}
	return (
		<View style={styles.hero}>
			<View style={styles.heroColumn}>
				<View style={styles.heroTitle}>
					<Wordmark size={60} />
					<Tagline onMat />
				</View>
				<View style={styles.start}>
					<Button
						label={PHOTO_LABEL}
						icon="images-outline"
						variant="primary"
						size="large"
						busy={busyAction === "choose"}
						disabled={blocked}
						onPress={onChoosePhoto}
					/>
					<View style={styles.startSecondary}>
						<View style={styles.flex}>
							<Button
								label="Clipboard"
								icon="clipboard-outline"
								onMat
								shortcut="mod+V"
								busy={busyAction === "paste"}
								disabled={blocked}
								onPress={onPaste}
							/>
						</View>
						<View style={styles.flex}>
							<Button
								label="Empty canvas"
								icon="square-outline"
								onMat
								disabled={blocked}
								onPress={onEmptyCanvas}
							/>
						</View>
					</View>
					<Button
						label="Templates"
						icon="layers-outline"
						onMat
						disabled={blocked}
						onPress={onFromTemplate}
					/>
					<Button
						label="Import .tuck"
						icon="archive-outline"
						onMat
						busy={busyAction === "import"}
						disabled={blocked}
						onPress={onImportProject}
					/>
				</View>
			</View>
		</View>
	);
}

function CompactAction({
	label,
	icon,
	primary = false,
	shortcut,
	busy = false,
	disabled = false,
	onPress,
}: {
	label: string;
	icon: ComponentProps<typeof Ionicons>["name"];
	primary?: boolean;
	shortcut?: string;
	busy?: boolean;
	disabled?: boolean;
	onPress: () => void;
}) {
	const { anchor, tooltip } = useTooltip(label, shortcut);
	const inactive = disabled || busy;
	const ink = primary ? colors.onPrimary : colors.textPrimary;
	return (
		<>
			<Pressable
				{...(shortcut ? anchor : {})}
				disabled={inactive}
				onPress={onPress}
				accessibilityRole="button"
				accessibilityLabel={label}
				accessibilityState={{ disabled: inactive, busy }}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.compactBtn,
						primary ? styles.compactPrimary : styles.compactSecondary,
						webTransition,
						!inactive &&
							hovered &&
							(primary
								? styles.compactPrimaryHovered
								: styles.compactSecondaryHovered),
						!inactive &&
							pressed && [
								primary
									? styles.compactPrimaryPressed
									: styles.compactSecondaryPressed,
								styles.pressed,
							],
						disabled && !busy && styles.disabled,
					];
				}}
			>
				{busy ? (
					<ActivityIndicator size="small" color={ink} />
				) : (
					<Ionicons name={icon} size={15} color={ink} />
				)}
				<Text
					style={[styles.compactLabel, primary && styles.compactLabelPrimary]}
				>
					{label}
				</Text>
			</Pressable>
			{tooltip}
		</>
	);
}

function Wordmark({ size }: { size: number }) {
	const anton = useFontReady(fonts.display);
	return (
		<View accessibilityRole="header">
			<View
				style={[
					styles.wordmarkSwipe,
					{
						top: size * 0.16,
						bottom: size * 0.06,
						left: -size * 0.12,
						right: -size * 0.16,
					},
				]}
			/>
			<Text
				key={String(anton)}
				style={[
					styles.wordmarkText,
					{
						fontSize: size,
						// iOS sets text too high when its line is shorter than the font's
						// own, 1.51 for Anton. The margin takes the extra height back.
						lineHeight: size * 1.6,
						marginVertical: -size * 0.2,
					},
				]}
			>
				Tuck
			</Text>
		</View>
	);
}

function Tagline({ onMat = false }: { onMat?: boolean }) {
	return (
		<Text style={[styles.tagline, onMat && styles.taglineOnMat]}>
			The last touch for photos and screenshots.
		</Text>
	);
}

export function Notice({
	icon,
	color,
	urgent = false,
	message,
	children,
}: {
	icon: ComponentProps<typeof Ionicons>["name"];
	color: string;
	urgent?: boolean;
	message: string;
	children: ReactNode;
}) {
	return (
		<View
			role={urgent ? "alert" : "status"}
			accessibilityLiveRegion={urgent ? "assertive" : "polite"}
			style={[styles.column, styles.noticeArea]}
		>
			<View style={styles.notice}>
				<Ionicons name={icon} size={22} color={color} />
				<View style={styles.noticeBody}>
					<Text style={styles.noticeText}>{message}</Text>
					<View style={styles.noticeActions}>{children}</View>
				</View>
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	column: {
		width: "100%",
		maxWidth: HOME_MAX_WIDTH,
		alignSelf: "center",
		paddingHorizontal: space.md,
	},
	hero: {
		flex: 1,
		justifyContent: "center",
		alignItems: "center",
		paddingHorizontal: space.lg,
		paddingVertical: space.lg,
	},
	wideColumn: {
		width: "100%",
		maxWidth: 480,
		alignItems: "center",
		gap: space.sm,
	},
	wideActions: {
		flexDirection: "row",
		flexWrap: "wrap",
		justifyContent: "center",
		gap: space.xs,
		marginTop: space.xs,
	},
	compactBtn: {
		height: 34,
		paddingHorizontal: space.sm,
		borderRadius: radii.small,
		borderCurve: "continuous",
		flexDirection: "row",
		alignItems: "center",
		gap: 6,
	},
	compactPrimary: {
		backgroundColor: colors.primary,
	},
	compactPrimaryHovered: {
		backgroundColor: colors.primaryHover,
	},
	compactPrimaryPressed: {
		backgroundColor: colors.primaryPressed,
	},
	compactSecondary: {
		backgroundColor: colors.matSurface,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
	},
	compactSecondaryHovered: {
		backgroundColor: colors.matSurfaceHover,
	},
	compactSecondaryPressed: {
		backgroundColor: colors.matSurfacePressed,
	},
	compactLabel: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	compactLabelPrimary: {
		color: colors.onPrimary,
	},
	pressed: {
		transform: [{ scale: 0.98 }],
	},
	disabled: {
		opacity: 0.4,
	},
	heroColumn: {
		width: "100%",
		maxWidth: 400,
		alignItems: "center",
		gap: space.lg,
	},
	heroTitle: {
		alignItems: "center",
		gap: space.sm,
	},
	start: {
		width: "100%",
		gap: space.xs,
	},
	startSecondary: {
		flexDirection: "row",
		gap: space.xs,
	},
	flex: {
		flex: 1,
	},
	wordmarkSwipe: {
		position: "absolute",
		backgroundColor: colors.highlight,
		borderTopLeftRadius: 4,
		borderTopRightRadius: 10,
		borderBottomRightRadius: 5,
		borderBottomLeftRadius: 12,
		transform: [{ rotate: "-2deg" }],
	},
	wordmarkText: {
		fontFamily: fonts.display,
		color: colors.onHighlight,
		letterSpacing: -1,
	},
	tagline: {
		...typography.body,
		color: colors.textSecondary,
		textAlign: "center",
		lineHeight: 22,
	},
	taglineOnMat: {
		color: colors.textOnMat,
	},
	noticeArea: {
		paddingTop: space.sm,
	},
	notice: {
		flexDirection: "row",
		gap: 12,
		padding: 16,
		borderRadius: radii.medium,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
		backgroundColor: colors.surface,
	},
	noticeBody: {
		flex: 1,
		gap: 12,
	},
	noticeText: {
		...typography.label,
		color: colors.textPrimary,
		lineHeight: 18,
	},
	noticeActions: {
		flexDirection: "row",
		gap: space.xs,
		flexWrap: "wrap",
	},
});
