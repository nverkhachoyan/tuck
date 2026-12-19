import { SHAPE_ICONS } from "../controls/shapeIcons";
import type { ToolIcon, ToolPenGlyph, ToolVariant } from "../controls/toolList";
import { SHAPE_NAMES, type ShapeKind } from "../layers/shape/shape";
import { ERASER_MODES, eraserModeOf } from "./eraser/EraserPanel";
import type { EraserMode } from "./eraser/eraserSettings";
import { useEraserSettings } from "./eraser/useEraserTool";
import { FOCUS_MODE_OPTIONS } from "./focus/FocusPanel";
import type { FocusMode } from "./focus/focusSettings";
import { useFocusSettings } from "./focus/useFocusTool";
import { metaOf, TIPS } from "./pen/PenPanel";
import type { PenTipChoice } from "./pen/penSettings";
import { usePenSettings } from "./pen/usePenTool";
import { SHAPE_CATEGORIES } from "./shape/ShapePicker";
import { withShapeKind } from "./shape/shapeSettings";
import { useShapeSettings } from "./shape/useShapeTool";
import { BUILT_IN_SPECS } from "./toolSpecs";

export type ToolVariantConfig = {
	label: string;
	icon: ToolIcon;
	penGlyph?: ToolPenGlyph;
	activeVariant: string;
	variants: readonly ToolVariant[];
	selectVariant: (variantId: string) => void;
};

const SHAPE_VARIANTS: readonly ToolVariant[] = SHAPE_CATEGORIES.flatMap(
	(category) =>
		category.shapes.map((kind) => ({
			id: kind,
			label: SHAPE_NAMES[kind],
			icon: SHAPE_ICONS[kind],
			group: category.title,
		})),
);

const ERASER_VARIANTS: readonly ToolVariant[] = ERASER_MODES.map((m) => ({
	id: m.mode,
	label: m.title,
	icon: m.icon,
	penGlyph: { icon: m.mode === "stroke" ? "strokeEraser" : "eraser" },
}));

export const FOCUS_VARIANTS: readonly ToolVariant[] = FOCUS_MODE_OPTIONS.map(
	(option) => ({
		id: option.mode,
		label: option.title,
		icon: option.icon,
	}),
);

/**
 * Rail flyout variants for the 4 preference-backed variant tools (Pen, Shape,
 * Focus, Eraser), reading their saved preferences directly so closed tools
 * never need mounted controllers.
 */
export function useToolVariants(): Record<
	"pen" | "shape" | "focus" | "eraser",
	ToolVariantConfig
> {
	const [penSettings, setPenSettings] = usePenSettings();
	const [shapeSettings, setShapeSettings] = useShapeSettings();
	const [focusSettings, setFocusSettings] = useFocusSettings();
	const [eraserSettings, setEraserSettings] = useEraserSettings();

	const penMeta = metaOf(penSettings.tip);
	const penVariants: ToolVariant[] = TIPS.map((t) => ({
		id: t.tip,
		label: t.title,
		icon: t.icon,
		penGlyph: { icon: t.tip, color: penSettings.colors[t.tip] },
	}));

	return {
		pen: {
			label: penMeta.title,
			icon: penMeta.icon,
			penGlyph: {
				icon: penSettings.tip,
				color: penSettings.colors[penSettings.tip],
			},
			activeVariant: penSettings.tip,
			variants: penVariants,
			selectVariant: (tipId) =>
				setPenSettings({ ...penSettings, tip: tipId as PenTipChoice }),
		},
		shape: {
			// Keep a static Shapes icon and label in the toolbar rather than swapping
			// to whichever shape kind was last picked; flyout still switches kinds.
			label: BUILT_IN_SPECS.shape.label,
			icon: BUILT_IN_SPECS.shape.icon,
			activeVariant: shapeSettings.shape,
			variants: SHAPE_VARIANTS,
			selectVariant: (kind) =>
				setShapeSettings(withShapeKind(shapeSettings, kind as ShapeKind)),
		},
		focus: {
			label: BUILT_IN_SPECS.focus.label,
			icon:
				focusSettings.mode === "loupe" ? "magnify" : BUILT_IN_SPECS.focus.icon,
			activeVariant: focusSettings.mode,
			variants: FOCUS_VARIANTS,
			selectVariant: (mode) => {
				if (mode !== focusSettings.mode) {
					setFocusSettings({ ...focusSettings, mode: mode as FocusMode });
				}
			},
		},
		eraser: {
			// The tile keeps its short name ("Stroke eraser" would wrap in the rail)
			// and reflects the active mode via its icon.
			label: BUILT_IN_SPECS.eraser.label,
			icon: eraserModeOf(eraserSettings.mode).icon,
			penGlyph: {
				icon: eraserSettings.mode === "stroke" ? "strokeEraser" : "eraser",
			},
			activeVariant: eraserSettings.mode,
			variants: ERASER_VARIANTS,
			selectVariant: (mode) => {
				if (mode !== eraserSettings.mode) {
					setEraserSettings({ ...eraserSettings, mode: mode as EraserMode });
				}
			},
		},
	};
}
