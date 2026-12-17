import {
	type ReactNode,
	type Ref,
	useCallback,
	useEffect,
	useImperativeHandle,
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
import type { Rect } from "../document/geometry";
import { CanvasOverlays } from "./CanvasOverlays";
import { EditorScene, type SceneDraft } from "./EditorScene";
import { cursorStyle } from "./input/canvasCursor";
import { type LiveAdjustment, outlinedLayerFor } from "./input/canvasInput";
import {
	type CanvasGestureProps,
	useCanvasGestures,
} from "./input/useCanvasGestures";
import { useKeepTextFocus } from "./input/useEditTextGesture";
import type { CanvasRegion } from "./RegionOutline";
import { CaughtOutlines, MarqueeBox } from "./selection/SelectionOverlay";
import { cutImageId, dimExceptId } from "./strokes/strokeBehaviors";
import { strokeRendererOf } from "./strokes/strokeRenderers";
import { MatGrid } from "./viewport/MatGrid";
import { Rulers } from "./viewport/Rulers";
import {
	type CanvasInsets,
	useCanvasViewport,
} from "./viewport/useCanvasViewport";
import { PHOTO_INSET, type ZoomTarget } from "./viewport/viewport";

const NO_REGIONS: readonly CanvasRegion[] = [];

// Hands VoiceOver's touches on the canvas to its gestures. React Native passes
// this iOS trait through, but its types leave it out.
const DIRECT_TOUCH = "allowsDirectInteraction" as AccessibilityRole;

type EditorCanvasProps = CanvasGestureProps & {
	ref?: Ref<EditorCanvasHandle>;
	insets: CanvasInsets;
	rightInset?: number;
	draft?: SceneDraft | null;
	adjusting?: LiveAdjustment | null;
	keepFocus: boolean;
	previewUri?: (uri: string) => string | null;
	previewLongSide?: number;
	selectionBar?: ReactNode;
	comparingOriginal?: boolean;
	originalCompare?: { active: boolean; onChange: (active: boolean) => void };
	onZoomChange?: (zoomPercent: number | null) => void;
	// VoiceOver goes by position, so a canvas left under a panel comes up between
	// the panel's rows.
	behindPanel?: boolean;
	// Rulers along the top and left, and the grid on the mat.
	rulers?: boolean;
	// Set on a wide window, whose pill has the zoom and the rulers' toggle in place
	// of the phone's Fit.
	onToggleRulers?: () => void;
};

export type EditorCanvasHandle = {
	// Distance is in screen pixels.
	nudgeSelection: (dx: number, dy: number) => void;
	zoom: (to: ZoomTarget) => void;
	zoomToArea: (rect: Rect) => void;
	// Visible portion of the document in document space, or undefined before layout.
	visibleArea: () => Rect | undefined;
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
	selectionBar,
	comparingOriginal = false,
	originalCompare,
	onZoomChange,
	behindPanel = false,
	rulers = false,
	onToggleRulers,
	...gestureProps
}: EditorCanvasProps) {
	const { document, live, input, selectedLayers, brushSizing } = gestureProps;
	const containerRef = useRef<ViewInstance>(null);
	useKeepTextFocus(containerRef, keepFocus);
	const view = useCanvasViewport({
		document,
		insets,
		rulers,
		containerRef,
		previewUri,
		previewLongSide,
	});
	const { size, documentSize, shownViewport, zoom } = view;
	const { zoomView, zoomToArea, visibleArea } = view;
	const { scale } = view.viewport;
	const committedZoomPercent =
		zoom !== null && scale > 0 ? Math.round(scale * 100) : null;
	useEffect(() => {
		onZoomChange?.(committedZoomPercent);
	}, [onZoomChange, committedZoomPercent]);
	const interaction = useCanvasGestures(gestureProps, view);
	const { nudgeSelection, tool, selection, liveStroke } = interaction;
	const { showsBox, marqueeBox, sharedTargets } = interaction;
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

	useImperativeHandle(
		ref,
		() => ({ nudgeSelection, zoom: zoomView, zoomToArea, visibleArea }),
		[nudgeSelection, zoomView, zoomToArea, visibleArea],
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
									draft={draft}
									viewScale={shownViewport.scale}
									settledScale={scale}
									live={live}
									stroke={liveStroke}
									outlinedLayer={outlinedLayer}
									groupMembers={selection.members}
									marquee={marqueeBox}
									adjusting={adjusting}
									cuttingOutId={comparingOriginal ? null : cutImageId(tool)}
									dimExcept={comparingOriginal ? null : dimExceptId(tool)}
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
				live={live}
				view={view}
				interaction={interaction}
				insets={insets}
				rightInset={rightInset}
				brushSizing={brushSizing}
				selectionBar={selectionBar}
				originalCompare={originalCompare}
				rulers={rulers}
				onToggleRulers={onToggleRulers}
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
