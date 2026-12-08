import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useContext, useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import { RingChoice } from "@/ui/controls/RingChoice";
import { Surface } from "@/ui/controls/Surface";
import { colors, radii, space, typography } from "@/ui/theme";
import { BarButton } from "../../shell/ContextBar";
import { OptionSegments } from "../../shell/OptionSegments";
import { SizeChoices } from "../../shell/SizeControls";
import { ToolButton, ToolRow } from "../../shell/ToolButton";
import { ToolChoices, ToolOption, ToolOptions } from "../../shell/ToolOptions";
import { TrayHeight } from "../../shell/Tray";
import { useEditorContext } from "../editorContext";
import { applyButtons, BRUSH_EDGES, resizeButtons, TAP_MODES } from "./CutBar";
import { cutSizeIndex, isCutBrush, withCutSize } from "./cutSettings";
import type { CutController, CutTray } from "./useCutTool";

/**
 * Cut's tools, in place of the toolbar while cutting an image out. Stable 6-button row:
 * [Subjects] [Tap] [Paint in ▾] [Paint out ▾] [Invert] [Actions ▾].
 */
export function CutPanel({ controller }: { controller: CutController }) {
	const { trayOpen, toggleTray, closeTray } = useEditorContext();
	const {
		settings,
		tool,
		finding,
		findAll,
		inverting,
		invert,
		change,
		tray,
		showInTray,
	} = controller;

	const openTray = (content: CutTray) => {
		if (trayOpen && tray === content) {
			closeTray();
			return;
		}
		showInTray(content);
		if (!trayOpen) toggleTray();
	};

	const pickBrush = (choice: "add" | "subtract") => {
		if (tool === choice) {
			openTray("brush");
		} else {
			change({ ...settings, tool: choice });
		}
	};

	return (
		<ToolRow>
			{findAll && (
				<ToolButton
					label="Subjects"
					icon="select-group"
					busy={finding === "all"}
					onPress={findAll}
				/>
			)}
			<ToolButton
				label="Tap"
				icon="gesture-tap"
				selected={tool === "tap"}
				busy={finding === "one"}
				onPress={() => change({ ...settings, tool: "tap" })}
			/>
			<ToolButton
				label="Paint in"
				icon="brush"
				selected={tool === "add"}
				open={trayOpen && tray === "brush" && tool === "add"}
				onPress={() => pickBrush("add")}
			/>
			<ToolButton
				label="Paint out"
				icon="eraser"
				selected={tool === "subtract"}
				open={trayOpen && tray === "brush" && tool === "subtract"}
				onPress={() => pickBrush("subtract")}
			/>
			<ToolButton
				label="Invert"
				icon="select-inverse"
				busy={inverting}
				disabled={!invert}
				onPress={() => invert?.()}
			/>
			<ToolButton
				label="Actions"
				icon="dots-horizontal"
				open={trayOpen && tray === "apply"}
				onPress={() => openTray("apply")}
			/>
		</ToolRow>
	);
}

/**
 * Floating modifier pill shown above the dock when the Tap tool is active.
 * Houses [+ Adds | − Subtracts] and [Smaller | Larger] stepping buttons,
 * under a line saying what to do first until something is chosen.
 */
export function TapModifierPill({ controller }: { controller: CutController }) {
	const { wide, bottomInset, rightInset = 0 } = useEditorContext();
	if (wide || controller.tool !== "tap") return null;
	return (
		<TapModifierPillContent
			controller={controller}
			bottomInset={bottomInset}
			rightInset={rightInset}
		/>
	);
}

