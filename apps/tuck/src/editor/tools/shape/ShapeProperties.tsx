import { Segmented } from "@/ui/controls/Segmented";
import { ColorChip } from "../../controls/ColorControls";
import { OptionSegments } from "../../controls/OptionSegments";
import { PropertyRow, PropertyRows } from "../../controls/PropertyRow";
import { ShadowSegments, withShadowColor } from "../../controls/ShadowControls";
import type { EditorDocument } from "../../document/document";
import type { Size } from "../../document/geometry";
import {
	isLineShape,
	isPhotoSlot,
	SHAPE_NAMES,
	type ShapeLayer,
	shapeFillModes,
	shapeStrokeStyles,
	supportsCornerRadius,
} from "../../layers/shape/shape";
import { useStore } from "../../store";
import { useColorTarget } from "../editorContext";
import { BadgePropertyRows } from "./BadgeControls";
import { LinePropertyRows } from "./LineStyleControls";
import {
	ShapeInnerRatioSlider,
	ShapePickerChip,
	ShapePointsControl,
	ShapeSidesControl,
} from "./ShapePicker";
import {
	FILL_MODE_LABELS,
	ShapeCornerRadiusSlider,
	ShapeSizeOptions,
	strokeStyleOptions,
} from "./ShapeStyleControls";
import { settingsFillMode, withFillMode, withShapeKind } from "./shapeSettings";
import { useSelectedShapeStyle } from "./useShapeTool";

const PHOTO_SLOT_OPTIONS = [{ title: "Off" }, { title: "On" }] as const;

export function ShapeProperties({
	layer,
	documentSize,
	onRestylePreview,
}: {
	layer: ShapeLayer;
	documentSize: Size;
	onRestylePreview?: (document: EditorDocument | null) => void;
}) {
	const controller = useSelectedShapeStyle(
		layer,
		documentSize,
		onRestylePreview,
	);
	const { settings, change, preview, endPreview } = controller;
	const { setShapePhotoSlot } = useStore((state) => state.actions);
	const isBox = !isLineShape(settings.shape);
	const hasFill = isBox && settingsFillMode(settings) !== "outline";
	const hasCorners = supportsCornerRadius(settings.shape);
	const strokeColor = useColorTarget((color) =>
		change((current) => ({ ...current, color })),
	);
	const fillColor = useColorTarget((color) =>
		change((current) => ({ ...current, fillColor: color })),
	);
	const shadowColor = useColorTarget((color) =>
		change((current) => withShadowColor(current, color)),
	);
	return (
		<PropertyRows>
			<PropertyRow label="Shape">
				<ShapePickerChip
					selected={settings.shape}
					text={SHAPE_NAMES[settings.shape]}
					onSelect={(shape) =>
						change((current) => withShapeKind(current, shape))
					}
				/>
			</PropertyRow>
			{settings.shape === "rectangle" && (
				<PropertyRow label="Photo slot">
					<OptionSegments
						label="Photo slot"
						variant="track"
						stretch
						options={PHOTO_SLOT_OPTIONS}
						selected={isPhotoSlot(layer) ? 1 : 0}
						onSelect={(index) => setShapePhotoSlot(layer.id, index === 1)}
					/>
				</PropertyRow>
			)}
			{!isBox && <LinePropertyRows controller={controller} />}
			{settings.shape === "badge" && (
				<BadgePropertyRows controller={controller} />
			)}
			{settings.shape === "polygon" && (
				<PropertyRow label="Sides" stacked>
					<ShapeSidesControl controller={controller} />
				</PropertyRow>
			)}
			{settings.shape === "star" && (
				<>
					<PropertyRow label="Points" stacked>
						<ShapePointsControl controller={controller} />
					</PropertyRow>
					<PropertyRow label="Inner radius" stacked>
						<ShapeInnerRatioSlider controller={controller} />
					</PropertyRow>
				</>
			)}
			{isBox && (
				<PropertyRow label="Look" stacked>
					<Segmented
						accessibilityLabel="Fill mode"
						options={shapeFillModes.map((mode) => ({
							title: FILL_MODE_LABELS[mode],
						}))}
						selected={shapeFillModes.indexOf(settingsFillMode(settings))}
						onSelect={(index) => {
							const next = shapeFillModes[index];
							if (next) {
								change((current) => withFillMode(current, next));
							}
						}}
					/>
				</PropertyRow>
			)}
			<PropertyRow label={hasFill ? "Stroke" : "Color"}>
				<ColorChip
					label={hasFill ? "Stroke color" : "Color"}
					value={settings.color}
					customColor={strokeColor.customColor}
					onPick={(color) =>
						color && change((current) => ({ ...current, color }))
					}
					onPickCustom={strokeColor.onPickCustom}
					onPreview={(color) => preview((current) => ({ ...current, color }))}
					onEndPreview={endPreview}
					onEyedropper={strokeColor.onEyedropper}
				/>
			</PropertyRow>
			{hasFill && (
				<PropertyRow label="Fill">
					<ColorChip
						label="Fill color"
						value={settings.fillColor}
						swatchColor={settings.fillColor ?? settings.color}
						noneLabel="Match stroke"
						customColor={fillColor.customColor}
						onPick={(color) =>
							change((current) => ({ ...current, fillColor: color }))
						}
						onPickCustom={fillColor.onPickCustom}
						onPreview={(color) =>
							preview((current) => ({ ...current, fillColor: color }))
						}
						onEndPreview={endPreview}
						onEyedropper={fillColor.onEyedropper}
					/>
				</PropertyRow>
			)}
			<PropertyRow label="Style">
				<OptionSegments
					label="Stroke style"
					iconsOnly
					variant="track"
					options={strokeStyleOptions()}
					selected={shapeStrokeStyles.indexOf(settings.strokeStyle)}
					onSelect={(index) => {
						const next = shapeStrokeStyles[index];
						if (next) change((current) => ({ ...current, strokeStyle: next }));
					}}
				/>
			</PropertyRow>
			<PropertyRow label="Stroke width" stacked>
				<ShapeSizeOptions controller={controller} showPresets={false} />
			</PropertyRow>
			{hasCorners && (
				<PropertyRow label="Corner radius" stacked>
					<ShapeCornerRadiusSlider controller={controller} />
				</PropertyRow>
			)}
			<PropertyRow label="Shadow" stacked>
				<ShadowSegments
					value={settings.shadow}
					onChange={(shadow) => change((current) => ({ ...current, shadow }))}
				/>
			</PropertyRow>
			{settings.shadow && (
				<PropertyRow label="Shadow color">
					<ColorChip
						label="Shadow color"
						value={settings.shadow.color}
						customColor={shadowColor.customColor}
						onPick={(color) =>
							color &&
							settings.shadow &&
							change((current) => withShadowColor(current, color))
						}
						onPickCustom={shadowColor.onPickCustom}
						onPreview={(color) =>
							settings.shadow &&
							preview((current) => withShadowColor(current, color))
						}
						onEndPreview={endPreview}
						onEyedropper={shadowColor.onEyedropper}
					/>
				</PropertyRow>
			)}
		</PropertyRows>
	);
}
