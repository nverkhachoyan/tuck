import { StyleSheet, View } from "react-native";
import { colors } from "@/ui/theme";
import { PenGlyph } from "../controls/PenGlyph";
import { ToolButton, ToolRow } from "../controls/ToolButton";
import { useEditorContext } from "./editorContext";
import { eraserModeOf } from "./eraser/EraserPanel";
import { useEraserSettings } from "./eraser/useEraserTool";
import { TIPS } from "./pen/PenPanel";
import type { PenTipChoice } from "./pen/penSettings";
import { type PenController, usePenSettings } from "./pen/usePenTool";

/**
 * Shared mobile dock row for Pen and Eraser: the four standing pen tips beside
 * a hairline rule and a single Eraser slot (reflecting Pixel vs Stroke mode).
 * Tapping an inactive tool switches in place without closing the drawing dock;
 * tapping the active tool toggles its options card above the dock.
 */
export function DrawingDock({
	active,
	pen,
	onSwitchToEraser,
	onSwitchToPen,
}:
	| {
			active: "pen";
			pen: PenController;
			onSwitchToEraser: () => void;
			onSwitchToPen?: undefined;
	  }
	| {
			active: "eraser";
			pen?: undefined;
			onSwitchToEraser?: undefined;
			onSwitchToPen: () => void;
	  }) {
	const { trayOpen, toggleTray } = useEditorContext();
	const [savedPen, setSavedPen] = usePenSettings();
	const [eraserSettings] = useEraserSettings();

	const penSettings = active === "pen" ? pen.settings : savedPen;
	const eraserMeta = eraserModeOf(eraserSettings.mode);
	const eraserIcon =
		eraserSettings.mode === "stroke" ? "strokeEraser" : "eraser";
	const eraserSelected = active === "eraser";

	const handlePenPress = (tip: PenTipChoice) => {
		if (active === "pen") {
			if (pen.settings.tip === tip) toggleTray();
			else pen.change((current) => ({ ...current, tip }));
			return;
		}
		if (savedPen.tip !== tip) setSavedPen({ ...savedPen, tip });
		onSwitchToPen();
	};

	const handleEraserPress = () => {
		if (eraserSelected) toggleTray();
		else onSwitchToEraser?.();
	};

	return (
		<ToolRow>
			{TIPS.map(({ tip, title, icon }) => {
				const selected = active === "pen" && penSettings.tip === tip;
				return (
					<ToolButton
						key={tip}
						label={title}
						icon={icon}
						glyph={(ink) => (
							<PenGlyph icon={tip} ink={ink} color={penSettings.colors[tip]} />
						)}
						large
						selected={selected}
						opensCard={selected}
						open={selected ? trayOpen : undefined}
						onPress={() => handlePenPress(tip)}
					/>
				);
			})}
			<View style={styles.divider} />
			<ToolButton
				label={eraserMeta.title}
				icon={eraserMeta.icon}
				glyph={(ink) => <PenGlyph icon={eraserIcon} ink={ink} />}
				large
				selected={eraserSelected}
				opensCard={eraserSelected}
				open={eraserSelected ? trayOpen : undefined}
				onPress={handleEraserPress}
			/>
		</ToolRow>
	);
}

const styles = StyleSheet.create({
	divider: {
		width: StyleSheet.hairlineWidth,
		height: 36,
		backgroundColor: colors.borderStrong,
	},
});
