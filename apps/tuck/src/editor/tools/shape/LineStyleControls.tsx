import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Pressable, StyleSheet, View } from "react-native";
import { RingChoice } from "@/ui/controls/RingChoice";
import { Segmented } from "@/ui/controls/Segmented";
import { interaction } from "@/ui/interaction";
import { Text } from "@/ui/Text";
import {
	colors,
	compactControls,
	radii,
	space,
	typography,
	webTransition,
} from "@/ui/theme";
import { BarChip } from "../../controls/BarControls";
import { OptionSegments } from "../../controls/OptionSegments";
import { PropertyRow } from "../../controls/PropertyRow";
import { ToolChoices, ToolOption } from "../../controls/ToolTray";
import {
	type LineRouting,
	type LineTip,
	lineRoutings,
	lineTips,
} from "../../layers/shape/shape";
import {
	type ShapeSettings,
	withBothLineTips,
	withSwappedLineTips,
} from "./shapeSettings";
import type { ShapeStyleControls } from "./useShapeTool";

const ROUTING_LABELS: Record<LineRouting, string> = {
	straight: "Straight",
	curved: "Curved",
	elbow: "Elbow",
};

const TIP_LABELS: Record<LineTip, string> = {
	none: "None",
	arrow: "Arrow",
	chevron: "Chevron",
	dot: "Dot",
	bar: "Bar",
};

function RoutingGlyph({
	routing,
	color,
}: {
	routing: LineRouting;
	color: string;
}) {
	if (routing === "straight") {
		return (
			<View style={styles.glyphBox}>
				<View style={[styles.straightLine, { backgroundColor: color }]} />
			</View>
		);
	}
	if (routing === "curved") {
		return (
			<View style={styles.glyphBox}>
				<View style={[styles.curvedArc, { borderColor: color }]} />
			</View>
		);
	}
	return (
		<View style={styles.glyphBox}>
			<View style={[styles.elbowArch, { borderColor: color }]} />
		</View>
	);
}

function TipGlyph({
	tip,
	side,
	color,
}: {
	tip: LineTip;
	side: "start" | "end";
	color: string;
}) {
	const flipped = side === "start";
	return (
		<View style={[styles.glyphBox, flipped && { transform: [{ scaleX: -1 }] }]}>
			<View style={[styles.tipShaft, { backgroundColor: color }]} />
			{tip === "arrow" && (
				<View style={[styles.tipArrow, { borderLeftColor: color }]} />
			)}
			{tip === "chevron" && (
				<View style={[styles.tipChevron, { borderColor: color }]} />
			)}
			{tip === "dot" && (
				<View style={[styles.tipDot, { backgroundColor: color }]} />
			)}
			{tip === "bar" && (
				<View style={[styles.tipBar, { backgroundColor: color }]} />
			)}
		</View>
	);
}

function EndsSummaryGlyph({
	startTip,
	endTip,
	color,
}: {
	startTip: LineTip;
	endTip: LineTip;
	color: string;
}) {
	return (
		<View style={styles.endsSummary}>
			<TipGlyph tip={startTip} side="start" color={color} />
			<TipGlyph tip={endTip} side="end" color={color} />
		</View>
	);
}

function routingSegmentOptions() {
	return lineRoutings.map((routing) => ({
		title: ROUTING_LABELS[routing],
		glyph: (ink: string) => <RoutingGlyph routing={routing} color={ink} />,
	}));
}

function tipSegmentOptions(side: "start" | "end") {
	return lineTips.map((tip) => ({
		title: `${side === "start" ? "Start" : "End"}: ${TIP_LABELS[tip]}`,
		glyph: (ink: string) => <TipGlyph tip={tip} side={side} color={ink} />,
	}));
}

function ActionButton({
	label,
	icon,
	disabled = false,
	onPress,
}: {
	label: string;
	icon: "swap-horizontal" | "arrow-left-right";
	disabled?: boolean;
	onPress: () => void;
}) {
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityState={{ disabled }}
			disabled={disabled}
			onPress={onPress}
			hitSlop={compactControls ? 4 : 6}
			style={(state) => {
				const { hovered, pressed } = interaction(state);
				return [
					styles.actionButton,
					webTransition,
					hovered && styles.actionButtonHover,
					pressed && styles.actionButtonPressed,
					disabled && styles.actionButtonDisabled,
				];
			}}
		>
			<MaterialCommunityIcons
				name={icon}
				size={16}
				color={colors.textPrimary}
			/>
			<Text numberOfLines={1} style={styles.actionLabel}>
				{label}
			</Text>
		</Pressable>
	);
}

