import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { type ComponentProps, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { fadeTo } from "@/ui/color/gradient";
import { RingChoice } from "@/ui/controls/RingChoice";
import { Segmented } from "@/ui/controls/Segmented";
import { colors, space } from "@/ui/theme";
import { MIN_OPACITY, type PenEnds } from "../../layers/drawing/drawing";
import { ColorOptions } from "../../shell/ColorOptions";
import { SIZE_DOTS, SizeDot, ToolSlider } from "../../shell/SizeControls";
import { ToolButton, ToolRow } from "../../shell/ToolButton";
import { ToolChoices, ToolOption, ToolOptions } from "../../shell/ToolOptions";
import { useColorTarget, useEditorContext } from "../editorContext";
import {
	opacityToSlider,
	PEN_SIZES,
	type PenSettings,
	type PenTipChoice,
	penColor,
	penEndsOf,
	penOpacity,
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
} from "./penSettings";
import type { PenController } from "./usePenTool";
export type PenTipMeta = {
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

// What a dot previewing the current tip looks like besides its size.
function dotStyle(settings: PenSettings) {
	const { tip } = settings;
	return {
		color: penColor(settings),
		tip: tip === "pen" ? undefined : tip,
		ends: penEndsOf(settings) ?? undefined,
		opacity: penOpacity(settings) ?? undefined,
	};
}

/**
 * Where a slider is dragged to, 0–1, kept apart from the settings until the
 * finger lifts, so a drag is one change (one undo step on a mark). A drag
 * that ends where the slider was (`at`) changes nothing, so a mark's own
 * value isn't rounded to a slider's.
 */
function useDraft(at: number, commit: (along: number) => void) {
	const [draft, setDraft] = useState<number | null>(null);
	// A tap begins and ends in one go, before the draft renders.
	const latest = useRef<number | null>(null);
	const start = useRef(at);
	return {
		draft,
		move: (along: number) => {
			if (latest.current === null) start.current = at;
			latest.current = along;
			setDraft(along);
		},
		end: () => {
			const along = latest.current;
			latest.current = null;
			setDraft(null);
			if (along !== null && along !== start.current) commit(along);
		},
	};
}

/**
 * The current tip's size: its five quick picks, then a slider for any width
 * between and past them, written in the photo's pixels. A quick pick is
 * marked only while the width is one.
 */
export function PenSizeOptions({
	controller: { settings, change, shortSide },
	nowrap = false,
	onPickPreset,
}: {
	controller: PenController;
	nowrap?: boolean;
	onPickPreset?: () => void;
}) {
	const { tip } = settings;
	const saved = settings.sizes[tip];
	const { draft, move, end } = useDraft(sizeToSlider(tip, saved), (along) =>
		change(withPenSize(settings, sliderToSize(tip, along))),
	);
	const share = draft === null ? saved : sliderToSize(tip, draft);
	const chosen = presetIndex(tip, share);
	const style = dotStyle(settings);
	return (
		<View style={styles.sizeOptions}>
			<ToolChoices nowrap={nowrap}>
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
				value={draft ?? sizeToSlider(tip, saved)}
				valueText={`${Math.max(1, Math.round(share * shortSide))} px`}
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

// The ink's opacity, over a track fading in the ink's color, named in a
// tray (`showLabel`). Not for the highlighter.
export function PenOpacitySlider({
	controller: { settings, change },
	showLabel = false,
}: {
	controller: PenController;
	showLabel?: boolean;
}) {
	const saved = penOpacity(settings);
	const { draft, move, end } = useDraft(opacityToSlider(saved ?? 1), (along) =>
		change(withPenOpacity(settings, sliderToOpacity(along))),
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

/**
 * Dock buttons on phone:
 * - 4 tips: 1-tap toggling between Pen, Highlighter, Marker, Neon.
 * - Style button showing current swatch, opening shared tray.
 */
export function PenPanel({
	controller: { settings, change },
}: {
	controller: PenController;
}) {
	const { trayOpen, toggleTray } = useEditorContext();

	const selectTip = (tip: PenTipChoice) => {
		if (settings.tip === tip) {
			toggleTray();
		} else {
			change({ ...settings, tip });
		}
	};

	return (
		<ToolRow>
			{TIPS.map(({ tip, title, icon }) => (
				<ToolButton
					key={tip}
					label={title}
					icon={icon}
					selected={settings.tip === tip}
					onPress={() => selectTip(tip)}
				/>
			))}
			<ToolButton
				label="Style"
				icon="palette-outline"
				glyph={<ColorGlyph color={penColor(settings)} />}
				open={trayOpen}
				onPress={toggleTray}
			/>
		</ToolRow>
	);
}

/**
 * Tray rising above the phone dock with the current tip's options: color,
 * size, opacity, ends, and smoothing. The tips themselves are the dock's,
 * just under it.
 */
export function PenTray({ controller }: { controller: PenController }) {
	const { settings, change } = controller;
	const { bottomInset, rightInset, closeTray } = useEditorContext();
	const { customColor, onPickCustom, onEyedropper } = useColorTarget((color) =>
		change(withPenColor(settings, color)),
	);
	const color = penColor(settings);
	const ends = penEndsOf(settings);

	return (
		<ToolOptions
			closeLabel="Close pen options"
			bottomInset={bottomInset}
			rightInset={rightInset}
			onClose={closeTray}
			dismissOnOutsidePress={false}
		>
			<ToolOption label="Color">
				<ColorOptions
					value={color}
					customColor={customColor}
					onPick={(c) => c && change(withPenColor(settings, c))}
					onPickCustom={onPickCustom}
					onEyedropper={onEyedropper}
				/>
			</ToolOption>
			<ToolOption label="Size">
				<PenSizeOptions controller={controller} />
			</ToolOption>
			<PenOpacitySlider controller={controller} showLabel />
			<View style={styles.pair}>
				{ends !== null && (
					<ToolOption label="Ends">
						<View style={styles.endsChoices}>
							<ToolChoices nowrap>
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
							</ToolChoices>
						</View>
					</ToolOption>
				)}
				<View style={styles.smoothing}>
					<ToolOption label="Smoothing">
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
					</ToolOption>
				</View>
			</View>
		</ToolOptions>
	);
}

function ColorGlyph({ color }: { color: string }) {
	return <View style={[styles.colorTile, { backgroundColor: color }]} />;
}

const styles = StyleSheet.create({
	sizeOptions: {
		gap: space.xxs,
	},
	pair: {
		flexDirection: "row",
		gap: space.sm,
	},
	// Pulls the 36px highlight boxes flush with the label above, leaving more
	// width for Smoothing on 375pt phones.
	endsChoices: {
		marginHorizontal: -4,
	},
	smoothing: {
		flexGrow: 1,
		flexShrink: 1,
	},
	colorTile: {
		width: 22,
		height: 22,
		borderRadius: 6,
		borderWidth: 1,
		borderColor: colors.swatchRing,
	},
});
