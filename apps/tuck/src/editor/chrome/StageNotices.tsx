import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, View } from "react-native";
import { Button } from "@/ui/controls/Button";
import { Surface } from "@/ui/controls/Surface";
import { Announcement } from "@/ui/overlays/Announcement";
import { Text } from "@/ui/Text";
import { colors, radii, typography } from "@/ui/theme";

const NOTICE_MARGIN = 12;

// `rightInset` is measured from the stage's right edge (e.g.
// `FLOATING_INSPECTOR_INSET`, which already includes the card's margins), so
// keep at least `NOTICE_MARGIN` when no floating inspector is open.
export function saveErrorRight(rightInset = 0): number {
	return Math.max(NOTICE_MARGIN, rightInset);
}

/**
 * Notices pinned inside `CanvasStage`, shared by both phone and wide layouts:
 * that the eyedropper is waiting for a tap, with a way out, and why edits
 * aren't being saved, with a Retry button when there's `onRetrySave`.
 */
export function StageNotices({
	eyedropper,
	onCancelEyedropper,
	announcements,
	saveProblem,
	onRetrySave,
	saveErrorRightInset = 0,
}: {
	eyedropper: boolean;
	onCancelEyedropper: () => void;
	announcements: readonly (readonly [string, string | null])[];
	saveProblem?: string | null;
	onRetrySave?: () => void;
	// Keeps the save error clear of a sidebar along the canvas's right edge.
	saveErrorRightInset?: number;
}) {
	const right = saveErrorRight(saveErrorRightInset);
	return (
		<>
			{eyedropper && (
				<View style={[styles.area, { right }]}>
					<Surface
						elevation="subtle"
						style={styles.hint}
						contentStyle={styles.hintContent}
					>
						<Ionicons
							name="eyedrop-outline"
							size={18}
							color={colors.textPrimary}
						/>
						<Text style={styles.hintText}>Tap canvas to pick color</Text>
						<Button label="Cancel" size="small" onPress={onCancelEyedropper} />
					</Surface>
				</View>
			)}
			{announcements.map(([id, message]) => (
				<Announcement key={id} message={message} />
			))}
			{saveProblem && (
				<View style={[styles.area, { right }]}>
					<Announcement message={saveProblem} />
					<Surface
						elevation="subtle"
						style={styles.banner}
						contentStyle={styles.bannerContent}
					>
						<Ionicons
							name="alert-circle-outline"
							size={20}
							color={colors.danger}
						/>
						<Text style={styles.message}>{saveProblem}</Text>
						{onRetrySave && (
							<Button label="Retry" size="small" onPress={onRetrySave} />
						)}
					</Surface>
				</View>
			)}
		</>
	);
}

const styles = StyleSheet.create({
	// Over the canvas rather than above it, so showing a notice doesn't resize
	// the canvas mid-gesture. It doesn't take the canvas's touches.
	area: {
		position: "absolute",
		top: NOTICE_MARGIN,
		left: NOTICE_MARGIN,
		right: NOTICE_MARGIN,
		alignItems: "center",
		pointerEvents: "box-none",
	},
	hint: {
		borderRadius: radii.medium,
	},
	hintContent: {
		flexDirection: "row",
		alignItems: "center",
		gap: 10,
		paddingLeft: 14,
		paddingRight: 8,
		paddingVertical: 8,
	},
	hintText: {
		...typography.label,
		color: colors.textPrimary,
	},
	banner: {
		width: "100%",
		maxWidth: 560,
		borderRadius: radii.medium,
	},
	bannerContent: {
		flexDirection: "row",
		alignItems: "center",
		gap: 12,
		paddingLeft: 14,
		paddingRight: 8,
		paddingVertical: 8,
	},
	message: {
		...typography.label,
		flex: 1,
		lineHeight: 18,
		color: colors.textPrimary,
	},
});
