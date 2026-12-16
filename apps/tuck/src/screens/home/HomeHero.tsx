import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps, ReactNode } from "react";
import { Platform, StyleSheet, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { Button } from "@/ui/controls/Button";
import { Highlight } from "@/ui/controls/Highlight";
import { formatShortcut } from "@/ui/overlays/Tooltip";
import { MAX_TEXT_SCALE, Text } from "@/ui/Text";
import { colors, fonts, radii, space, typography } from "@/ui/theme";
import { useFontReady } from "@/ui/useFontReady";
import { HOME_MAX_WIDTH } from "./projectGrid";
import type { HomeBusyAction } from "./useHomeProjects";

// The web export renders its HTML ahead of time, with no projects to list, so it
// always shows the hero. `window` is defined on native too.
export const prerendering =
	Platform.OS === "web" && typeof window === "undefined";

/** Empty Home under 768 pt: what Tuck is and the ways to start, mid-mat. */
export function HomeHero({
	busyAction,
	blocked,
	pasteHint,
	onChoosePhoto,
	onPaste,
	onNewCanvas,
}: {
	busyAction: HomeBusyAction;
	blocked: boolean;
	pasteHint: boolean;
	onChoosePhoto: () => void;
	onPaste: () => void;
	onNewCanvas: () => void;
}) {
	return (
		<View style={styles.hero}>
			<View style={styles.heroColumn}>
				<View style={styles.heroTitle}>
					<Wordmark size={60} />
					<Tagline onMat />
				</View>
				<View style={styles.start}>
					<Button
						label="Open a photo"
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
								label="Paste"
								icon="clipboard-outline"
								shortcut="mod+V"
								busy={busyAction === "paste"}
								disabled={blocked}
								onPress={onPaste}
							/>
						</View>
						<View style={styles.flex}>
							<Button
								label="New canvas"
								icon="add"
								disabled={blocked}
								onPress={onNewCanvas}
							/>
						</View>
					</View>
				</View>
				{pasteHint && (
					<Text style={styles.hint}>
						Or paste a screenshot, or drop an image anywhere.
					</Text>
				)}
			</View>
		</View>
	);
}

/** Empty Home on a wide screen: what Tuck is, on the mat where prints go. */
export function DropSlot() {
	return (
		<View style={styles.slotArea}>
			<View style={styles.slot}>
				<Wordmark size={48} />
				<Tagline onMat />
				<Text style={styles.slotHint}>
					{Platform.OS === "web"
						? `Drop an image here, or paste one with ${formatShortcut("mod+V")}`
						: "Open a photo or start a blank canvas."}
				</Text>
			</View>
		</View>
	);
}

function Wordmark({ size }: { size: number }) {
	const anton = useFontReady(fonts.display);
	return (
		<View accessibilityRole="header">
			<Highlight
				style={{
					top: size * 0.16,
					bottom: size * 0.06,
					left: -size * 0.12,
					right: -size * 0.16,
				}}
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
		<Animated.Text
			// Reanimated hides a view until it enters.
			entering={prerendering ? undefined : FadeIn.delay(160).duration(400)}
			maxFontSizeMultiplier={MAX_TEXT_SCALE}
			style={[styles.tagline, onMat && styles.taglineOnMat]}
		>
			The last touch for photos and screenshots.{"\n"}No account, no waiting.
		</Animated.Text>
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
				<Ionicons name={icon} size={20} color={color} />
				<View style={styles.noticeBody}>
					<Text style={styles.noticeText}>{message}</Text>
					<View style={styles.noticeActions}>{children}</View>
				</View>
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	flex: {
		flex: 1,
	},
	column: {
		width: "100%",
		maxWidth: HOME_MAX_WIDTH,
		alignSelf: "center",
		paddingHorizontal: space.md,
	},
	hero: {
		flex: 1,
		justifyContent: "center",
		padding: space.lg,
	},
	heroColumn: {
		width: "100%",
		maxWidth: 400,
		alignSelf: "center",
		gap: space.lg,
	},
	heroTitle: {
		alignItems: "center",
		gap: space.sm,
	},
	wordmarkText: {
		fontFamily: fonts.display,
		color: colors.onHighlight,
	},
	tagline: {
		...typography.body,
		lineHeight: 22,
		color: colors.textSecondary,
		textAlign: "center",
	},
	start: {
		gap: space.xs,
	},
	startSecondary: {
		flexDirection: "row",
		gap: space.xs,
	},
	taglineOnMat: {
		color: colors.textOnMat,
	},
	slotArea: {
		flex: 1,
		justifyContent: "center",
		padding: space.lg,
	},
	slot: {
		width: "100%",
		maxWidth: 560,
		alignSelf: "center",
		alignItems: "center",
		gap: space.sm,
		paddingVertical: 56,
		paddingHorizontal: space.lg,
		borderRadius: radii.medium,
		borderWidth: 1.5,
		borderStyle: "dashed",
		borderColor: colors.textTertiary,
	},
	slotHint: {
		...typography.label,
		marginTop: space.xs,
		color: colors.textPrimary,
		textAlign: "center",
	},
	hint: {
		...typography.label,
		color: colors.textOnMat,
		textAlign: "center",
	},
	noticeArea: {
		paddingTop: space.sm,
	},
	notice: {
		flexDirection: "row",
		gap: 12,
		padding: 16,
		borderRadius: radii.medium,
		borderWidth: 1,
		borderColor: colors.border,
		backgroundColor: colors.surface,
	},
	noticeBody: {
		flex: 1,
		gap: 12,
	},
	noticeText: {
		...typography.label,
		lineHeight: 18,
		color: colors.textPrimary,
	},
	noticeActions: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: 8,
	},
});
