import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { ActivityIndicator, Image, StyleSheet, View } from "react-native";
import { CheckerFill } from "@/ui/color/CheckerFill";
import { Button } from "@/ui/controls/Button";
import { Text } from "@/ui/Text";
import {
	CHECKER_CELL,
	colors,
	numerals,
	radii,
	space,
	subtleShadow,
	typography,
} from "@/ui/theme";
import type { RenderState } from "./useRenderedDocument";

const PREVIEW_INSET = space.md;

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

// It shows the render's own small copy (see `useRenderedDocument`), so it holds
// no Skia image.
export function ExportPreview({
	state,
	aspect,
	height,
	caption,
	onBlack,
	checkered,
	onRetry,
	onHeaderHeight,
}: {
	state: RenderState;
	// Width over height.
	aspect: number;
	height?: number;
	caption?: string;
	// Where the strip starts in the sheet: the height of the header above it.
	onHeaderHeight?: (height: number) => void;
	onBlack: boolean;
	checkered: boolean;
	onRetry: () => void;
}) {
	const [size, setSize] = useState({ width: 0, height: 0 });
	const preview =
		state.status === "ready"
			? state.preview
			: state.status === "rendering"
				? state.previous
				: null;
	const captionRoom = caption ? 24 : 0;
	const fitted =
		preview && size.width > 0
			? fitInto(aspect, size.width, Math.max(1, size.height - captionRoom))
			: null;
	return (
		<View
			style={[
				styles.preview,
				height !== undefined ? { height } : styles.previewFlex,
				onBlack && styles.previewOnBlack,
			]}
			onLayout={(event) => {
				const { y, width, height: measuredHeight } = event.nativeEvent.layout;
				setSize({ width, height: measuredHeight });
				onHeaderHeight?.(y);
			}}
		>
			{preview && fitted && (
				<View style={[styles.print, fitted]}>
					{/* The print casts the shadow, and this clips what's on it. */}
					<View style={styles.printFace}>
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
			{caption && (
				<Text
					style={[styles.caption, onBlack && styles.captionOnBlack]}
					numberOfLines={1}
				>
					{caption}
				</Text>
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

function fitInto(aspect: number, width: number, height: number) {
	const room = {
		width: width - PREVIEW_INSET * 2,
		height: height - PREVIEW_INSET * 2,
	};
	const fitted =
		room.width / room.height > aspect
			? { width: room.height * aspect, height: room.height }
			: { width: room.width, height: room.width / aspect };
	return {
		width: Math.max(1, Math.round(fitted.width)),
		height: Math.max(1, Math.round(fitted.height)),
	};
}

const styles = StyleSheet.create({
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
	caption: {
		...typography.caption,
		...numerals,
		color: colors.textOnMat,
	},
	captionOnBlack: {
		color: colors.textTertiary,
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