function LineQuickActions({
	settings,
	change,
}: {
	settings: ShapeSettings;
	change: (next: ShapeSettings) => void;
}) {
	const bothSame =
		settings.startTip !== "none" && settings.startTip === settings.endTip;
	return (
		<View style={styles.actionRow}>
			<ActionButton
				label="Swap ends"
				icon="swap-horizontal"
				disabled={settings.startTip === settings.endTip}
				onPress={() => change(withSwappedLineTips(settings))}
			/>
			<ActionButton
				label={bothSame ? "Single end" : "Both ends"}
				icon="arrow-left-right"
				onPress={() => change(withBothLineTips(settings))}
			/>
		</View>
	);
}

function TipPickerChoices({
	side,
	selected,
	onSelect,
}: {
	side: "start" | "end";
	selected: LineTip;
	onSelect: (tip: LineTip) => void;
}) {
	return (
		<ToolChoices nowrap>
			{lineTips.map((tip) => (
				<RingChoice
					key={tip}
					variant="highlight"
					label={`${side === "start" ? "Start" : "End"} tip: ${TIP_LABELS[tip]}`}
					selected={selected === tip}
					onPress={() => {
						if (tip !== selected) onSelect(tip);
					}}
				>
					{(ink) => <TipGlyph tip={tip} side={side} color={ink} />}
				</RingChoice>
			))}
		</ToolChoices>
	);
}

export function LineRoutingSegments({
	controller: { settings, change },
}: {
	controller: ShapeStyleControls;
}) {
	return (
		<OptionSegments
			label="Line path"
			iconsOnly
			options={routingSegmentOptions()}
			selected={lineRoutings.indexOf(settings.lineRouting)}
			onSelect={(index) => {
				const next = lineRoutings[index];
				if (next && next !== settings.lineRouting) {
					change({ ...settings, lineRouting: next });
				}
			}}
		/>
	);
}

export function LineEndsChip({
	controller: { settings, change },
}: {
	controller: ShapeStyleControls;
}) {
	return (
		<BarChip
			label="Line ends"
			glyph={
				<EndsSummaryGlyph
					startTip={settings.startTip}
					endTip={settings.endTip}
					color={colors.textPrimary}
				/>
			}
		>
			<View style={styles.popover}>
				<View style={styles.section}>
					<Text style={styles.sectionLabel}>Start</Text>
					<TipPickerChoices
						side="start"
						selected={settings.startTip}
						onSelect={(startTip) => change({ ...settings, startTip })}
					/>
				</View>
				<View style={styles.section}>
					<Text style={styles.sectionLabel}>End</Text>
					<TipPickerChoices
						side="end"
						selected={settings.endTip}
						onSelect={(endTip) => change({ ...settings, endTip })}
					/>
				</View>
				<LineQuickActions settings={settings} change={change} />
			</View>
		</BarChip>
	);
}

export function LinePropertyRows({
	controller: { settings, change },
}: {
	controller: ShapeStyleControls;
}) {
	return (
		<>
			<PropertyRow label="Path" stacked>
				<Segmented
					accessibilityLabel="Line path"
					options={lineRoutings.map((routing) => ({
						title: ROUTING_LABELS[routing],
					}))}
					selected={lineRoutings.indexOf(settings.lineRouting)}
					onSelect={(index) => {
						const next = lineRoutings[index];
						if (next && next !== settings.lineRouting) {
							change({ ...settings, lineRouting: next });
						}
					}}
				/>
			</PropertyRow>
			<PropertyRow label="Start">
				<OptionSegments
					label="Start tip"
					iconsOnly
					variant="track"
					options={tipSegmentOptions("start")}
					selected={lineTips.indexOf(settings.startTip)}
					onSelect={(index) => {
						const next = lineTips[index];
						if (next && next !== settings.startTip) {
							change({ ...settings, startTip: next });
						}
					}}
				/>
			</PropertyRow>
			<PropertyRow label="End">
				<OptionSegments
					label="End tip"
					iconsOnly
					variant="track"
					options={tipSegmentOptions("end")}
					selected={lineTips.indexOf(settings.endTip)}
					onSelect={(index) => {
						const next = lineTips[index];
						if (next && next !== settings.endTip) {
							change({ ...settings, endTip: next });
						}
					}}
				/>
			</PropertyRow>
			<LineQuickActions settings={settings} change={change} />
		</>
	);
}

