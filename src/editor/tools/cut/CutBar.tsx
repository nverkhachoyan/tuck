import type MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ComponentProps } from "react";
import { StyleSheet, View } from "react-native";
import { colors, space } from "@/ui/theme";
import {
	BarButton,
	BarChip,
	BarGroup,
	BarSections,
} from "../../shell/ContextBar";
import { OptionSegments } from "../../shell/OptionSegments";
import { SizeChip } from "../../shell/SizeControls";
import type { ToolButton } from "../../shell/ToolButton";
import {
	type CutTapMode,
	type CutTool,
	cutSizeIndex,
	isCutBrush,
	withCutSize,
} from "./cutSettings";
import { removeBgSpec } from "./removeBgSpec";
import type { CutController } from "./useCutTool";

type Icon = ComponentProps<typeof MaterialCommunityIcons>["name"];

const CUT_TOOLS = [
	{ tool: "tap", title: "Tap", icon: "gesture-tap" },
	{ tool: "add", title: "Paint in", icon: "brush" },
	{ tool: "subtract", title: "Paint out", icon: "eraser" },
] as const satisfies readonly { tool: CutTool; title: string; icon: Icon }[];

const cutTools = (canPick: boolean) =>
	CUT_TOOLS.filter(({ tool }) => canPick || tool !== "tap");

export const TAP_MODES = [
	{ mode: "add", title: "Adds", icon: "plus-circle-outline" },
	{ mode: "subtract", title: "Subtracts", icon: "minus-circle-outline" },
] as const satisfies readonly { mode: CutTapMode; title: string; icon: Icon }[];

export const BRUSH_EDGES = [
	{ soft: true, title: "Soft", icon: "blur-radial" },
	{ soft: false, title: "Hard", icon: "circle" },
] as const satisfies readonly { soft: boolean; title: string; icon: Icon }[];

const APPLY_ACTIONS = [
	{ action: "removeBg", title: removeBgSpec.label, icon: removeBgSpec.icon },
	{ action: "newLayer", title: "New layer", icon: "layers-plus" },
	{ action: "adjust", title: "Adjust", icon: "tune-variant" },
	{ action: "remove", title: "Remove", icon: "selection-remove" },
	{ action: "redact", title: "Redact", icon: "blur" },
	{
		action: "saveSticker",
		title: "Save sticker",
		icon: "sticker-plus-outline",
	},
] as const satisfies readonly {
	action: keyof CutController["apply"];
	title: string;
	icon: Icon;
}[];

export function CutBar({ controller }: { controller: CutController }) {
	const { settings, tool, finding, findAll, inverting, invert } = controller;
	const { apply, change: onChange, resize, setTapMode } = controller;
	const options = cutTools(findAll !== undefined).map((option) => ({
		...option,
		busy: option.tool === "tap" && finding === "one",
	}));
	const selected = Math.max(
		0,
		options.findIndex((option) => option.tool === tool),
	);
	return (
		<BarSections>
			<BarGroup>
				<OptionSegments
					label="Cut tool"
					options={options}
					selected={selected}
					onSelect={(index) => {
						const next = options[index]?.tool;
						if (!next || next === tool) return;
						onChange({ ...settings, tool: next });
					}}
				/>
			</BarGroup>
			{tool === "tap" && (
				<BarGroup>
					<OptionSegments
						label="Taps"
						options={TAP_MODES}
						selected={TAP_MODES.findIndex(
							({ mode }) => mode === settings.tapMode,
						)}
						onSelect={(index) => {
							const next = TAP_MODES[index]?.mode;
							if (next && next !== settings.tapMode) setTapMode(next);
						}}
					/>
					{resize && resizeButtons(resize, BarButton)}
				</BarGroup>
			)}
			{isCutBrush(tool) && (
				<BarGroup>
					<SizeChip
						index={cutSizeIndex(settings, tool)}
						color={tool === "add" ? colors.textPrimary : null}
						onPick={(index) => onChange(withCutSize(settings, tool, index))}
					>
						{(close) => (
							<OptionSegments
								label="Edge"
								options={BRUSH_EDGES.map(({ title, icon }) => ({
									title,
									icon,
								}))}
								selected={BRUSH_EDGES.findIndex(
									(edge) => edge.soft === settings.soft,
								)}
								onSelect={(index) => {
									const edge = BRUSH_EDGES[index];
									if (edge && edge.soft !== settings.soft) {
										onChange({ ...settings, soft: edge.soft });
									}
									close();
								}}
							/>
						)}
					</SizeChip>
				</BarGroup>
			)}
			{(findAll || invert || apply.newLayer || apply.removeBg) && (
				<BarGroup>
					{findAll && (
						<BarButton
							label="Subjects"
							icon="select-group"
							busy={finding === "all"}
							onPress={findAll}
						/>
					)}
					{invert && (
						<BarButton
							label="Invert"
							icon="select-inverse"
							busy={inverting}
							onPress={invert}
						/>
					)}
					{(apply.newLayer || apply.removeBg) && (
						<BarChip label="Actions" icon="dots-horizontal" text="Actions">
							<View style={styles.menu}>
								{applyButtons(controller, BarButton)}
							</View>
						</BarChip>
					)}
				</BarGroup>
			)}
		</BarSections>
	);
}

// Plain array of siblings rather than a component so `FadeRow` measures each.
export function resizeButtons(
	resize: NonNullable<CutController["resize"]>,
	Button: typeof ToolButton | typeof BarButton,
) {
	return [
		<Button
			key="smaller"
			label="Smaller"
			icon="arrow-collapse-all"
			disabled={resize.index === 0}
			onPress={() => resize.step(-1)}
		/>,
		<Button
			key="larger"
			label="Larger"
			icon="arrow-expand-all"
			disabled={resize.index === resize.count - 1}
			onPress={() => resize.step(1)}
		/>,
	];
}

// Plain array of siblings rather than a component so `CutOptions` can lay
// them into columns by count and key.
export function applyButtons(
	{ apply, applying, stickerSaved, canAdjust }: CutController,
	Button: typeof ToolButton | typeof BarButton,
) {
	const actions = APPLY_ACTIONS.filter(
		({ action }) =>
			(action !== "adjust" || canAdjust) &&
			(action !== "removeBg" || apply.removeBg !== undefined),
	);
	return actions.map(({ action, title, icon }) => {
		const saved = action === "saveSticker" && stickerSaved;
		const onPress = apply[action];
		const busy = applying === action;
		return (
			<Button
				key={action}
				label={saved ? "Saved" : title}
				icon={saved ? "sticker-check-outline" : icon}
				busy={busy}
				disabled={!onPress || saved || (applying !== null && !busy)}
				onPress={() => onPress?.()}
			/>
		);
	});
}

const styles = StyleSheet.create({
	menu: {
		gap: space.xs,
		padding: space.xs,
	},
});
