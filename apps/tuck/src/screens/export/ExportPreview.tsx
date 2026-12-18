import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import {
	ActivityIndicator,
	Image,
	Platform,
	Pressable,
	StyleSheet,
	View,
} from "react-native";
import { hapticTick } from "@/platform/haptics";
import { CheckerFill } from "@/ui/color/CheckerFill";
import { Button } from "@/ui/controls/Button";
import { chosenOnWeb, interaction } from "@/ui/interaction";
import { Text } from "@/ui/Text";
import {
	CHECKER_CELL,
	colors,
	compactControls,
	numerals,
	radii,
	space,
	subtleShadow,
	typography,
	webTransition,
} from "@/ui/theme";
import { type ExportEstimate, formatFileSize } from "./exportEstimate";
import type { RenderState } from "./useRenderedDocument";

const PREVIEW_INSET = space.md;
const THUMB_BOX = { width: 72, height: 64 };
const THUMB_INSET = 4;

export function DoneLabel({
	label,
	size = "medium",
}: {
	label: string;
	size?: "medium" | "large";
}) {
	return (
		<View
			style={[styles.done, size === "large" && styles.doneLarge]}
			accessibilityLiveRegion="polite"
		>
			<Ionicons
				name="checkmark"
				size={size === "large" ? 20 : 18}
				color={colors.textPrimary}
			/>
			<Text
				style={[styles.doneLabel, size === "large" && styles.doneLabelLarge]}
			>
				{label}
			</Text>
		</View>
	);
}

export function FileSizeBadge({ estimate }: { estimate: ExportEstimate }) {
	if (estimate.status === "unavailable") return null;
	if (estimate.status === "pending") {
		return (
			<View style={styles.sizeBadge} accessibilityLiveRegion="polite">
				<Text
					style={[styles.sizeBadgeText, styles.sizeBadgePending]}
					numberOfLines={1}
				>
					≈ …
				</Text>
			</View>
		);
	}
	const formatted = formatFileSize(estimate.bytes);
	return (
		<View
			style={styles.sizeBadge}
			accessibilityLiveRegion="polite"
			accessibilityLabel={`Estimated file size, about ${formatted}`}
		>
			<Text style={styles.sizeBadgeText} numberOfLines={1}>
				≈ {formatted}
			</Text>
		</View>
	);
}

// Compact phone summary row: natural-aspect proof thumbnail beside filename,
// dimensions + sRGB, and format/transparency status. Holds no Skia image.
export function ExportSummaryCard({
	state,
	aspect,
	fileName,
	dimensions,
	formatStatus,
	onBlack,
	checkered,
	onRetry,
}: {
	state: RenderState;
	aspect: number;
	fileName: string;
	dimensions: string;
	formatStatus: string;
	onBlack: boolean;
	checkered: boolean;
	onRetry: () => void;
}) {
	const preview =
		state.status === "ready"
			? state.preview
			: state.status === "rendering"
				? state.previous
				: null;
	const fitted = fitInto(
		aspect,
		THUMB_BOX.width,
		THUMB_BOX.height,
		THUMB_INSET,
	);

	return (
		<View style={styles.summaryCard}>
			<View style={[styles.thumbWell, onBlack && styles.previewOnBlack]}>
				{preview && (
					<View style={[styles.thumbPrint, fitted]}>
						<View style={styles.thumbFace}>
							{checkered && (
								<CheckerFill
									width={fitted.width}
									height={fitted.height}
									cell={CHECKER_CELL}
								/>
							)}
							<Image
								source={{ uri: preview }}
								style={StyleSheet.absoluteFill}
								accessibilityLabel="Preview of the exported image"
							/>
						</View>
					</View>
				)}
				{state.status === "rendering" && (
					<View style={[styles.thumbStatus, preview && styles.thumbStatusOver]}>
						<ActivityIndicator
							size="small"
							color={onBlack ? colors.textTertiary : colors.textSecondary}
						/>
					</View>
				)}
			</View>
			{state.status === "failed" ? (
				<View style={styles.summaryFailed}>
					<Text style={styles.summaryTitle}>Couldn't render preview</Text>
					<View style={styles.retryWrap}>
						<Button label="Try again" size="small" onPress={onRetry} />
					</View>
				</View>
			) : (
				<View style={styles.summaryMeta}>
					<Text
						style={styles.summaryTitle}
						numberOfLines={1}
						ellipsizeMode="middle"
					>
						{fileName}
					</Text>
					<Text style={styles.summaryDimensions} numberOfLines={1}>
						{dimensions} · sRGB
					</Text>
					<Text style={styles.summaryStatus} numberOfLines={1}>
						{formatStatus}
					</Text>
				</View>
			)}
		</View>
	);
}

