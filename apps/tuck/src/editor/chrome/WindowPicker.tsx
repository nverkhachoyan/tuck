import { StyleSheet, View } from "react-native";
import { Text } from "@/ui/Text";
import { colors, space, typography } from "@/ui/theme";
import { CHROME_PALETTE, TRAFFIC_LIGHTS } from "../layers/image/chromePalette";
import type { ImageFrameChrome } from "../layers/image/image";
import { FrameTile } from "./FrameTile";

type WindowStyle = ImageFrameChrome["style"];

const WINDOW_OPTIONS: readonly {
	style: WindowStyle | null;
	label: string;
}[] = [
	{ style: null, label: "None" },
	{ style: "macos", label: "macOS" },
	{ style: "browser", label: "Browser" },
];

export function WindowPicker({
	chrome,
	masked,
	onPick,
}: {
	chrome: ImageFrameChrome | null | undefined;
	/** A shape mask hides `chrome`, which a pick still starts from. */
	masked: boolean;
	onPick: (chrome: ImageFrameChrome | null) => void;
}) {
	const theme = chrome?.theme ?? "light";
	const shown = masked ? null : (chrome?.style ?? null);
	return (
		<View
			accessibilityRole="radiogroup"
			accessibilityLabel="Window"
			style={styles.row}
		>
			{WINDOW_OPTIONS.map(({ style, label }) => (
				<FrameTile
					key={label}
					label={label}
					selected={style === shown}
					onSelect={() => onPick(style && { ...chrome, style, theme })}
					style={styles.tile}
				>
					<WindowDrawing style={style} theme={theme} />
					<Text numberOfLines={1} style={styles.caption}>
						{label}
					</Text>
				</FrameTile>
			))}
		</View>
	);
}

function WindowDrawing({
	style,
	theme,
}: {
	style: WindowStyle | null;
	theme: ImageFrameChrome["theme"];
}) {
	const palette = CHROME_PALETTE[theme];
	return (
		<View style={styles.drawing}>
			{style && (
				<View
					style={[
						styles.bar,
						{
							backgroundColor: palette.bar,
							borderBottomColor: palette.divider,
						},
					]}
				>
					{TRAFFIC_LIGHTS.map((color) => (
						<View
							key={color}
							style={[styles.light, { backgroundColor: color }]}
						/>
					))}
					{style === "browser" && (
						<View
							style={[
								styles.pill,
								{
									backgroundColor: palette.pill,
									borderColor: palette.pillBorder,
								},
							]}
						/>
					)}
				</View>
			)}
			<View style={styles.photo}>
				<View style={styles.sun} />
				<View style={[styles.hill, styles.farHill]} />
				<View style={[styles.hill, styles.nearHill]} />
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	row: {
		flexDirection: "row",
		gap: space.xs,
	},
	tile: {
		flex: 1,
		gap: space.xxs,
		padding: 6,
	},
	caption: {
		...typography.caption,
		color: colors.textPrimary,
	},
	drawing: {
		alignSelf: "stretch",
		height: 44,
		borderRadius: 4,
		borderCurve: "continuous",
		borderWidth: 1,
		borderColor: colors.cardEdge,
		overflow: "hidden",
	},
	bar: {
		height: 13,
		flexDirection: "row",
		alignItems: "center",
		gap: 2,
		paddingHorizontal: 5,
		borderBottomWidth: 1,
	},
	light: {
		width: 4,
		height: 4,
		borderRadius: 2,
	},
	pill: {
		flex: 1,
		height: 7,
		marginLeft: 3,
		borderRadius: 3.5,
		borderWidth: StyleSheet.hairlineWidth,
	},
	photo: {
		flex: 1,
		overflow: "hidden",
		backgroundColor: colors.canvasWell,
	},
	sun: {
		position: "absolute",
		top: 6,
		right: 10,
		width: 7,
		height: 7,
		borderRadius: 3.5,
		backgroundColor: colors.textTertiary,
	},
	// Squares standing on a corner, cut off by the photo's bottom edge.
	hill: {
		position: "absolute",
		width: 32,
		height: 32,
		borderRadius: 3,
		transform: [{ rotate: "45deg" }],
	},
	farHill: {
		right: 4,
		bottom: -26,
		backgroundColor: colors.textTertiary,
	},
	nearHill: {
		left: 4,
		bottom: -20,
		backgroundColor: colors.textSecondary,
	},
});
