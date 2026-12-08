import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { ActivityIndicator, Image, StyleSheet, Text, View } from "react-native";
import { CheckerFill } from "@/ui/color/CheckerFill";
import { Button } from "@/ui/controls/Button";
import {
	CHECKER_CELL,
	colors,
	floatingShadow,
	radii,
	space,
	typography,
} from "@/ui/theme";
import type { RenderState } from "./useRenderedDocument";

// The preview's margin inside its strip.
const PREVIEW_INSET = space.md;

export function DoneLabel({ label }: { label: string }) {
	return (
		<View style={styles.done} accessibilityLiveRegion="polite">
			<Ionicons name="checkmark-circle" size={22} color={colors.textPrimary} />
			<Text style={styles.doneLabel}>{label}</Text>
		</View>
	);
}

/**
 * The image being exported, fitted into a strip on the light table with a
 * print's shadow: a check before it leaves, not a control. While it renders,
 * and if rendering fails, the strip says so, over the last render while
 * there's one. A transparent document sits on black when the format fills it
 * so, and on the checkerboard when it keeps it. It shows the render's own
 * small copy (see `useRenderedDocument`), so it holds no Skia image.
 */
export function ExportPreview({
	state,
	aspect,
	height,
	onBlack,
	checkered,
	onRetry,
	onHeaderHeight,
}: {
	state: RenderState;
	// The document's width over its height.
	aspect: number;
	height: number;
	// Where the strip starts in the sheet: the height of the header above it.
	onHeaderHeight: (height: number) => void;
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
	const fitted =
		preview && size.width > 0 ? fitInto(aspect, size.width, size.height) : null;
	return (
		<View
			style={[styles.preview, { height }, onBlack && styles.previewOnBlack]}
			onLayout={(event) => {
				const { y, width, height } = event.nativeEvent.layout;
				setSize({ width, height });
				onHeaderHeight(y);
			}}
		>
			{preview && fitted && (
				<View style={[styles.print, fitted]}>
					{/* The print casts the shadow; this clips what's on it. */}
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
			{state.status === "rendering" && (
				<View style={[styles.status, preview && styles.statusOver]}>
					<ActivityIndicator color={colors.textSecondary} />
					<Text style={styles.statusText}>Preparing the image…</Text>
				</View>
			)}
			{state.status === "failed" && (
				<View style={styles.status}>
					<Text style={styles.statusText}>Couldn't render the image.</Text>
					<Button label="Try again" size="small" onPress={onRetry} />
				</View>
			)}
		</View>
	);
}

// An image of `aspect` (its width over its height), fitted into the strip
// inside its margin, in whole points.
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
		backgroundColor: colors.canvasWell,
		overflow: "hidden",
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
	// Over the last render while the next one runs.
	statusOver: {
		position: "absolute",
		paddingHorizontal: space.sm,
		paddingVertical: space.xs,
		borderRadius: radii.medium,
		backgroundColor: colors.surface,
		boxShadow: floatingShadow,
	},
	statusText: {
		...typography.label,
		color: colors.textSecondary,
	},
	// Where the button was, the same size, so nothing shifts.
	done: {
		height: 56,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: space.xs,
		borderRadius: radii.medium,
		borderWidth: 1,
		borderColor: colors.highlightBorder,
		backgroundColor: colors.highlightSoft,
	},
	doneLabel: {
		...typography.title,
		color: colors.textPrimary,
	},
});