// It shows the render's own small copy (see `useRenderedDocument`), so it holds
// no Skia image. Used by the wide split Export dialog.
export function ExportPreview({
	state,
	aspect,
	caption,
	onBlack,
	checkered,
	canCompareOriginal = false,
	originalPreview = null,
	onRetry,
}: {
	state: RenderState;
	// Width over height.
	aspect: number;
	caption?: string;
	onBlack: boolean;
	checkered: boolean;
	canCompareOriginal?: boolean;
	originalPreview?: string | null;
	onRetry: () => void;
}) {
	const [size, setSize] = useState({ width: 0, height: 0 });
	const [comparing, setComparing] = useState(false);

	useEffect(() => {
		if (Platform.OS !== "web" || !comparing) return;
		const release = () => setComparing(false);
		window.addEventListener("blur", release);
		return () => window.removeEventListener("blur", release);
	}, [comparing]);

	const preview =
		state.status === "ready"
			? state.preview
			: state.status === "rendering"
				? state.previous
				: null;
	const showingOriginal = Boolean(
		comparing && originalPreview && canCompareOriginal,
	);
	const shownPreview = showingOriginal ? originalPreview : preview;
	const captionRoom = caption || canCompareOriginal ? 34 : 0;
	const fitted =
		shownPreview && size.width > 0
			? fitInto(
					aspect,
					size.width,
					Math.max(1, size.height - captionRoom),
					PREVIEW_INSET,
				)
			: null;
	return (
		<View
			style={[
				styles.preview,
				styles.previewFlex,
				onBlack && styles.previewOnBlack,
			]}
			onLayout={(event) => {
				const { width, height } = event.nativeEvent.layout;
				setSize({ width, height });
			}}
		>
			{shownPreview && fitted && (
				<View style={[styles.print, fitted]}>
					{/* The print casts the shadow, and this clips what's on it. */}
					<View style={styles.printFace}>
						{checkered && !showingOriginal && (
							<CheckerFill
								width={fitted.width}
								height={fitted.height}
								cell={CHECKER_CELL}
							/>
						)}
						<Image
							source={{ uri: shownPreview }}
							style={StyleSheet.absoluteFill}
							accessibilityLabel={
								showingOriginal
									? "Original unedited image"
									: "Preview of the exported image"
							}
						/>
					</View>
				</View>
			)}
			{(caption || canCompareOriginal) && (
				<View style={styles.previewFooter}>
					{caption && (
						<Text
							style={[styles.caption, onBlack && styles.captionOnBlack]}
							numberOfLines={1}
						>
							{caption}
						</Text>
					)}
					{canCompareOriginal && (
						<ExportOriginalButton
							active={showingOriginal}
							disabled={!originalPreview}
							onBlack={onBlack}
							onChange={setComparing}
						/>
					)}
				</View>
			)}
			{state.status === "rendering" && (
				<View style={[styles.status, preview && styles.statusOver]}>
					<ActivityIndicator color={colors.textSecondary} />
					<Text style={styles.statusText}>Preparing…</Text>
				</View>
			)}
			{state.status === "failed" && (
				<View style={styles.status}>
					<Text style={styles.statusText}>Couldn't render preview</Text>
					<Button label="Try again" size="small" onPress={onRetry} />
				</View>
			)}
		</View>
	);
}

function ExportOriginalButton({
	active,
	disabled,
	onBlack,
	onChange,
}: {
	active: boolean;
	disabled: boolean;
	onBlack: boolean;
	onChange: (active: boolean) => void;
}) {
	return (
		<Pressable
			hitSlop={8}
			disabled={disabled}
			onPressIn={() => {
				hapticTick();
				onChange(true);
			}}
			onPressOut={() => onChange(false)}
			accessibilityRole="button"
			accessibilityLabel="Hold to compare with original"
			accessibilityHint="Press and hold to view the unedited photo"
			accessibilityState={{ selected: active, disabled }}
			{...chosenOnWeb(active)}
			style={(state) => {
				const { hovered } = interaction(state);
				return [
					styles.compareButton,
					onBlack && styles.compareButtonOnBlack,
					webTransition,
					!disabled && hovered && !active && styles.compareButtonHovered,
					active && styles.compareButtonActive,
					disabled && styles.compareButtonDisabled,
				];
			}}
		>
			<Ionicons
				name={active ? "eye" : "eye-outline"}
				size={14}
				color={active ? colors.onPrimary : colors.textPrimary}
			/>
			<Text
				selectable={false}
				style={[styles.compareLabel, active && styles.compareLabelActive]}
			>
				Original
			</Text>
		</Pressable>
	);
}

function fitInto(aspect: number, width: number, height: number, inset: number) {
	const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
	const room = {
		width: Math.max(1, width - inset * 2),
		height: Math.max(1, height - inset * 2),
	};
	const fitted =
		room.width / room.height > safeAspect
			? { width: room.height * safeAspect, height: room.height }
			: { width: room.width, height: room.width / safeAspect };
	return {
		width: Math.max(1, Math.round(fitted.width)),
		height: Math.max(1, Math.round(fitted.height)),
	};
}