function TapModifierPillContent({
	controller,
	bottomInset,
	rightInset,
}: {
	controller: CutController;
	bottomInset: number;
	rightInset: number;
}) {
	const setHeight = useContext(TrayHeight);
	useEffect(() => () => setHeight(0), [setHeight]);
	const { settings, setTapMode, resize, canCommit, findAll, finding } =
		controller;

	return (
		<View
			style={[
				styles.pillArea,
				{ bottom: bottomInset + 8, paddingRight: rightInset },
			]}
			pointerEvents="box-none"
			onLayout={(event) => setHeight(event.nativeEvent.layout.height + 8)}
		>
			{!canCommit && finding === null && (
				<Surface style={styles.pill} contentStyle={styles.hintContent}>
					<Text style={styles.hint}>
						{findAll
							? "Tap or drag around what to cut out, or choose Subjects"
							: "Tap what to cut out, or drag a box around it"}
					</Text>
				</Surface>
			)}
			<Surface style={styles.pill} contentStyle={styles.pillContent}>
				<OptionSegments
					label="Tap mode"
					options={TAP_MODES}
					selected={TAP_MODES.findIndex(
						({ mode }) => mode === settings.tapMode,
					)}
					onSelect={(index) => {
						const next = TAP_MODES[index]?.mode;
						if (next && next !== settings.tapMode) setTapMode(next);
					}}
				/>
				{resize && (
					<>
						<View style={styles.divider} />
						{resizeButtons(resize, BarButton)}
					</>
				)}
			</Surface>
		</View>
	);
}

/**
 * In a tray above the dock, either the Apply menu's actions, or the size of
 * the brush in use and whether both brushes' edges are soft. Tap has no
 * options, so no brush options show for it.
 */
export function CutOptions({ controller }: { controller: CutController }) {
	const { bottomInset, rightInset, closeTray } = useEditorContext();
	const { settings, tool, change: onChange, tray } = controller;
	if (tray === "apply") {
		// More than four don't fit a phone's width, so they split into two
		// rows, the top one as long or longer.
		const actions = applyButtons(controller, ToolButton);
		const columns =
			actions.length > 4 ? Math.ceil(actions.length / 2) : actions.length;
		return (
			<ToolOptions
				closeLabel="Close Actions"
				bottomInset={bottomInset}
				rightInset={rightInset}
				onClose={closeTray}
			>
				<View style={styles.actions}>
					{actions.map((action) => (
						<View
							key={action.key}
							style={[styles.action, { width: `${100 / columns}%` }]}
						>
							{action}
						</View>
					))}
				</View>
			</ToolOptions>
		);
	}
	if (!isCutBrush(tool)) return null;
	return (
		<ToolOptions
			closeLabel="Close brush options"
			bottomInset={bottomInset}
			rightInset={rightInset}
			onClose={closeTray}
			dismissOnOutsidePress={false}
		>
			<ToolOption label="Size">
				<SizeChoices
					index={cutSizeIndex(settings, tool)}
					color={tool === "add" ? colors.textPrimary : null}
					onPick={(index) => onChange(withCutSize(settings, tool, index))}
				/>
			</ToolOption>
			<ToolOption label="Edge">
				<ToolChoices>
					{BRUSH_EDGES.map(({ soft, title, icon }) => (
						<RingChoice
							key={String(soft)}
							variant="highlight"
							label={`${title} edge`}
							selected={settings.soft === soft}
							onPress={() => onChange({ ...settings, soft })}
						>
							{(ink) => (
								<MaterialCommunityIcons name={icon} size={22} color={ink} />
							)}
						</RingChoice>
					))}
				</ToolChoices>
			</ToolOption>
		</ToolOptions>
	);
}

const styles = StyleSheet.create({
	pillArea: {
		position: "absolute",
		left: 0,
		right: 0,
		alignItems: "center",
		gap: space.xs,
		pointerEvents: "box-none",
		zIndex: 5,
	},
	pill: {
		borderRadius: radii.large,
	},
	// A Surface fills its box, which in a column held up only by `bottom`
	// grows each pill tall on native: these hug their content instead.
	hintContent: {
		flexGrow: 0,
		paddingHorizontal: space.sm,
		paddingVertical: space.xs,
	},
	hint: {
		...typography.label,
		color: colors.textSecondary,
	},
	pillContent: {
		flexGrow: 0,
		flexDirection: "row",
		alignItems: "center",
		paddingHorizontal: space.xs,
		paddingVertical: 4,
		gap: 4,
	},
	divider: {
		width: 1,
		height: 20,
		backgroundColor: colors.borderStrong,
		marginHorizontal: 4,
	},
	actions: {
		flexDirection: "row",
		flexWrap: "wrap",
		justifyContent: "center",
		rowGap: space.xs,
	},
	action: {
		alignItems: "center",
	},
});