export function LineDockChip({
	controller: { settings, change },
}: {
	controller: ShapeStyleControls;
}) {
	return (
		<BarChip
			label="Path and ends"
			placement="above"
			text={ROUTING_LABELS[settings.lineRouting]}
		>
			<View style={styles.popover}>
				<Segmented
					accessibilityLabel="Line path"
					options={lineRoutings.map((routing) => ({
						title: ROUTING_LABELS[routing],
					}))}
					selected={lineRoutings.indexOf(settings.lineRouting)}
					onSelect={(index) => {
						const next = lineRoutings[index];
						if (next && next !== settings.lineRouting) {
							change({ ...settings, lineRouting: next });
						}
					}}
				/>
				<View style={styles.section}>
					<Text style={styles.sectionLabel}>Start</Text>
					<TipPickerChoices
						side="start"
						selected={settings.startTip}
						onSelect={(startTip) => change({ ...settings, startTip })}
					/>
				</View>
				<View style={styles.section}>
					<Text style={styles.sectionLabel}>End</Text>
					<TipPickerChoices
						side="end"
						selected={settings.endTip}
						onSelect={(endTip) => change({ ...settings, endTip })}
					/>
				</View>
				<LineQuickActions settings={settings} change={change} />
			</View>
		</BarChip>
	);
}

export function LineTrayOptions({
	controller: { settings, change },
}: {
	controller: ShapeStyleControls;
}) {
	return (
		<>
			<ToolOption label="Path">
				<Segmented
					accessibilityLabel="Line path"
					options={lineRoutings.map((routing) => ({
						title: ROUTING_LABELS[routing],
					}))}
					selected={lineRoutings.indexOf(settings.lineRouting)}
					onSelect={(index) => {
						const next = lineRoutings[index];
						if (next && next !== settings.lineRouting) {
							change({ ...settings, lineRouting: next });
						}
					}}
				/>
			</ToolOption>
			<ToolOption label="Start">
				<TipPickerChoices
					side="start"
					selected={settings.startTip}
					onSelect={(startTip) => change({ ...settings, startTip })}
				/>
			</ToolOption>
			<ToolOption label="End">
				<TipPickerChoices
					side="end"
					selected={settings.endTip}
					onSelect={(endTip) => change({ ...settings, endTip })}
				/>
			</ToolOption>
			<LineQuickActions settings={settings} change={change} />
		</>
	);
}

const styles = StyleSheet.create({
	glyphBox: {
		width: 18,
		height: 18,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
	},
	straightLine: {
		width: 15,
		height: 2,
		borderRadius: 1,
	},
	curvedArc: {
		width: 15,
		height: 9,
		borderTopWidth: 2,
		borderLeftWidth: 2,
		borderRightWidth: 2,
		borderTopLeftRadius: 9,
		borderTopRightRadius: 9,
		marginTop: 2,
	},
	elbowArch: {
		width: 14,
		height: 9,
		borderTopWidth: 2,
		borderLeftWidth: 2,
		borderRightWidth: 2,
		borderTopLeftRadius: 3,
		borderTopRightRadius: 3,
		marginTop: 2,
	},
	tipShaft: {
		width: 9,
		height: 2,
		borderRadius: 1,
	},
	tipArrow: {
		width: 0,
		height: 0,
		borderTopWidth: 4.5,
		borderBottomWidth: 4.5,
		borderLeftWidth: 6.5,
		borderTopColor: "transparent",
		borderBottomColor: "transparent",
		marginLeft: -1,
	},
	tipChevron: {
		width: 7,
		height: 7,
		borderTopWidth: 2,
		borderRightWidth: 2,
		transform: [{ rotate: "45deg" }],
		marginLeft: -4,
	},
	tipDot: {
		width: 6,
		height: 6,
		borderRadius: 3,
		marginLeft: -2,
	},
	tipBar: {
		width: 2,
		height: 11,
		borderRadius: 1,
		marginLeft: -1,
	},
	endsSummary: {
		flexDirection: "row",
		alignItems: "center",
		gap: 0,
	},
	popover: {
		gap: space.sm,
		minWidth: 224,
	},
	section: {
		gap: space.xxs,
	},
	sectionLabel: {
		...typography.label,
		color: colors.textSecondary,
	},
	actionRow: {
		flexDirection: "row",
		gap: space.xs,
	},
	actionButton: {
		flex: 1,
		height: compactControls ? 30 : 36,
		borderRadius: radii.small,
		backgroundColor: colors.controlFill,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 6,
		paddingHorizontal: space.xs,
	},
	actionButtonHover: {
		backgroundColor: colors.controlFillHover,
	},
	actionButtonPressed: {
		backgroundColor: colors.controlFillPressed,
		transform: [{ scale: 0.98 }],
	},
	actionButtonDisabled: {
		opacity: 0.4,
	},
	actionLabel: {
		...typography.label,
		color: colors.textPrimary,
	},
});