const styles = StyleSheet.create({
	sizeBadge: {
		paddingHorizontal: space.xs,
		paddingVertical: 3,
		borderRadius: radii.small,
		backgroundColor: colors.controlFill,
		flexShrink: 0,
	},
	sizeBadgeText: {
		...typography.numeral,
		color: colors.textSecondary,
	},
	sizeBadgePending: {
		color: colors.textTertiary,
	},
	summaryCard: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.sm,
		padding: space.sm,
		borderRadius: radii.medium,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.border,
		backgroundColor: colors.chrome2,
	},
	thumbWell: {
		width: THUMB_BOX.width,
		height: THUMB_BOX.height,
		borderRadius: radii.small,
		backgroundColor: colors.canvasWell,
		alignItems: "center",
		justifyContent: "center",
		overflow: "hidden",
		flexShrink: 0,
	},
	thumbPrint: {
		borderRadius: 3,
		boxShadow: `0 1px 1.5px ${colors.shadow}, 0 4px 8px ${colors.shadow}`,
	},
	thumbFace: {
		position: "absolute",
		top: 0,
		right: 0,
		bottom: 0,
		left: 0,
		borderRadius: 3,
		overflow: "hidden",
	},
	thumbStatus: {
		alignItems: "center",
		justifyContent: "center",
	},
	thumbStatusOver: {
		position: "absolute",
		top: 0,
		right: 0,
		bottom: 0,
		left: 0,
		backgroundColor: colors.sheetScrim,
	},
	summaryMeta: {
		flex: 1,
		minWidth: 0,
		gap: 2,
	},
	summaryFailed: {
		flex: 1,
		minWidth: 0,
		gap: space.xs,
	},
	retryWrap: {
		alignSelf: "flex-start",
	},
	summaryTitle: {
		...typography.bodyStrong,
		color: colors.textPrimary,
	},
	summaryDimensions: {
		...typography.numeral,
		color: colors.textSecondary,
	},
	summaryStatus: {
		...typography.caption,
		color: colors.textSecondary,
	},
	preview: {
		alignItems: "center",
		justifyContent: "center",
		gap: space.xs,
		backgroundColor: colors.canvasWell,
		overflow: "hidden",
	},
	previewFlex: {
		flex: 1,
	},
	previewFooter: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		flexWrap: "wrap",
		gap: space.xs,
		paddingHorizontal: space.sm,
	},
	caption: {
		...typography.caption,
		...numerals,
		color: colors.textOnMat,
		flexShrink: 1,
	},
	captionOnBlack: {
		color: colors.textTertiary,
	},
	compareButton: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xxs,
		minHeight: compactControls ? 24 : 28,
		paddingHorizontal: space.xs,
		paddingVertical: 3,
		borderRadius: radii.small,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
		backgroundColor: colors.matSurface,
		boxShadow: subtleShadow,
	},
	compareButtonOnBlack: {
		backgroundColor: colors.surface,
	},
	compareButtonHovered: {
		backgroundColor: colors.matSurfaceHover,
	},
	compareButtonActive: {
		backgroundColor: colors.primary,
		borderColor: colors.primary,
	},
	compareButtonDisabled: {
		opacity: 0.45,
	},
	compareLabel: {
		...typography.caption,
		color: colors.textPrimary,
	},
	compareLabelActive: {
		color: colors.onPrimary,
	},
	// What a JPEG fills transparency with: the file's black, not a palette's.
	previewOnBlack: {
		backgroundColor: "#000000",
	},
	// A print's shadows on the table, as the editor draws the canvas's.
	print: {
		boxShadow: `0 1px 1.5px ${colors.shadow}, 0 8px 14px ${colors.shadow}`,
	},
	printFace: {
		position: "absolute",
		top: 0,
		right: 0,
		bottom: 0,
		left: 0,
		overflow: "hidden",
	},
	status: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: space.xs,
	},
	statusOver: {
		position: "absolute",
		paddingHorizontal: space.sm,
		paddingVertical: space.xs,
		borderRadius: radii.medium,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
		backgroundColor: colors.surface,
		boxShadow: subtleShadow,
	},
	statusText: {
		...typography.label,
		color: colors.textSecondary,
	},
	// Where the button was, the same size, so nothing shifts.
	done: {
		height: 44,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: space.xs,
		borderRadius: radii.medium,
		backgroundColor: colors.rowSelected,
	},
	doneLarge: {
		height: 56,
	},
	doneLabel: {
		...typography.bodyStrong,
		color: colors.textPrimary,
	},
	doneLabelLarge: {
		...typography.title,
	},
});
