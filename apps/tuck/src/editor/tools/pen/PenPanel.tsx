import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { fadeTo } from "@/ui/color/gradient";
import { RingChoice } from "@/ui/controls/RingChoice";
import { Segmented } from "@/ui/controls/Segmented";
import { colors, space } from "@/ui/theme";
import {
	MIN_OPACITY,
	PEN_SIZES,
	type PenEnds,
} from "../../layers/drawing/drawing";
import { ColorOptions } from "../../shell/ColorOptions";
import { SIZE_DOTS, SizeDot, ToolSlider } from "../../shell/SizeControls";
import { ToolButton, ToolRow } from "../../shell/ToolButton";
import { ToolChoices, ToolOption, ToolOptions } from "../../shell/ToolOptions";
import { useColorTarget, useEditorContext } from "../editorContext";
import {
	opacityToSlider,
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

// Holds a drag until the finger lifts, so it's one undo step. One that ends where
// it began changes nothing, so a mark's own value isn't rounded to the slider's.
function useDraft(
	at: number,
	preview: (along: number) => void,
	endPreview: () => void,
	commit: (along: number) => void,
) {
	const [draft, setDraft] = useState<number | null>(null);
	// A tap begins and ends in one go, before the draft renders.
	const latest = useRef<number | null>(null);
	const start = useRef(at);
	// A slider taken away mid-drag never ends it.
	useEffect(() => endPreview, [endPreview]);
	return {
		draft,
		move: (along: number) => {
			if (latest.current === null) start.current = at;
			latest.current = along;
			setDraft(along);
			preview(along);
		},
		end: () => {
			const along = latest.current;
			latest.current = null;
			setDraft(null);
			if (along !== null && along !== start.current) commit(along);
			endPreview();
		},
	};
}

export type PenStyle = Pick<
	PenController,
	"settings" | "change" | "preview" | "endPreview" | "shortSide"
>;

export function PenSizeOptions({
	controller: { settings, change, preview, endPreview, shortSide },
	nowrap = false,
	onPickPreset,
}: {
	controller: PenStyle;
	nowrap?: boolean;
	onPickPreset?: () => void;
}) {
	const { tip } = settings;
	const saved = settings.sizes[tip];
	const sized = (along: number) =>
		withPenSize(settings, sliderToSize(tip, along));
	const { draft, move, end } = useDraft(
		sizeToSlider(tip, saved),
		(along) => preview(sized(along)),
		endPreview,
		(along) => change(sized(along)),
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
	const { draft, move, end } = useDraft(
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
