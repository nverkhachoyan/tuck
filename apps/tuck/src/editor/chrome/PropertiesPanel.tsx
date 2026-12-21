import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useAnimatedReaction } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { BackgroundPicker } from "@/ui/color/BackgroundPicker";
import { IconButton } from "@/ui/controls/IconButton";
import { NumberField } from "@/ui/controls/NumberField";
import { colors, space } from "@/ui/theme";
import type { LiveAdjustment } from "../canvas/input/canvasInput";
import { layerBounds } from "../canvas/selection/layerBounds";
import { resizeMode } from "../canvas/selection/layerTargets";
import {
	type LiveTransform,
	liveGroupChange,
	readLiveBox,
	readLiveTransform,
	SELECTION_GROUP_ID,
} from "../canvas/selection/liveTransform";
import { groupMemberPose } from "../canvas/selection/transformGestureMath";
import { BlendChip } from "../controls/BlendControls";
import { ColorChip } from "../controls/ColorControls";
import { OptionSegments } from "../controls/OptionSegments";
import { PanelButton, PanelButtons } from "../controls/PanelButton";
import {
	PanelSection,
	PropertyRow,
	PropertyRows,
} from "../controls/PropertyRow";
import { EffectChoices } from "../controls/redactStyle";
import { SizeChoices } from "../controls/SizeControls";
import {
	ALIGN_ICONS,
	ALIGN_NAMES,
	ALIGNS,
	FontChip,
} from "../controls/TextControls";
import {
	type DocumentBackground,
	GRADIENT_PRESETS,
} from "../document/background";
import type { EditorDocument } from "../document/document";
import {
	CANVAS_PADDING_PRESETS,
	canvasPaddingForPreset,
	matchingCanvasPaddingPreset,
	setBackground as withBackground,
} from "../document/documentEdits";
import { framingAnchor } from "../document/framing";
import type { Size } from "../document/geometry";
import { assertNever } from "../document/values";
import {
	type LayerBlendMode,
	layerBlendMode,
	supportsBlendMode,
} from "../layers/base";
import { canCropImage, type ImageLayer } from "../layers/image/image";
import {
	canStretch,
	isFlippableLayer,
	type Layer,
	layerKindName,
} from "../layers/layer";
import { defaultTidyGap } from "../layers/layerLayout";
import { type ShapeLayer, shapeHasLabel } from "../layers/shape/shape";
import { minTextWidth, textSelectionPadding } from "../layers/text/text";
import { textLayerBounds } from "../layers/text/textLayerLayout";
import { useStore } from "../store";
import { AdjustPropertySection } from "../tools/adjust/AdjustPanel";
import { PADDING_OPTIONS } from "../tools/crop/CropDock";
import { CutProperties } from "../tools/cut/CutProperties";
import { useEditorContext } from "../tools/editorContext";
import { SpotlightProperties } from "../tools/focus/FocusPanel";
import { LoupeProperties } from "../tools/focus/LoupeControls";
import { PenProperties } from "../tools/pen/PenProperties";
import { RedactProperties } from "../tools/redact/RedactPanel";
import { ShapeLabelProperties } from "../tools/shape/ShapeLabelControls";
import { ShapeProperties } from "../tools/shape/ShapeProperties";
import { TextProperties } from "../tools/text/TextProperties";
import { BUILT_IN_SPECS } from "../tools/toolSpecs";
import { ImageFramePropertySection } from "./ImageFrameControls";
import { InertArea } from "./InertArea";
import { useAlignSelected } from "./LayerSelectionBar";
import {
	groupPropertiesOf,
	isHeightReadOnly,
	movedTo,
	type Properties,
	propertiesOf,
	resizedCenter,
	sizeFor,
	textMaxWidthForTypedWidth,
	turnedTo,
} from "./properties";
import { AlignRow } from "./SelectionBar";
import { useSharedStyle } from "./useSharedStyle";

// Smaller than this, a box has nothing left to grab.
const MIN_SIZE = 1;

type LiveFields = Properties & { id: string };

function sameFields(left: LiveFields | null, right: LiveFields | null) {
	"worklet";
	if (left === null || right === null) return left === right;
	const near = (a: number, b: number) => Math.abs(a - b) < 0.05;
	return (
		left.id === right.id &&
		near(left.x, right.x) &&
		near(left.y, right.y) &&
		near(left.width, right.width) &&
		near(left.height, right.height) &&
		near(left.rotation, right.rotation)
	);
}

