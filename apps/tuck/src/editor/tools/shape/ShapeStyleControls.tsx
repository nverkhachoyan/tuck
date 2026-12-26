import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { RingChoice } from "@/ui/controls/RingChoice";
import { space } from "@/ui/theme";
import {
	dotSizeFor,
	PixelSlider,
	SIZE_DOTS,
	SizeDot,
	ToolSlider,
	useSliderDraft,
} from "../../controls/SizeControls";
import { ToolChoices } from "../../controls/ToolTray";
import {
	SHAPE_SIZES,
	type ShapeFillMode,
	type ShapeStrokeStyle,
	shapeStrokeStyles,
} from "../../layers/shape/shape";
import {
	type ShapeSettings,
	settingsCornerRadius,
	shapePresetIndex,
	shapeSizePx,
	shapeSizeToSlider,
	sliderToShapeSize,
	stepShapeSize,
	withCornerRadius,
	withShapeSize,
	withShapeSizePx,
} from "./shapeSettings";
import type { ShapeStyleControls } from "./useShapeTool";

export const FILL_MODE_LABELS: Record<ShapeFillMode, string> = {
	outline: "Outline",
	filled: "Filled",
	tinted: "Tinted",
};

export const STROKE_STYLE_LABELS: Record<ShapeStrokeStyle, string> = {
	solid: "Solid",
	dashed: "Dashed",
	dotted: "Dotted",
	rough: "Sketchy",
};

export function StrokeStyleGlyph({
	style,
	color,
}: {
	style: ShapeStrokeStyle;
	color: string;
}) {
	if (style === "solid") {
		return (
			<View style={styles.strokeGlyph}>
				<View style={[styles.glyphSolid, { backgroundColor: color }]} />
			</View>
		);
	}
	if (style === "dashed") {
		return (
			<View style={styles.strokeGlyph}>
				<View style={[styles.glyphDash, { backgroundColor: color }]} />
				<View style={[styles.glyphDash, { backgroundColor: color }]} />
				<View style={[styles.glyphDash, { backgroundColor: color }]} />
			</View>
		);
	}
	if (style === "dotted") {
		return (
			<View style={styles.strokeGlyph}>
				<View style={[styles.glyphDot, { backgroundColor: color }]} />
				<View style={[styles.glyphDot, { backgroundColor: color }]} />
				<View style={[styles.glyphDot, { backgroundColor: color }]} />
				<View style={[styles.glyphDot, { backgroundColor: color }]} />
			</View>
		);
	}
	return (
		<View style={styles.strokeGlyph}>
			<MaterialCommunityIcons name="tilde" size={18} color={color} />
		</View>
	);
}

export function strokeStyleOptions() {
	return shapeStrokeStyles.map((style) => ({
		title: STROKE_STYLE_LABELS[style],
		glyph: (ink: string) => <StrokeStyleGlyph style={style} color={ink} />,
	}));
}

export function shapeDotSize(share: number): number {
	return dotSizeFor(
		shapeSizeToSlider(share),
		shapeSizeToSlider(SHAPE_SIZES[0]),
		shapeSizeToSlider(SHAPE_SIZES[SHAPE_SIZES.length - 1]),
	);
}

export function ShapeSizeOptions({
	controller: { settings, change, preview, endPreview, shortSide },
	nowrap = false,
	showPresets = true,
	onPickPreset,
}: {
	controller: ShapeStyleControls;
	nowrap?: boolean;
	showPresets?: boolean;
	onPickPreset?: () => void;
}) {
	const saved = settings.size;
	const sized = (along: number) => (current: ShapeSettings) =>
		withShapeSize(current, sliderToShapeSize(along));
	const { draft, move, end } = useSliderDraft(
		shapeSizeToSlider(saved),
		(along) => preview(sized(along)),
		endPreview,
		(along) => change(sized(along)),
	);
	const [scrubPx, setScrubPx] = useState<number | null>(null);
	const share =
		scrubPx !== null
			? withShapeSizePx(settings, scrubPx, shortSide).size
			: draft === null
				? saved
				: sliderToShapeSize(draft);
	const px = scrubPx ?? shapeSizePx(share, shortSide);
	const chosen = shapePresetIndex(share);
	return (
		<View style={styles.sizeOptions}>
			{showPresets && (
				<ToolChoices nowrap={nowrap}>
					{SHAPE_SIZES.map((preset, index) => (
						<RingChoice
							key={preset}
							label={`Size ${index + 1} of ${SHAPE_SIZES.length}`}
							selected={index === chosen}
							onPress={() => {
								change((current) => withShapeSize(current, preset));
								onPickPreset?.();
							}}
						>
							<SizeDot size={SIZE_DOTS[index]} color={settings.color} />
						</RingChoice>
					))}
				</ToolChoices>
			)}
			<ToolSlider
				label="Stroke width"
				value={draft ?? shapeSizeToSlider(share)}
				valueText={`${px} px`}
				numeric={{
					value: px,
					unit: "px",
					accessibilityLabel: "Stroke width in pixels",
					min: 1,
					max: shortSide,
					onCommit: (nextPx) => {
						change((current) => withShapeSizePx(current, nextPx, shortSide));
					},
					onScrub: (nextPx) => {
						setScrubPx(nextPx);
						preview((current) => withShapeSizePx(current, nextPx, shortSide));
					},
					onScrubEnd: () => {
						setScrubPx(null);
						endPreview();
					},
				}}
				thumbColor={settings.color}
				onMove={move}
				onEnd={end}
				onStep={(step) => {
					change((current) => stepShapeSize(current, step));
				}}
			/>
		</View>
	);
}

export function ShapeCornerRadiusSlider({
	controller: { settings, change, preview, endPreview, maxCornerRadius },
}: {
	controller: ShapeStyleControls;
}) {
	const max = Math.max(1, maxCornerRadius);
	const saved = Math.min(settingsCornerRadius(settings), max);
	return (
		<PixelSlider
			label="Corner radius"
			value={saved}
			min={0}
			max={max}
			step={Math.max(1, Math.round(max * 0.05))}
			numeric={{ accessibilityLabel: "Corner radius in pixels" }}
			thumbColor={settings.color}
			onPreview={(radius) =>
				preview((current) => withCornerRadius(current, radius))
			}
			onEndPreview={endPreview}
			onCommit={(radius) => {
				change((current) => withCornerRadius(current, radius));
			}}
		/>
	);
}

const styles = StyleSheet.create({
	sizeOptions: {
		gap: space.xxs,
	},
	strokeGlyph: {
		width: 18,
		height: 18,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 2,
	},
	glyphSolid: {
		width: 16,
		height: 2.5,
		borderRadius: 1.25,
	},
	glyphDash: {
		width: 4,
		height: 2.5,
		borderRadius: 1.25,
	},
	glyphDot: {
		width: 3,
		height: 3,
		borderRadius: 1.5,
	},
});
