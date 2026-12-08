import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps, ReactNode } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { Button } from "@/ui/controls/Button";
import { compactControls } from "@/ui/density";
import { colors, radii, space, typography } from "@/ui/theme";
import { Wordmark } from "./HomeHeader";
import { HOME_MAX_WIDTH } from "./ProjectList";
import type { HomeBusyAction } from "./useHomeProjects";

// The web export renders the page ahead of time, where there are no
// projects to list, and its HTML is all a search engine or a slow connection
// sees, so that render always shows the hero. (`window` is defined on native.)
export const prerendering =
	Platform.OS === "web" && typeof window === "undefined";

/**
 * The ways to start a project: open a photo, paste one, or a blank canvas.
 * - `row`: side by side on a wide screen, rather than stacked in the bottom bar.
 * - `inHeader`: inline beside the wordmark over projects, using small pills on mouse pointers.
 */
export function StartActions({
	busyAction,
	blocked,
	row,
	inHeader,
	onChoosePhoto,
	onPaste,
	onBlankCanvas,
}: {
	busyAction: HomeBusyAction;
	blocked: boolean;
	row: boolean;
	inHeader: boolean;
	onChoosePhoto: () => void;
	onPaste: () => void;
	onBlankCanvas: () => void;
}) {
	const slot = row ? undefined : styles.flex;
	const secondarySize = inHeader && compactControls ? "small" : "medium";
	const primarySize = inHeader ? secondarySize : row ? "medium" : "large";
	return (
		<View
			style={[
				styles.start,
				row && styles.startRow,
				inHeader && styles.startInHeader,
			]}
		>
			<Button
				label="Open a photo"
				icon="images-outline"
				variant="primary"
				size={primarySize}
				busy={busyAction === "choose"}
				disabled={blocked}
				onPress={onChoosePhoto}
			/>
			<View style={styles.startSecondary}>
				<View style={slot}>
					<Button
						label="Paste"
						icon="clipboard-outline"
						size={secondarySize}
						shortcut="mod+V"
						busy={busyAction === "paste"}
						disabled={blocked}
						onPress={onPaste}
					/>
				</View>
				<View style={slot}>
					<Button
						label="Blank canvas"
						icon="add"
						size={secondarySize}
						disabled={blocked}
						onPress={onBlankCanvas}
					/>
				</View>
			</View>
		</View>
	);
}

/**
 * An empty home's hero: the wordmark and the tagline, once `showWordmark`.
 * In the app, that's once the list is known to be empty, so a returning
 * user's projects don't replace a flash of it.
 */
export function HomeHero({
	showWordmark,
	children,
}: {
	showWordmark: boolean;
	children: ReactNode;
}) {
	return (
		<View style={styles.hero}>
			{showWordmark && (
				<>
					<Wordmark size={72} />
					<Animated.Text
						// Reanimated hides a view until it enters.
						entering={
							prerendering ? undefined : FadeIn.delay(160).duration(400)
						}
						style={styles.tagline}
					>
						The last touch for photos and screenshots.{"\n"}No account, no
						waiting.
					</Animated.Text>
				</>
			)}
			{children}
		</View>
	);
}

export function PasteHint() {
	return (
		<Text style={styles.hint}>
			Or paste a screenshot, or drop an image anywhere.
		</Text>
	);
}

/** A notice across the column: an icon, a message, and its buttons. */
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
		alignItems: "center",
		justifyContent: "center",
		gap: space.sm,
		paddingHorizontal: space.lg,
	},
	tagline: {
		...typography.body,
		lineHeight: 22,
		color: colors.textSecondary,
		textAlign: "center",
	},
	// Stacked under the thumb: the photo first, the other ways under it. In a
	// row across a wide screen, centered on an empty home or inline in the
	// header beside the wordmark when projects exist.
	start: {
		gap: space.xs,
	},
	startRow: {
		flexDirection: "row",
		alignItems: "center",
		maxWidth: 640,
		alignSelf: "center",
	},
	startInHeader: {
		alignSelf: "auto",
	},
	startSecondary: {
		flexDirection: "row",
		gap: space.xs,
	},
	hint: {
		...typography.label,
		color: colors.textSecondary,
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