// What a drag of the selection shows as it moves: the active layer's box, or
// the upright box around a group's members.
function useLiveFields(live: LiveTransform, layers: readonly Layer[]) {
	const [fields, setFields] = useState<LiveFields | null>(null);
	// A commit reaches React before the live values sync to it; until they
	// move again, the document has the newer numbers.
	// biome-ignore lint/correctness/useExhaustiveDependencies: reset on each new selection or commit.
	useLayoutEffect(() => setFields(null), [layers]);
	useAnimatedReaction(
		(): LiveFields | null => {
			const id = live.activeId.value;
			if (id === null) return null;
			if (id !== SELECTION_GROUP_ID) {
				const box = readLiveBox(live);
				return { id, ...propertiesOf(readLiveTransform(live), box) };
			}
			const change = liveGroupChange(live);
			const group = groupPropertiesOf(
				live.groupMembers.value.map((member) =>
					groupMemberPose(member, change),
				),
			);
			return group && { id, ...group };
		},
		(next, previous) => {
			if (!sameFields(next, previous ?? null)) scheduleOnRN(setFields, next);
		},
	);
	return fields;
}

export type PropertiesPanelCallbacks = {
	documentSize: Size;
	adjustReveal: number;
	takeAdjustReveal: () => boolean;
	onAdjusting: (adjusting: LiveAdjustment | null) => void;
	onRestylePreview: (document: EditorDocument | null) => void;
	onEditCut: (image: ImageLayer) => void;
	onRemoveBg: (image: ImageLayer) => void;
	onCropImage?: (image: ImageLayer) => void;
	onEditShapeLabel: (shape: ShapeLayer) => void;
};

/**
 * What the selection is, in the wide editor's right panel: its box in document
 * pixels, where typing moves, resizes, or turns it in one undo step as a drag
 * would, then the sections for its layer type. With nothing selected, the canvas.
 */
export function PropertiesPanel({
	layers,
	live,
	callbacks,
}: {
	layers: readonly Layer[];
	live: LiveTransform;
	callbacks: PropertiesPanelCallbacks;
}) {
	const liveFields = useLiveFields(live, layers);
	if (layers.length === 0) {
		return <CanvasSection onRestylePreview={callbacks.onRestylePreview} />;
	}
	const single = layers.length === 1 ? layers[0] : null;
	const liveId = single ? single.id : SELECTION_GROUP_ID;
	return (
		<>
			<PanelSection
				title={single ? layerKindName(single) : `${layers.length} layers`}
			>
				<PropertyFields
					// A fresh lock for each selection (re-keyed by type for in-place slot fills).
					key={single ? `${single.type}:${single.id}` : "group"}
					layers={layers}
					single={single}
					liveFields={liveFields?.id === liveId ? liveFields : null}
				/>
				{single?.type === "image" &&
					canCropImage(single) &&
					callbacks.onCropImage && (
						<PanelButtons>
							<PanelButton
								icon={BUILT_IN_SPECS.crop.icon}
								label="Crop image"
								text="Crop"
								shortcut={BUILT_IN_SPECS.crop.key}
								disabled={single.hidden}
								onPress={() => {
									if (!single.hidden) callbacks.onCropImage?.(single);
								}}
							/>
						</PanelButtons>
					)}
			</PanelSection>
			{single ? (
				<LayerPropertySections layer={single} callbacks={callbacks} />
			) : (
				<SharedStyleSection layers={layers} />
			)}
		</>
	);
}

