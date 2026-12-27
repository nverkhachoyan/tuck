import {
	type ReactNode,
	type Ref,
	useCallback,
	useEffect,
	useImperativeHandle,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	type AccessibilityRole,
	Platform,
	StyleSheet,
	View,
	type ViewInstance,
} from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import { Canvas, Group } from "react-native-skia";
import { Surface } from "@/ui/controls/Surface";
import { Text } from "@/ui/Text";
import { colors, radii, typography } from "@/ui/theme";
import { useKeepTextFocus } from "@/ui/webFocus";
import type { Point, Rect } from "../document/geometry";
import { type BoxShape, isPhotoSlot } from "../layers/shape/shape";
import type { CanvasContextMenuState } from "./CanvasContextMenu";
import { CanvasCover } from "./CanvasCover";
import { CanvasOverlays } from "./CanvasOverlays";
import {
	buildCanvasContextMenuEntries,
	type CanvasContextMenuConfig,
} from "./canvasContextMenuActions";
import { dimmedLayerIds } from "./dimmedLayers";
import { EditorScene, type SceneDraft } from "./EditorScene";
import { cursorStyle } from "./input/canvasCursor";
import { type LiveAdjustment, outlinedLayerFor } from "./input/canvasInput";
import {
	type CanvasGestureProps,
	useCanvasGestures,
} from "./input/useCanvasGestures";
import type { CanvasRegion } from "./RegionOutline";
import { SyncSelection } from "./selection/liveTransform";
import { CaughtOutlines, MarqueeBox } from "./selection/SelectionOverlay";
import { cutImageId, dimExceptId } from "./strokes/strokeBehaviors";
import { strokeRendererOf } from "./strokes/strokeRenderers";
import { HeldPreview, useCroppedLayerId } from "./useFullImageIds";
import { MatGrid } from "./viewport/MatGrid";
import { Rulers } from "./viewport/Rulers";
import { SyncViewport } from "./viewport/shownViewport";
import {
	type CanvasInsets,
	useCanvasViewport,
} from "./viewport/useCanvasViewport";
import {
	PHOTO_INSET,
	viewPointToDocument,
	type ZoomTarget,
	zoomPercentForScale,
} from "./viewport/viewport";

const NO_REGIONS: readonly CanvasRegion[] = [];

// Hands VoiceOver's touches on the canvas to its gestures. React Native passes
// this iOS trait through, but its types leave it out.
const DIRECT_TOUCH = "allowsDirectInteraction" as AccessibilityRole;

export type CanvasZoomState = {
	percent: number;
	zoomed: boolean;
};

type EditorCanvasProps = CanvasGestureProps & {
	ref?: Ref<EditorCanvasHandle>;
	insets: CanvasInsets;
	rightInset?: number;
	draft?: SceneDraft | null;
	adjusting?: LiveAdjustment | null;
	keepFocus: boolean;
	previewUri?: (uri: string) => string | null;
	previewLongSide?: number;
	showPhoneControls?: boolean;
	selectionBar?: ReactNode;
	pastePill?: ReactNode;
	onPhoneBottomHeight?: (height: number) => void;
	comparingOriginal?: boolean;
	originalCompare?: { active: boolean; onChange: (active: boolean) => void };
	onZoomChange?: (zoom: CanvasZoomState) => void;
	// VoiceOver goes by position, so a canvas left under a panel comes up between
	// the panel's rows.
	behindPanel?: boolean;
	// Something opaque hides the canvas. `onCovered` runs once its picture is gone,
	// `onUncovered` once it's drawn again. Both must be stable.
	covered?: boolean;
	onCovered?: () => void;
	onUncovered?: () => void;
	// Rulers along the top and left, and the grid on the mat.
	rulers?: boolean;
	// Desktop/web right-click context menu; omit during modal/draft sessions.
	contextMenu?: CanvasContextMenuConfig;
	// Omit while a modal/draft tool is open to hide empty slot hints.
	onFillSlot?: (slotId: string) => void;
};

