import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { RingChoice } from "@/ui/controls/RingChoice";
import { colors, numerals, space } from "@/ui/theme";
import { BarChip, BarGroup, BarSections } from "../../controls/BarControls";
import { OptionSegments } from "../../controls/OptionSegments";
import { PenGlyph } from "../../controls/PenGlyph";
import {
	dotSizeFor,
	SIZE_DOTS,
	SizeDot,
	ToolSlider,
	useSliderDraft,
} from "../../controls/SizeControls";
import { ToolButton, ToolRow } from "../../controls/ToolButton";
import { ToolChoices, ToolOptions } from "../../controls/ToolTray";
import type { ToolIcon } from "../../controls/toolList";
import { useEditorContext } from "../editorContext";
import {
	ERASER_SIZES,
	type EraserMode,
	eraserPresetIndex,
	eraserSizePx,
	eraserSizeToSlider,
	sliderToEraserSize,
	stepEraserSize,
	withEraserSize,
	withEraserSizePx,
} from "./eraserSettings";
import type { EraserController } from "./useEraserTool";

export type EraserModeMeta = {
	mode: EraserMode;
	title: string;
	icon: ToolIcon;
};

export const ERASER_MODES: readonly EraserModeMeta[] = [
	{ mode: "eraser", title: "Eraser", icon: "eraser" },
	{ mode: "stroke", title: "Stroke eraser", icon: "gesture" },
];

export const eraserModeOf = (mode: EraserMode): EraserModeMeta =>
	ERASER_MODES.find((item) => item.mode === mode) ?? ERASER_MODES[0];

const noop = () => {};

function eraserDotSize(share: number): number {
	return dotSizeFor(
		eraserSizeToSlider(share),
		eraserSizeToSlider(ERASER_SIZES[0]),
		eraserSizeToSlider(ERASER_SIZES[ERASER_SIZES.length - 1]),
	);
}

function EraserSizeOptions({
	controller: { settings, change, shortSide },
	nowrap = false,
	inCard = false,
	onPickPreset,
}: {
	controller: EraserController;
	nowrap?: boolean;
	inCard?: boolean;
	onPickPreset?: () => void;
}) {
	const saved = settings.size;
	const { draft, move, end } = useSliderDraft(
		eraserSizeToSlider(saved),
		noop,
		noop,
		(along) => change(withEraserSize(settings, sliderToEraserSize(along))),
	);
	const [scrubPx, setScrubPx] = useState<number | null>(null);
	const share =
		scrubPx !== null
			? withEraserSizePx(settings, scrubPx, shortSide).size
			: draft === null
				? saved
				: sliderToEraserSize(draft);
	const px = scrubPx ?? eraserSizePx(share, shortSide);
	const chosen = eraserPresetIndex(share);
	return (
		<View style={styles.sizeOptions}>
			<ToolChoices nowrap={nowrap} spread={inCard}>
				{ERASER_SIZES.map((preset, index) => (
					<RingChoice
						key={preset}
						label={`Size ${index + 1} of ${ERASER_SIZES.length}`}
						selected={index === chosen}
						onPress={() => {
							change(withEraserSize(settings, preset));
							onPickPreset?.();
						}}
					>
						<SizeDot size={SIZE_DOTS[index]} color={null} />
					</RingChoice>
				))}
			</ToolChoices>
			<ToolSlider
				label="Size"
				showLabel={inCard}
				value={draft ?? eraserSizeToSlider(share)}
				valueText={`${px} px`}
				numeric={{
					value: px,
					unit: "px",
					accessibilityLabel: "Eraser size in pixels",
					min: 1,
					max: shortSide,
					onCommit: (nextPx) => {
						const next = withEraserSizePx(settings, nextPx, shortSide);
						if (next !== settings) change(next);
					},
					onScrub: setScrubPx,
					onScrubEnd: () => setScrubPx(null),
				}}
				thumbColor={colors.surface}
				onMove={move}
				onEnd={end}
				onStep={(step) => {
					const next = stepEraserSize(settings, step);
					if (next !== settings) change(next);
				}}
			/>
		</View>
	);
}

export function EraserBar({ controller }: { controller: EraserController }) {
	const { settings, setMode, shortSide } = controller;
	const px = eraserSizePx(settings.size, shortSide);
	return (
		<BarSections>
			<BarGroup>
				<OptionSegments
					label="Eraser"
					options={ERASER_MODES.map(({ mode, title }) => ({
						title,
						glyph: (ink) => (
							<PenGlyph
								icon={mode === "stroke" ? "strokeEraser" : "eraser"}
								ink={ink}
								size={20}
							/>
						),
					}))}
					selected={ERASER_MODES.findIndex(
						(item) => item.mode === settings.mode,
					)}
					onSelect={(index) => {
						const next = ERASER_MODES[index]?.mode;
						if (next) setMode(next);
					}}
				/>
				{settings.mode === "eraser" && (
					<BarChip
						label="Size"
						text={`${px} px`}
						textStyle={numerals}
						shortcut="[ ]"
						glyph={<SizeDot size={eraserDotSize(settings.size)} color={null} />}
					>
						{(close) => (
							<EraserSizeOptions
								controller={controller}
								nowrap
								onPickPreset={close}
							/>
						)}
					</BarChip>
				)}
			</BarGroup>
		</BarSections>
	);
}

export function EraserPanel({
	controller: { settings, setMode },
}: {
	controller: EraserController;
}) {
	const { trayOpen, toggleTray, closeTray } = useEditorContext();
	const selectMode = (mode: EraserMode) => {
		if (settings.mode === mode) {
			if (mode === "eraser") toggleTray();
			return;
		}
		if (mode === "stroke" && trayOpen) closeTray();
		setMode(mode);
	};
	return (
		<ToolRow>
			{ERASER_MODES.map(({ mode, title, icon }) => {
				const opensCard = settings.mode === mode && mode === "eraser";
				return (
					<ToolButton
						key={mode}
						label={title}
						icon={icon}
						glyph={(ink) => (
							<PenGlyph
								icon={mode === "stroke" ? "strokeEraser" : "eraser"}
								ink={ink}
							/>
						)}
						large
						selected={settings.mode === mode}
						opensCard={opensCard}
						open={opensCard ? trayOpen : undefined}
						onPress={() => selectMode(mode)}
					/>
				);
			})}
		</ToolRow>
	);
}

export function EraserCard({ controller }: { controller: EraserController }) {
	const { settings } = controller;
	const { bottomInset, rightInset, closeTray } = useEditorContext();
	if (settings.mode !== "eraser") return null;
	return (
		<ToolOptions
			card
			closeLabel="Close eraser options"
			bottomInset={bottomInset}
			rightInset={rightInset}
			onClose={closeTray}
			dismissOnOutsidePress={false}
		>
			<EraserSizeOptions controller={controller} inCard />
		</ToolOptions>
	);
}

const styles = StyleSheet.create({
	sizeOptions: {
		gap: space.xxs,
	},
});
