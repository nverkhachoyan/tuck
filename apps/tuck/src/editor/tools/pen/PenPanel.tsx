import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { type ComponentProps, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { fadeTo } from "@/ui/color/gradient";
import { RingChoice } from "@/ui/controls/RingChoice";
import { Segmented } from "@/ui/controls/Segmented";
import { interaction } from "@/ui/interaction";
import { Text } from "@/ui/Text";
import { colors, radii, space, typography, webTransition } from "@/ui/theme";
import {
	MIN_OPACITY,
	PEN_SIZES,
	type PenEnds,
} from "../../layers/drawing/drawing";
import { ColorOptions } from "../../shell/ColorOptions";
import { PenGlyph } from "../../shell/PenGlyph";
import {
	SIZE_DOTS,
	SizeDot,
	ToolSlider,
	useSliderDraft,
} from "../../shell/SizeControls";
import { ToolButton, ToolRow } from "../../shell/ToolButton";
import { ToolChoices, ToolOptions } from "../../shell/ToolOptions";
import { useColorTarget, useEditorContext } from "../editorContext";
import {
	opacityToSlider,
	type PenSettings,
	type PenTipChoice,
	penColor,
	penEndsOf,
	penOpacity,
	penSizePx,
	presetIndex,
	type Smoothing,
	sizeToSlider,
	sliderToOpacity,
	sliderToSize,
	smoothings,
	stepPenSize,
	withPenColor,
	withPenEnds,
	withPenOpacity,
	withPenSize,
	withPenSizePx,
} from "./penSettings";
import type { PenController, PenTray } from "./usePenTool";

type PenTipMeta = {
	tip: PenTipChoice;
	title: string;
	icon: ComponentProps<typeof MaterialCommunityIcons>["name"];
};

export const TIPS: readonly PenTipMeta[] = [
	{ tip: "pen", title: "Pen", icon: "draw-pen" },
	{ tip: "marker", title: "Highlighter", icon: "marker" },
	{ tip: "ink", title: "Marker", icon: "brush" },
	{ tip: "neon", title: "Neon", icon: "shimmer" },
] as const;

export const metaOf = (tip: PenTipChoice): PenTipMeta =>
	TIPS.find((item) => item.tip === tip) ?? TIPS[0];

export const ENDS: readonly {
	ends: PenEnds;
	title: string;
	icon: PenTipMeta["icon"];
}[] = [
	{ ends: "square", title: "Square", icon: "square" },
	{ ends: "rounded", title: "Rounded", icon: "square-rounded" },
	{ ends: "round", title: "Round", icon: "circle" },
];

export const SMOOTHING_TITLES: Record<Smoothing, string> = {
	off: "Off",
	light: "Light",
	strong: "Strong",
};

function dotStyle(settings: PenSettings) {
	const { tip } = settings;
	return {
		color: penColor(settings),
		tip: tip === "pen" ? undefined : tip,
		ends: penEndsOf(settings) ?? undefined,
		opacity: penOpacity(settings) ?? undefined,
	};
}

export type PenStyle = Pick<
	PenController,
	"settings" | "change" | "preview" | "endPreview" | "shortSide"
>;

export function PenSizeOptions({
	controller: { settings, change, preview, endPreview, shortSide },
	nowrap = false,
	inCard = false,
	onPickPreset,
}: {
	controller: PenStyle;
	nowrap?: boolean;
	inCard?: boolean;
	onPickPreset?: () => void;
}) {
	const { tip } = settings;
	const saved = settings.sizes[tip];
	const sized = (along: number) =>
		withPenSize(settings, sliderToSize(tip, along));
	const { draft, move, end } = useSliderDraft(
		sizeToSlider(tip, saved),
		(along) => preview(sized(along)),
		endPreview,
		(along) => change(sized(along)),
	);
	const [scrubPx, setScrubPx] = useState<number | null>(null);
	const share =
		scrubPx !== null
			? withPenSizePx(settings, scrubPx, shortSide).sizes[tip]
			: draft === null
				? saved
				: sliderToSize(tip, draft);
	const px = scrubPx ?? penSizePx(share, shortSide);
	const chosen = presetIndex(tip, share);
	const style = dotStyle(settings);
	return (
		<View style={styles.sizeOptions}>
			<ToolChoices nowrap={nowrap} spread={inCard}>
				{PEN_SIZES[tip].map((preset, index) => (
					<RingChoice
						key={preset}
						label={`Size ${index + 1} of ${PEN_SIZES[tip].length}`}
						selected={index === chosen}
						onPress={() => {
							change(withPenSize(settings, preset));
							onPickPreset?.();
						}}
					>
						<SizeDot size={SIZE_DOTS[index]} {...style} />
					</RingChoice>
				))}
			</ToolChoices>
			<ToolSlider
				label="Size"
				showLabel={inCard}
				value={draft ?? sizeToSlider(tip, share)}
				valueText={`${px} px`}
				numeric={{
					value: px,
					unit: "px",
					accessibilityLabel: "Brush size in pixels",
					min: 1,
					max: shortSide,
					onCommit: (nextPx) => {
						const next = withPenSizePx(settings, nextPx, shortSide);
						if (next !== settings) change(next);
					},
					onScrub: (nextPx) => {
						setScrubPx(nextPx);
						preview(withPenSizePx(settings, nextPx, shortSide));
					},
					onScrubEnd: () => {
						setScrubPx(null);
						endPreview();
					},
				}}
				thumbColor={style.color}
				onMove={move}
				onEnd={end}
				onStep={(step) => {
					const next = stepPenSize(settings, step);
					if (next !== settings) change(next);
				}}
			/>
		</View>
	);
}

export function PenOpacitySlider({
	controller: { settings, change, preview, endPreview },
	showLabel = false,
}: {
	controller: PenStyle;
	showLabel?: boolean;
}) {
	const saved = penOpacity(settings);
	const faded = (along: number) =>
		withPenOpacity(settings, sliderToOpacity(along));
	const { draft, move, end } = useSliderDraft(
		opacityToSlider(saved ?? 1),
		(along) => preview(faded(along)),
		endPreview,
		(along) => change(faded(along)),
	);
	if (saved === null) return null;
	const opacity = draft === null ? saved : sliderToOpacity(draft);
	const percent = Math.round(opacity * 100);
	const color = penColor(settings);
	return (
		<ToolSlider
			label="Opacity"
			showLabel={showLabel}
			value={draft ?? opacityToSlider(saved)}
			min={Math.round(MIN_OPACITY * 100)}
			now={percent}
			valueText={`${percent}%`}
			thumbColor={color}
			track={fadeTo("right", color, MIN_OPACITY)}
			onMove={move}
			onEnd={end}
			onStep={(step) => {
				const next = withPenOpacity(settings, saved + step * 0.05);
				if (next !== settings) change(next);
			}}
		/>
	);
}

export function PenPanel({
	controller: { settings, change, tray, showInTray },
}: {
	controller: PenController;
}) {
	const { trayOpen, toggleTray, closeTray } = useEditorContext();

	const openCard = (content: PenTray) => {
		if (trayOpen && tray === content) {
			closeTray();
			return;
		}
		showInTray(content);
		if (!trayOpen) toggleTray();
	};

	return (
		<ToolRow>
			{TIPS.map(({ tip, title, icon }) => {
				const selected = settings.tip === tip;
				return (
					<ToolButton
						key={tip}
						label={title}
						icon={icon}
						glyph={(ink) => (
							<PenGlyph
								icon={tip}
								ink={ink}
								color={penColor({ ...settings, tip })}
							/>
						)}
						tall
						selected={selected}
						opensCard={selected}
						open={selected ? trayOpen && tray === "style" : undefined}
						onPress={() =>
							selected ? openCard("style") : change({ ...settings, tip })
						}
					/>
				);
			})}
			<ToolButton
				label="Color"
				icon="palette-outline"
				glyph={<ColorWell color={penColor(settings)} />}
				tall
				open={trayOpen && tray === "color"}
				onPress={() => openCard("color")}
			/>
		</ToolRow>
	);
}

export function PenCard({ controller }: { controller: PenController }) {
	const { bottomInset, rightInset, closeTray } = useEditorContext();
	const color = controller.tray === "color";
	return (
		<ToolOptions
			card
			closeLabel={color ? "Close pen color" : "Close pen options"}
			bottomInset={bottomInset}
			rightInset={rightInset}
			onClose={closeTray}
			dismissOnOutsidePress={false}
		>
			{color ? (
				<PenColorOptions controller={controller} />
			) : (
				<>
					<PenSizeOptions controller={controller} inCard />
					<PenOpacitySlider controller={controller} showLabel />
					<MoreOptions controller={controller} />
				</>
			)}
		</ToolOptions>
	);
}

function PenColorOptions({
	controller: { settings, change },
}: {
	controller: PenController;
}) {
	const { customColor, onPickCustom, onEyedropper } = useColorTarget((color) =>
		change(withPenColor(settings, color)),
	);
	return (
		<ColorOptions
			value={penColor(settings)}
			customColor={customColor}
			onPick={(color) => color && change(withPenColor(settings, color))}
			onPickCustom={onPickCustom}
			onEyedropper={onEyedropper}
		/>
	);
}

function MoreOptions({
	controller: { settings, change },
}: {
	controller: PenController;
}) {
	const [open, setOpen] = useState(false);
	const ends = penEndsOf(settings);
	return (
		<>
			<Pressable
				onPress={() => setOpen(!open)}
				accessibilityRole="button"
				accessibilityLabel="More"
				accessibilityState={{ expanded: open }}
				aria-expanded={open}
				style={(state) => {
					const { pressed, hovered } = interaction(state);
					return [
						styles.more,
						webTransition,
						hovered && styles.moreHovered,
						pressed && styles.morePressed,
					];
				}}
			>
				<Text style={styles.moreLabel}>More</Text>
				<MaterialCommunityIcons
					name={open ? "minus" : "plus"}
					size={18}
					color={colors.textPrimary}
				/>
			</Pressable>
			{open && ends !== null && (
				<View style={styles.row}>
					<Text style={styles.rowLabel}>Ends</Text>
					<View style={styles.ends}>
						{ENDS.map((each) => (
							<RingChoice
								key={each.ends}
								variant="highlight"
								label={`${each.title} ends`}
								selected={ends === each.ends}
								onPress={() => change(withPenEnds(settings, each.ends))}
							>
								{(ink) => (
									<MaterialCommunityIcons
										name={each.icon}
										size={20}
										color={ink}
									/>
								)}
							</RingChoice>
						))}
					</View>
				</View>
			)}
			{open && (
				<View style={styles.row}>
					<Text style={styles.rowLabel}>Smoothing</Text>
					<View style={styles.smoothing}>
						<Segmented
							accessibilityLabel="Smoothing"
							options={smoothings.map((each) => ({
								title: SMOOTHING_TITLES[each],
							}))}
							selected={smoothings.indexOf(settings.smoothing)}
							onSelect={(index) => {
								const next = smoothings[index];
								if (next) change({ ...settings, smoothing: next });
							}}
						/>
					</View>
				</View>
			)}
		</>
	);
}

function ColorWell({ color }: { color: string }) {
	return <View style={[styles.colorWell, { backgroundColor: color }]} />;
}

const styles = StyleSheet.create({
	sizeOptions: {
		gap: space.xxs,
	},
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.sm,
	},
	rowLabel: {
		...typography.labelStrong,
		minWidth: 68,
		color: colors.textSecondary,
	},
	// Each over the middle of a Smoothing choice.
	ends: {
		flex: 1,
		flexDirection: "row",
		justifyContent: "space-around",
	},
	smoothing: {
		flex: 1,
	},
	more: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		minHeight: 40,
		// The hover's reach past the label, which stays in line with the rest.
		paddingHorizontal: space.xs,
		marginHorizontal: -space.xs,
		borderRadius: radii.small,
	},
	moreHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	morePressed: {
		backgroundColor: colors.pressedOverlay,
	},
	moreLabel: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	colorWell: {
		width: 28,
		height: 28,
		borderRadius: 14,
		borderWidth: 1,
		borderColor: colors.swatchRing,
	},
});