function LayerPropertySections({
	layer,
	callbacks,
}: {
	layer: Layer;
	callbacks: PropertiesPanelCallbacks;
}) {
	switch (layer.type) {
		case "drawing":
			return (
				<PanelSection key={`pen ${layer.id}`} title="Style">
					<InertArea inert={layer.locked}>
						<PenProperties
							layer={layer}
							documentSize={callbacks.documentSize}
							onRestylePreview={callbacks.onRestylePreview}
						/>
					</InertArea>
				</PanelSection>
			);
		case "shape":
			return (
				<>
					<PanelSection key={`shape ${layer.id}`} title="Style">
						<InertArea inert={layer.locked}>
							<ShapeProperties
								layer={layer}
								documentSize={callbacks.documentSize}
								onRestylePreview={callbacks.onRestylePreview}
							/>
						</InertArea>
					</PanelSection>
					{shapeHasLabel(layer) && (
						<PanelSection key={`shape-label ${layer.id}`} title="Text">
							<InertArea inert={layer.locked}>
								<ShapeLabelProperties
									layer={layer}
									onEditText={() => callbacks.onEditShapeLabel(layer)}
								/>
							</InertArea>
						</PanelSection>
					)}
				</>
			);
		case "redaction":
			return (
				<PanelSection key={`redact ${layer.id}`} title="Style">
					<InertArea inert={layer.locked}>
						<RedactProperties
							layer={layer}
							documentSize={callbacks.documentSize}
						/>
					</InertArea>
				</PanelSection>
			);
		case "spotlight":
			return (
				<PanelSection key={`spotlight ${layer.id}`} title="Style">
					<InertArea inert={layer.locked}>
						<SpotlightProperties
							layer={layer}
							documentSize={callbacks.documentSize}
							onRestylePreview={callbacks.onRestylePreview}
						/>
					</InertArea>
				</PanelSection>
			);
		case "loupe":
			return (
				<PanelSection key={`loupe ${layer.id}`} title="Style">
					<InertArea inert={layer.locked}>
						<LoupeProperties
							layer={layer}
							documentSize={callbacks.documentSize}
							onRestylePreview={callbacks.onRestylePreview}
						/>
					</InertArea>
				</PanelSection>
			);
		case "text":
			return (
				<PanelSection key={`text ${layer.id}`} title="Style">
					<InertArea inert={layer.locked}>
						<TextProperties
							layer={layer}
							onRestylePreview={callbacks.onRestylePreview}
						/>
					</InertArea>
				</PanelSection>
			);
		case "image":
			// Photos are framed, cut, and adjusted even while locked, as the base photo starts.
			return (
				<>
					<ImageFramePropertySection
						key={`frame ${layer.id}`}
						layer={layer}
						onRestylePreview={callbacks.onRestylePreview}
					/>
					{!layer.sticker && (
						<PanelSection key={`cut ${layer.id}`} title="Cutout">
							<CutProperties
								layer={layer}
								onEdit={callbacks.onEditCut}
								onRemoveBg={callbacks.onRemoveBg}
							/>
						</PanelSection>
					)}
					<AdjustPropertySection
						key={`adjust ${layer.id}`}
						layer={layer}
						revealCount={callbacks.adjustReveal}
						takeReveal={callbacks.takeAdjustReveal}
						onAdjusting={callbacks.onAdjusting}
					/>
				</>
			);
		default:
			return assertNever(layer);
	}
}