export type EditorCanvasHandle = {
	// Distance is in screen pixels.
	nudgeSelection: (dx: number, dy: number) => void;
	zoom: (to: ZoomTarget) => void;
	zoomToArea: (rect: Rect) => void;
	// Visible portion of the document in document space, or undefined before layout.
	visibleArea: () => Rect | undefined;
	// Converts a web viewport client point into document space, or null before layout.
	clientPointToDocument: (clientX: number, clientY: number) => Point | null;
};

export function EditorCanvas({
	ref,
	insets,
	rightInset = 0,
	draft = null,
	adjusting = null,
	keepFocus,
	previewUri,
	previewLongSide,
	showPhoneControls = false,
	selectionBar,
	pastePill,
	onPhoneBottomHeight,
	comparingOriginal = false,
	originalCompare,
	onZoomChange,
	behindPanel = false,
	covered = false,
	onCovered,
	onUncovered,
	rulers = false,
	contextMenu,
	onFillSlot,
	...gestureProps
}: EditorCanvasProps) {
	const { document, live, input, selectedLayers, brushSizing } = gestureProps;
	const containerRef = useRef<ViewInstance>(null);
	useKeepTextFocus(containerRef, keepFocus);
	// Web's previews are large enough to crop with.
	const cropped =
		Platform.OS !== "web" &&
		input.type === "imageCrop" &&
		draft?.layer.type === "image"
			? draft.layer
			: null;
	const croppedLayerId = useCroppedLayerId(cropped);
	const croppedPreview = cropped && previewUri?.(cropped.uri);
	const view = useCanvasViewport({
		document,
		insets,
		rulers,
		containerRef,
		previewUri,
		previewLongSide,
		croppedLayerId,
		onWheelZoom:
			input.type === "imageCrop" ? input.crop.onWheelZoom : undefined,
	});
	const { size, documentSize, shownViewport, zoom } = view;
	const { zoomView, zoomToArea, visibleArea } = view;
	const { scale } = view.viewport;
	const zoomPercent = zoomPercentForScale(scale);
	const zoomed = zoom !== null;
	useEffect(() => {
		onZoomChange?.({ percent: zoomPercent, zoomed });
	}, [onZoomChange, zoomPercent, zoomed]);
	const interaction = useCanvasGestures(gestureProps, view);
	const { nudgeSelection, tool, selection, liveStroke } = interaction;
	const { showsBox, marqueeBox, sharedTargets } = interaction;
	const erasingId = dimExceptId(tool);
	const croppingId =
		input.type === "imageCrop" ? (draft?.layer.id ?? null) : null;
	const dimmedIds = useMemo(
		() =>
			dimmedLayerIds(
				document.layers,
				comparingOriginal
					? null
					: croppingId !== null
						? { type: "imageCrop", layerId: croppingId }
						: erasingId !== null
							? { type: "eraser", layerId: erasingId }
							: null,
			),
		[document.layers, comparingOriginal, croppingId, erasingId],
	);
	const outlinedLayer = comparingOriginal
		? null
		: outlinedLayerFor(input, {
				layers: document.layers,
				selectedLayer:
					selectedLayers.length === 1 ? selectedLayers[0] : undefined,
			});

	const [imageFailed, setImageFailed] = useState(false);
	const handleImageError = useCallback((error: unknown) => {
		console.warn("Couldn't load an image layer", error);
		setImageFailed(true);
	}, []);

	const [contextMenuState, setContextMenuState] =
		useState<CanvasContextMenuState | null>(null);
	const closeContextMenu = useCallback(() => setContextMenuState(null), []);
	const contextMenuEnabled =
		Platform.OS === "web" &&
		contextMenu !== undefined &&
		interaction.editText === null &&
		!comparingOriginal;

	// Kept apart from the listener's effect, which runs on every preview: an
	// update from each step of a drag adds up to React's limit on nested ones.
	useEffect(() => {
		if (!contextMenuEnabled) setContextMenuState(null);
	}, [contextMenuEnabled]);

	useEffect(() => {
		if (!contextMenuEnabled) return;
		const node = containerRef.current as unknown as HTMLElement | null;
		if (!node) return;
		const onContextMenu = (event: MouseEvent) => {
			event.preventDefault();
			event.stopPropagation();
			const rect = node.getBoundingClientRect();
			const target = interaction.selectForContextMenu(
				event.clientX - rect.left,
				event.clientY - rect.top,
			);
			setContextMenuState({
				x: event.clientX,
				y: event.clientY,
				target,
			});
		};
		node.addEventListener("contextmenu", onContextMenu);
		return () => node.removeEventListener("contextmenu", onContextMenu);
	}, [contextMenuEnabled, interaction.selectForContextMenu]);

	const contextMenuItems = useMemo(() => {
		if (!contextMenuState || !contextMenu) return [];
		return buildCanvasContextMenuEntries({
			target: contextMenuState.target,
			document,
			selectedLayers,
			wide: contextMenu.wide,
			rulersShown: contextMenu.rulersShown,
			zen: contextMenu.zen,
			actions: contextMenu.actions,
		});
	}, [contextMenuState, contextMenu, document, selectedLayers]);

	const emptyPhotoSlots = useMemo((): BoxShape[] => {
		if (!onFillSlot || comparingOriginal || behindPanel) return [];
		return document.layers.filter(
			(layer): layer is BoxShape =>
				isPhotoSlot(layer) && !layer.hidden && !layer.locked,
		);
	}, [onFillSlot, comparingOriginal, behindPanel, document.layers]);

	const clientPointToDocument = useCallback(
		(clientX: number, clientY: number): Point | null => {
			if (Platform.OS !== "web" || view.viewport.scale <= 0) return null;
			const node = containerRef.current as unknown as HTMLElement | null;
			if (!node) return null;
			const bounds = node.getBoundingClientRect();
			return viewPointToDocument(view.viewport, {
				x: clientX - bounds.left,
				y: clientY - bounds.top,
			});
		},
		[view.viewport],
	);

	useImperativeHandle(
		ref,
		() => ({
			nudgeSelection,
			zoom: zoomView,
			zoomToArea,
			visibleArea,
			clientPointToDocument,
		}),
		[nudgeSelection, zoomView, zoomToArea, visibleArea, clientPointToDocument],
	);

	return (
		<View style={styles.container}>
			<GestureDetector gesture={interaction.canvasGesture}>
				<View
					ref={containerRef}
					style={[styles.container, cursorStyle(interaction.cursor)]}
					onLayout={view.handleLayout}
				>
					{/* sRGB, like export's offscreen surface: filters and adjustments
				    work in the canvas's color space, so a P3 one would look stronger. */}
					<Canvas style={styles.container} colorSpace="srgb">
						{rulers && scale > 0 && (
							<MatGrid
								shown={shownViewport}
								view={size}
								documentSize={documentSize}
							/>
						)}
						{scale > 0 && (
							<Group transform={view.shownTransform}>
								<EditorScene
									document={document}
									selectedLayerId={selection.id}
									selectedLayers={selectedLayers}
									draft={draft}
									viewScale={shownViewport.scale}
									shownViewport={shownViewport}
									settledScale={scale}
									live={live}
									measureGuides={
										comparingOriginal ? undefined : interaction.measureGuides
									}
									stroke={liveStroke}
									outlinedLayer={outlinedLayer}
									groupMembers={selection.members}
									marquee={marqueeBox}
									adjusting={adjusting}
									cuttingOutId={comparingOriginal ? null : cutImageId(tool)}
									dimmedIds={dimmedIds}
									regions={
										!comparingOriginal && input.type === "regions"
											? input.regions
											: NO_REGIONS
									}
									onImageError={handleImageError}
									previewUri={previewUri}
									fullImageIds={view.fullImageIds}
								/>
								{showsBox && (
									<CaughtOutlines
										box={marqueeBox}
										layers={sharedTargets}
										viewScale={shownViewport.scale}
									/>
								)}
							</Group>
						)}
						<SyncViewport shown={shownViewport} target={view.viewport} />
						<SyncSelection
							live={live}
							frame={selection.frame}
							{...selection.sync}
						/>
						{tool &&
							!comparingOriginal &&
							strokeRendererOf(tool).renderOverlay?.({
								tool,
								ring: interaction.ring,
								scale: shownViewport.scale,
								stroke: liveStroke,
								selectionColor: colors.selection,
								sizing: brushSizing
									? {
											live: interaction.liveBrushSize,
											shortSide: brushSizing.shortSide,
										}
									: undefined,
							})}
						{showsBox && <MarqueeBox box={marqueeBox} />}
						{rulers && scale > 0 && (
							<Rulers
								shown={shownViewport}
								view={size}
								documentSize={documentSize}
								live={live}
								selected={
									selection.layerIds.length > 0 &&
									(input.type === "select" || outlinedLayer !== null)
								}
								zoomed={zoom !== null}
							/>
						)}
						{croppedPreview && <HeldPreview uri={croppedPreview} />}
						<CanvasCover
							covered={covered}
							onCovered={onCovered}
							onUncovered={onUncovered}
						/>
					</Canvas>
					{/* At the bottom, clear of new text at the center and the editor's
					    save banner at the top. Touches pass through to the canvas. */}
					{imageFailed && (
						<View
							style={[styles.failure, { bottom: insets.bottom + PHOTO_INSET }]}
						>
							<Surface
								elevation="subtle"
								style={styles.failurePill}
								contentStyle={styles.failurePillContent}
							>
								<Text style={styles.failureText}>
									A photo couldn't be loaded.
								</Text>
							</Surface>
						</View>
					)}
					{/* What VoiceOver lands on: the canvas's own view runs on under the
					    dock. A child of it, so touches here still reach its gestures. */}
					{Platform.OS === "ios" && !behindPanel && (
						<View
							accessible
							accessibilityLabel={`Canvas, ${document.width} by ${document.height}`}
							// "none", since React Native keeps the last role when it's unset.
							accessibilityRole={
								interaction.directTouch ? DIRECT_TOUCH : "none"
							}
							style={[styles.voiceOver, { bottom: insets.bottom }]}
						/>
					)}
				</View>
			</GestureDetector>
			<CanvasOverlays
				view={view}
				interaction={interaction}
				insets={insets}
				rightInset={rightInset}
				brushSizing={brushSizing}
				showPhoneControls={showPhoneControls}
				selectionBar={selectionBar}
				pastePill={pastePill}
				onPhoneBottomHeight={onPhoneBottomHeight}
				originalCompare={originalCompare}
				photoSlots={emptyPhotoSlots}
				onFillSlot={onFillSlot}
				contextMenu={
					contextMenuEnabled
						? {
								menu: contextMenuState,
								items: contextMenuItems,
								onClose: closeContextMenu,
							}
						: undefined
				}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	container: {
		flex: 1,
	},
	voiceOver: {
		position: "absolute",
		top: 0,
		left: 0,
		right: 0,
	},
	failure: {
		position: "absolute",
		left: PHOTO_INSET,
		right: PHOTO_INSET,
		alignItems: "center",
		pointerEvents: "none",
	},
	failurePill: {
		borderRadius: radii.medium,
	},
	failurePillContent: {
		paddingHorizontal: 14,
		paddingVertical: 8,
	},
	failureText: {
		...typography.label,
		color: colors.textPrimary,
	},
});