function CanvasSection({
	onRestylePreview,
}: {
	onRestylePreview: (document: EditorDocument | null) => void;
}) {
	const document = useStore((state) => state.document);
	const {
		resizeCanvas,
		setBackground,
		padCanvas,
		applyCanvasFrame,
		fitCanvasToContent,
	} = useStore((state) => state.actions);
	const { documentColors, recentColors, setCustomColor, startEyedropper } =
		useEditorContext();
	const width = document?.width ?? 0;
	const height = document?.height ?? 0;
	const background = document?.background ?? null;
	const hasAnchor = document ? framingAnchor(document).layer !== null : false;
	const hasVisibleLayers = document
		? document.layers.some((layer) => !layer.hidden)
		: false;
	const paddingPreset = document ? matchingCanvasPaddingPreset(document) : null;

	const previewBackground = useCallback(
		(next: DocumentBackground) => {
			const current = useStore.getState().document;
			if (!current) return;
			onRestylePreview(withBackground(current, next));
		},
		[onRestylePreview],
	);
	const endPreview = useCallback(
		() => onRestylePreview(null),
		[onRestylePreview],
	);
	useEffect(() => () => onRestylePreview(null), [onRestylePreview]);

	const commitBackground = useCallback(
		(next: DocumentBackground) => {
			onRestylePreview(null);
			setBackground(next);
		},
		[onRestylePreview, setBackground],
	);

	return (
		<PanelSection title="Canvas">
			<View style={[styles.fields, styles.row]}>
				<NumberField
					label="W"
					accessibilityLabel="Canvas width"
					value={width}
					onCommit={(typed) => resizeCanvas({ width: typed })}
				/>
				<View style={styles.between} />
				<NumberField
					label="H"
					accessibilityLabel="Canvas height"
					value={height}
					onCommit={(typed) => resizeCanvas({ height: typed })}
				/>
			</View>
			<PropertyRows>
				{hasAnchor && document && (
					<>
						<PropertyRow label="Padding" stacked>
							<OptionSegments
								label="Canvas padding"
								variant="track"
								stretch
								options={PADDING_OPTIONS}
								selected={
									paddingPreset
										? CANVAS_PADDING_PRESETS.indexOf(paddingPreset)
										: -1
								}
								onSelect={(index) => {
									const preset = CANVAS_PADDING_PRESETS[index];
									if (preset) {
										padCanvas(canvasPaddingForPreset(document, preset));
									}
								}}
							/>
						</PropertyRow>
						<View style={styles.frameRow}>
							<PanelButton
								icon="image-frame"
								label="Frame photo"
								text="Frame photo"
								onPress={() => applyCanvasFrame()}
							/>
						</View>
					</>
				)}
				{!hasAnchor && document && (
					<View style={styles.frameRow}>
						<PanelButton
							icon="fit-to-screen-outline"
							label="Fit canvas to content"
							text="Fit to content"
							disabled={!hasVisibleLayers}
							onPress={() =>
								fitCanvasToContent(defaultTidyGap(document), layerBounds)
							}
						/>
					</View>
				)}
				<PropertyRow label="Background" stacked>
					<BackgroundPicker
						value={background}
						presets={GRADIENT_PRESETS}
						layout="popover"
						wrap
						documentColors={documentColors}
						recentColors={recentColors}
						onPick={commitBackground}
						onPickCustomColor={setCustomColor}
						onPreview={previewBackground}
						onEndPreview={endPreview}
						onStartEyedropper={startEyedropper}
					/>
				</PropertyRow>
			</PropertyRows>
		</PanelSection>
	);
}

function SharedStyleSection({ layers }: { layers: readonly Layer[] }) {
	const { color, effect, width, font, align } = useSharedStyle(layers);
	if (!color && !effect && !width && !font && !align) return null;
	return (
		<PanelSection title="Style">
			<PropertyRows>
				{font && (
					<PropertyRow label="Font">
						<FontChip
							font={font.value}
							showIcon={false}
							flexible
							onPick={font.onPick}
						/>
					</PropertyRow>
				)}
				{align && (
					<PropertyRow label="Alignment">
						<OptionSegments
							label="Alignment"
							iconsOnly
							variant="track"
							options={ALIGNS.map((option) => ({
								title: ALIGN_NAMES[option],
								icon: ALIGN_ICONS[option],
							}))}
							selected={align.value ? ALIGNS.indexOf(align.value) : -1}
							onSelect={(index) => {
								const next = ALIGNS[index];
								if (next) align.onPick(next);
							}}
						/>
					</PropertyRow>
				)}
				{color && (
					<PropertyRow label="Color">
						<ColorChip
							label="Color"
							value={color.value}
							mixed
							customColor={color.customColor}
							onPick={(picked) => picked && color.onPick(picked)}
							onPickCustom={color.onPickCustom}
							onEyedropper={color.onEyedropper}
						/>
					</PropertyRow>
				)}
				{effect && (
					<PropertyRow label="Redaction effect" stacked>
						<EffectChoices look={effect.value} onChange={effect.onPick} />
					</PropertyRow>
				)}
				{width && (
					<PropertyRow label="Stroke width" stacked>
						<SizeChoices
							index={width.value ?? -1}
							color={color?.value ?? colors.textPrimary}
							onPick={width.onPick}
						/>
					</PropertyRow>
				)}
			</PropertyRows>
		</PanelSection>
	);
}

function PropertyFields({
	layers,
	single,
	liveFields,
}: {
	layers: readonly Layer[];
	single: Layer | null;
	liveFields: Properties | null;
}) {
	const {
		transformLayer,
		resizeBox,
		transformSelectedLayers,
		setLayersOpacity,
		setLayersBlend,
		setLayerResizable,
		flipLayer,
	} = useStore((state) => state.actions);
	const anchorId = useStore(
		({ document }) => document && framingAnchor(document).layer?.id,
	);
	const { onAlign, onDistribute } = useAlignSelected(layers);
	const [boxFree, setBoxFree] = useState(false);
	const items = layers.map((layer) => ({
		transform: layer.transform,
		box: layerBounds(layer),
	}));
	const fields =
		liveFields ??
		(single
			? propertiesOf(single.transform, items[0].box)
			: groupPropertiesOf(items));
	if (!fields) return null;

	const mode = single ? resizeMode(single) : "none";
	const stretches = single !== null && canStretch(single);
	const canFreeRatio = mode === "box" || stretches;
	const ratioFree = stretches ? single.resizable === true : boxFree;
	const toggleRatio = () => {
		if (stretches) setLayerResizable(single.id, !ratioFree);
		else setBoxFree(!ratioFree);
	};
	const readOnly = layers.every((layer) => layer.locked);
	const fading = layers.filter((layer) => layer.type !== "redaction");
	const opacities = new Set(fading.map((layer) => layer.opacity ?? 1));
	const opacity = opacities.size === 1 ? [...opacities][0] : null;
	const blendable = layers.filter((layer) => supportsBlendMode(layer.type));
	const unlockedBlendable = blendable.filter((layer) => !layer.locked);
	const blends = new Set(blendable.map((layer) => layerBlendMode(layer)));
	const blendValue: LayerBlendMode | null =
		blends.size === 1 ? ([...blends][0] ?? null) : null;

	const move = (to: { x?: number; y?: number }) => {
		if (single) {
			transformLayer(
				single.id,
				movedTo(single.transform, items[0].box, to),
				layerBounds,
			);
			return;
		}
		transformSelectedLayers(
			{
				pivot: { x: 0, y: 0 },
				dx: to.x === undefined ? 0 : to.x - fields.x,
				dy: to.y === undefined ? 0 : to.y - fields.y,
				scale: 1,
				rotation: 0,
			},
			layerBounds,
		);
	};

	const resize = (typed: Partial<Size>) => {
		const current = { width: fields.width, height: fields.height };
		if (!single) {
			// A group only scales evenly, about its top-left corner.
			const scale =
				typed.width !== undefined
					? typed.width / current.width
					: (typed.height ?? current.height) / current.height;
			if (!(scale > 0) || current.width * scale < MIN_SIZE) return;
			transformSelectedLayers(
				{
					pivot: { x: fields.x, y: fields.y },
					dx: 0,
					dy: 0,
					scale,
					rotation: 0,
				},
				layerBounds,
			);
			return;
		}
		if (mode === "textWidth" && single.type === "text") {
			if (typed.width === undefined || !(typed.width > 0)) return;
			const { transform } = single;
			const box = items[0].box;
			const pad = textSelectionPadding(
				single.fontSize,
				single.backgroundColor !== null,
			);
			const nextMaxWidth = textMaxWidthForTypedWidth(
				typed.width,
				transform.scaleX,
				pad.x,
				minTextWidth(single.fontSize),
			);
			const nextBox = textLayerBounds({
				...single,
				maxWidth: nextMaxWidth,
				widthMode: "fixed",
			});
			const nextSize = {
				width: nextBox.halfWidth * 2 * Math.abs(transform.scaleX),
				height: nextBox.halfHeight * 2 * Math.abs(transform.scaleY),
			};
			const moved = {
				...transform,
				...resizedCenter(transform, box, nextSize),
			};
			resizeBox(
				single.id,
				moved,
				nextMaxWidth,
				nextBox.halfHeight * 2,
				layerBounds,
			);
			return;
		}
		const keepRatio = mode !== "endpoints" && !ratioFree;
		const size = sizeFor(current, typed, keepRatio);
		if (size.width < MIN_SIZE || size.height < MIN_SIZE) return;
		const { transform } = single;
		const box = items[0].box;
		const moved = { ...transform, ...resizedCenter(transform, box, size) };
		if (mode === "box" || mode === "endpoints") {
			// Into the box, as its handles would resize it, so a stroke keeps its
			// width. A line's height is its stroke's reach, which stays.
			resizeBox(
				single.id,
				moved,
				size.width / Math.abs(transform.scaleX),
				mode === "endpoints"
					? box.halfHeight * 2
					: size.height / Math.abs(transform.scaleY),
				layerBounds,
			);
			return;
		}
		transformLayer(
			single.id,
			{
				...moved,
				scaleX: transform.scaleX * (size.width / current.width),
				scaleY: transform.scaleY * (size.height / current.height),
			},
			layerBounds,
		);
	};

	return (
		<View style={styles.fields}>
			{onAlign && <AlignRow onAlign={onAlign} onDistribute={onDistribute} />}
			<View style={styles.row}>
				<NumberField
					label="X"
					accessibilityLabel="X"
					value={fields.x}
					readOnly={readOnly}
					onCommit={(x) => move({ x })}
				/>
				<View style={styles.between} />
				<NumberField
					label="Y"
					accessibilityLabel="Y"
					value={fields.y}
					readOnly={readOnly}
					onCommit={(y) => move({ y })}
				/>
			</View>
			<View style={styles.row}>
				<NumberField
					label="W"
					accessibilityLabel="Width"
					value={fields.width}
					readOnly={readOnly}
					onCommit={(width) => resize({ width })}
				/>
				<View style={styles.between}>
					<IconButton
						icon={ratioFree ? "lock-open-outline" : "lock-closed-outline"}
						label={ratioFree ? "Keep proportions" : "Free proportions"}
						disabled={!canFreeRatio || readOnly}
						onPress={toggleRatio}
					/>
				</View>
				<NumberField
					label="H"
					accessibilityLabel="Height"
					value={fields.height}
					readOnly={readOnly || isHeightReadOnly(mode)}
					onCommit={(height) => resize({ height })}
				/>
			</View>
			<View style={styles.row}>
				<NumberField
					label={
						<MaterialCommunityIcons
							name="rotate-right"
							size={13}
							color={colors.textSecondary}
						/>
					}
					accessibilityLabel="Rotation"
					value={single ? fields.rotation : null}
					unit="°"
					readOnly={readOnly || !single}
					onCommit={(degrees) => {
						if (single) {
							transformLayer(
								single.id,
								turnedTo(single.transform, degrees),
								layerBounds,
							);
						}
					}}
				/>
				<View style={styles.between} />
				{fading.length > 0 ? (
					<NumberField
						label={
							<MaterialCommunityIcons
								name="circle-half-full"
								size={13}
								color={colors.textSecondary}
							/>
						}
						accessibilityLabel="Layer opacity"
						value={opacity === null ? null : opacity * 100}
						unit="%"
						readOnly={readOnly}
						onCommit={(percent) =>
							setLayersOpacity(
								fading.map((layer) => layer.id),
								Math.min(100, Math.max(0, percent)) / 100,
							)
						}
					/>
				) : (
					<View style={styles.spacer} />
				)}
			</View>
			{blendable.length > 0 && (
				<PropertyRow label="Blend">
					<BlendChip
						value={blendValue}
						flexible
						disabled={unlockedBlendable.length === 0}
						onPick={(next) =>
							setLayersBlend(
								unlockedBlendable.map((layer) => layer.id),
								next,
							)
						}
					/>
				</PropertyRow>
			)}
			{single && isFlippableLayer(single) && (
				<View style={styles.flipRow}>
					<PanelButton
						label="Flip horizontal"
						text="Flip H"
						icon="flip-horizontal"
						shortcut="shift+H"
						disabled={readOnly && single.id !== anchorId}
						onPress={() => flipLayer(single.id, "horizontal", layerBounds)}
					/>
					<PanelButton
						label="Flip vertical"
						text="Flip V"
						icon="flip-vertical"
						shortcut="shift+V"
						disabled={readOnly && single.id !== anchorId}
						onPress={() => flipLayer(single.id, "vertical", layerBounds)}
					/>
				</View>
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	fields: {
		paddingHorizontal: space.md,
		gap: space.xs,
	},
	flipRow: {
		flexDirection: "row",
		gap: space.xs,
	},
	frameRow: {
		flexDirection: "row",
	},
	row: {
		flexDirection: "row",
		alignItems: "center",
	},
	between: {
		width: 28,
		alignItems: "center",
	},
	spacer: {
		flex: 1,
	},
});
