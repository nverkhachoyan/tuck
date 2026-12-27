import {
	Redirect,
	useIsFocused,
	useLocalSearchParams,
	useRouter,
} from "expo-router";
import {
	useCallback,
	useEffect,
	useEffectEvent,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	Platform,
	Pressable,
	ScrollView,
	StyleSheet,
	TextInput,
	type TextInputInstance,
	type TextStyle,
	useWindowDimensions,
	View,
} from "react-native";
import { layerVisualBounds } from "@/editor";
import {
	documentFromSelection,
	type EditorDocument,
	hasTransparency,
	originalCompareDocument,
} from "@/editor/core";
import { editorHref } from "@/projects/projectRoute";
import { title as sessionTitle } from "@/session/appSession";
import {
	useRouteDocument,
	useRouteSelectedLayerIds,
	useSessionProjectId,
} from "@/session/useProjectSession";
import { Button } from "@/ui/controls/Button";
import { IconButton } from "@/ui/controls/IconButton";
import { Segmented } from "@/ui/controls/Segmented";
import { Slider } from "@/ui/controls/Slider";
import { Surface } from "@/ui/controls/Surface";
import { isComposingKey, isMac } from "@/ui/interaction";
import { BottomSheet } from "@/ui/overlays/BottomSheet";
import { SheetScrollView } from "@/ui/overlays/SheetScrollView";
import { MAX_TEXT_SCALE, Text } from "@/ui/Text";
import {
	colors,
	compactControls,
	numerals,
	radii,
	space,
	typography,
} from "@/ui/theme";
import {
	DoneLabel,
	ExportPreview,
	ExportSummaryCard,
	FileSizeBadge,
} from "./ExportPreview";
import { DIALOG_LAYOUT } from "./exportDialogPosition";
import {
	clampJpegQuality,
	DEFAULT_JPEG_QUALITY,
	exportFileName,
	exportFileStem,
	MAX_JPEG_QUALITY,
	MIN_JPEG_QUALITY,
} from "./exportEstimate";
import {
	type ExportFormat,
	exportFormatFor,
	exportFormats,
	supportedExportFormats,
} from "./exportFormat";
import { type ExportSize, exportSizes } from "./exportSizes";
import { canShareImages, saveLabels } from "./saveImage";
import { useEncodedExport } from "./useEncodedExport";
import { useExportActions, useSheetFit } from "./useExportActions";
import { useExportDialogPosition } from "./useExportDialogPosition";
import { useOriginalPreview, useRenderedDocument } from "./useRenderedDocument";

export default function ExportScreen() {
	const { id } = useLocalSearchParams<{ id: string }>();
	const document = useRouteDocument(id);
	const selectedLayerIds = useRouteSelectedLayerIds(id);
	const focused = useIsFocused();

	// Reached from a link or a reload, the project isn't open yet: the editor
	// opens it. Left behind in the stack for another project, wait instead.
	if (!document) {
		return focused ? <Redirect href={editorHref(id)} /> : null;
	}

	return (
		<ScreenContent document={document} selectedLayerIds={selectedLayerIds} />
	);
}

const WIDE_EXPORT_MIN_WIDTH = 720;
// Matches BottomSheet's entering slide duration so web encoding never stalls opening.
const SHEET_OPEN_ANIMATION_MS = 280;
// Debounces JPEG re-encoding while dragging the quality slider so dragging stays 60 fps.
const QUALITY_DEBOUNCE_MS = 120;
const QUALITY_STEP = 5;
const SLIDER_THUMB = compactControls ? 14 : 18;
const SLIDER_HIT = compactControls ? 24 : 30;
const FLAT_LINE = 4;

const noOutline =
	Platform.OS === "web"
		? ({ outlineStyle: "none" } as unknown as TextStyle)
		: null;

function isEditableTarget(target: EventTarget | null): boolean {
	if (typeof HTMLElement === "undefined" || !(target instanceof HTMLElement)) {
		return false;
	}
	return (
		target.tagName === "INPUT" ||
		target.tagName === "TEXTAREA" ||
		target.isContentEditable
	);
}

function ScreenContent({
	document,
	selectedLayerIds,
}: {
	document: EditorDocument;
	selectedLayerIds: readonly string[];
}) {
	const router = useRouter();
	const { width: windowWidth } = useWindowDimensions();
	const wide = windowWidth >= WIDE_EXPORT_MIN_WIDTH;
	const projectId = useSessionProjectId();
	const projectTitle = useMemo(
		() => sessionTitle(projectId, document),
		[projectId, document],
	);
	const defaultStem = useMemo(
		() => exportFileStem(projectTitle),
		[projectTitle],
	);
	const [fileStem, setFileStem] = useState(defaultStem);
	const [filenameFocused, setFilenameFocused] = useState(false);
	const filenameFocusedRef = useRef(false);
	const filenameInputRef = useRef<TextInputInstance>(null);

	const selectionDocument = useMemo(
		() => documentFromSelection(document, selectedLayerIds, layerVisualBounds),
		[document, selectedLayerIds],
	);
	const [scope, setScope] = useState<"canvas" | "selection">("canvas");
	const activeScope = selectionDocument ? scope : "canvas";
	const activeDocument =
		activeScope === "selection" && selectionDocument
			? selectionDocument
			: document;
	const sizes = useMemo(() => exportSizes(activeDocument), [activeDocument]);
	const [sizeIndex, setSizeIndex] = useState(0);
	const exportSize = sizes[Math.min(sizeIndex, sizes.length - 1)];
	const transparent = hasTransparency(activeDocument);
	const [format, setFormat] = useState<ExportFormat>(() =>
		exportFormatFor(document),
	);
	const [quality, setQuality] = useState(DEFAULT_JPEG_QUALITY);
	const [draggingQuality, setDraggingQuality] = useState(false);

	const { state, retry } = useRenderedDocument(
		activeDocument,
		exportSize.scale,
	);
	const [hasRenderedOnce, setHasRenderedOnce] = useState(false);
	useEffect(() => {
		if (state.status === "ready") setHasRenderedOnce(true);
	}, [state.status]);
	const compareDocument = useMemo(
		() => (activeScope === "canvas" ? originalCompareDocument(document) : null),
		[activeScope, document],
	);
	const originalPreview = useOriginalPreview(
		compareDocument,
		wide && hasRenderedOnce,
	);

	const estimate = useEncodedExport(
		state,
		format,
		quality,
		wide ? 0 : SHEET_OPEN_ANIMATION_MS,
		draggingQuality ? QUALITY_DEBOUNCE_MS : 0,
	);
	const cachedBytes =
		estimate.status === "ready" ? estimate.cachedBytes : undefined;
	const [canShare] = useState(canShareImages);
	const close = useCallback(() => router.back(), [router]);

	const fileName = exportFileName(fileStem.trim() || defaultStem, format);
	const { busy, saved, copied, changed, handleSave, handleShare, handleCopy } =
		useExportActions(state, format, { cachedBytes, quality, fileName });
	const ready = state.status === "ready";

	// On web, Escape blurs an active filename input or closes Export, Enter saves
	// unless a control or filename input has focus, and ⌘/Ctrl+C copies the image
	// unless editing text or text is selected.
	const onKey = useEffectEvent((event: KeyboardEvent) => {
		if (event.defaultPrevented || isComposingKey(event)) return;
		const inField =
			filenameFocusedRef.current || isEditableTarget(event.target);
		if (event.key === "Escape") {
			if (inField) {
				event.preventDefault();
				filenameInputRef.current?.blur();
				return;
			}
			close();
			return;
		}
		const idle = ready && busy === null;
		const onPage = event.target === window.document.body;
		if (event.key === "Enter" && onPage && !inField && !saved) {
			event.preventDefault();
			if (idle) handleSave();
		} else if (
			!inField &&
			event.key.toLowerCase() === "c" &&
			(event.metaKey || event.ctrlKey) &&
			!event.shiftKey &&
			!event.altKey &&
			!window.getSelection()?.toString()
		) {
			event.preventDefault();
			if (idle) handleCopy();
		}
	});
	useEffect(() => {
		if (Platform.OS !== "web") return;
		const handleKeyDown = (event: KeyboardEvent) => onKey(event);
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, []);

	const sheet = useSheetFit();
	const hasQuality = format === "jpeg" || format === "webp";
	const dialog = useExportDialogPosition({
		enabled: wide,
		windowWidth,
		windowHeight: sheet.height,
		shown: { quality: hasQuality, size: sizes.length > 1, back: saved },
		sliderHeight: SLIDER_HIT,
	});
	const formats = supportedExportFormats();
	const formatHint =
		format === "png"
			? transparent
				? "Keeps transparency"
				: "Lossless"
			: format === "webp"
				? transparent
					? "Small · transparent"
					: "Smallest file"
				: transparent
					? "No transparency"
					: "Smaller file";
	const dimensions = `${exportSize.width} × ${exportSize.height}`;
	const formatStatus = `${exportFormats[format].label} · ${formatHint}`;
	const sizeBadge = <FileSizeBadge estimate={estimate} />;
	const showShortcutHints = Platform.OS === "web" && compactControls;

	const controls = (
		<View style={styles.controlsGroup} onLayout={dialog.measure("controls")}>
			<View style={styles.field}>
				<View style={styles.fieldHeader}>
					<Text style={styles.fieldLabel}>File name</Text>
				</View>
				<View
					style={[
						styles.filenameRow,
						filenameFocused && styles.filenameRowFocused,
						busy !== null && styles.fieldDisabled,
					]}
				>
					<TextInput
						ref={filenameInputRef}
						maxFontSizeMultiplier={MAX_TEXT_SCALE}
						value={fileStem}
						editable={busy === null}
						placeholder={defaultStem}
						placeholderTextColor={colors.textTertiary}
						accessibilityLabel="File name"
						autoCapitalize="none"
						autoCorrect={false}
						returnKeyType="done"
						maxLength={80}
						onFocus={() => {
							filenameFocusedRef.current = true;
							setFilenameFocused(true);
						}}
						onBlur={() => {
							filenameFocusedRef.current = false;
							setFilenameFocused(false);
							setFileStem((current) =>
								current.trim() ? exportFileStem(current) : "",
							);
						}}
						onChangeText={(next) => {
							setFileStem(next);
							changed();
						}}
						onSubmitEditing={() => filenameInputRef.current?.blur()}
						style={[styles.filenameInput, noOutline]}
					/>
					<Text style={styles.filenameExtension} accessible={false}>
						.{exportFormats[format].extension}
					</Text>
				</View>
			</View>
			{selectionDocument !== null && (
				<View style={styles.field}>
					<View style={styles.fieldHeader}>
						<Text style={styles.fieldLabel}>Scope</Text>
					</View>
					<Segmented
						accessibilityLabel="Scope"
						disabled={busy !== null}
						options={[{ title: "Whole canvas" }, { title: "Selection only" }]}
						selected={activeScope === "selection" ? 1 : 0}
						onSelect={(index) => {
							setSizeIndex(0);
							if (index === 1) {
								setScope("selection");
								if (format === "jpeg") setFormat("png");
							} else {
								setScope("canvas");
							}
							changed();
						}}
					/>
				</View>
			)}
			<View style={styles.field} onLayout={dialog.measure("formatField")}>
				<View
					style={styles.fieldHeader}
					onLayout={dialog.measure("fieldHeader")}
				>
					<Text style={styles.fieldLabel}>Format</Text>
					<Text style={styles.fieldMeta}>{formatHint}</Text>
				</View>
				<Segmented
					accessibilityLabel="Format"
					disabled={busy !== null}
					options={formats.map((value) => ({
						title: exportFormats[value].label,
					}))}
					selected={Math.max(0, formats.indexOf(format))}
					onSelect={(index) => {
						const next = formats[index];
						if (next) {
							setFormat(next);
							changed();
						}
					}}
				/>
			</View>
			{hasQuality && (
				<View style={styles.field}>
					<View style={styles.fieldHeader}>
						<Text style={styles.fieldLabel}>Quality</Text>
						<Text style={[styles.fieldMeta, numerals]}>{quality}%</Text>
					</View>
					<QualitySlider
						value={quality}
						disabled={busy !== null}
						accessibilityLabel={`${exportFormats[format].label} quality`}
						onBegin={() => setDraggingQuality(true)}
						onChange={(next) => {
							setQuality(next);
							changed();
						}}
						onEnd={() => setDraggingQuality(false)}
					/>
				</View>
			)}
			{sizes.length > 1 && (
				<View style={styles.field}>
					<View style={styles.fieldHeader}>
						<Text style={styles.fieldLabel}>Size</Text>
						<Text style={[styles.fieldMeta, numerals]}>{dimensions}</Text>
					</View>
					<Segmented
						accessibilityLabel="Size"
						disabled={busy !== null}
						options={sizes.map(({ width, height }, index) => ({
							title: sizeName(index, sizes),
							accessibilityLabel: `${sizeName(index, sizes)}, ${width} by ${height} pixels`,
						}))}
						selected={Math.min(sizeIndex, sizes.length - 1)}
						onSelect={(index) => {
							setSizeIndex(index);
							changed();
						}}
					/>
				</View>
			)}
		</View>
	);

	const actions = (
		<View style={styles.actionsGroup} onLayout={dialog.measure("actions")}>
			{saved ? (
				<DoneLabel label={saveLabels.done} />
			) : (
				<Button
					label={busy === "saving" ? saveLabels.busy : saveLabels.idle}
					icon="download-outline"
					variant="primary"
					shortcutHint={showShortcutHints ? "↵" : undefined}
					disabled={!ready || busy !== null}
					onPress={handleSave}
				/>
			)}
			<View
				style={styles.secondaryActions}
				onLayout={dialog.measure("buttonRow")}
			>
				{canShare && (
					<View style={styles.secondaryAction}>
						<Button
							label={busy === "sharing" ? "Opening…" : "Share"}
							icon="share-outline"
							disabled={!ready || busy !== null}
							onPress={handleShare}
						/>
					</View>
				)}
				<View style={styles.secondaryAction}>
					{copied ? (
						<DoneLabel label="Copied" />
					) : (
						<Button
							label={busy === "copying" ? "Copying…" : "Copy"}
							icon="copy-outline"
							shortcutHint={
								showShortcutHints ? (isMac ? "⌘C" : "Ctrl+C") : undefined
							}
							disabled={!ready || busy !== null}
							onPress={handleCopy}
						/>
					)}
				</View>
			</View>
			{/* Saved, the edit is finished: straight back to the projects,
			    which ends the session, rather than through the editor. */}
			{saved && (
				<Button
					label="Back to projects"
					onPress={() => router.dismissTo("/")}
				/>
			)}
		</View>
	);

	if (wide) {
		return (
			<View
				accessibilityViewIsModal
				style={[styles.wideBackdrop, { height: sheet.height }]}
			>
				<Pressable
					style={[StyleSheet.absoluteFill, styles.dialogScrim]}
					onPress={close}
					accessibilityLabel="Close export"
				/>
				<Surface
					style={[
						styles.dialog,
						{ marginTop: dialog.top, opacity: dialog.placed ? 1 : 0 },
					]}
					contentStyle={[
						styles.dialogContent,
						{
							minHeight: Math.min(DIALOG_LAYOUT.minHeight, dialog.maxHeight),
							maxHeight: dialog.maxHeight,
						},
					]}
				>
					<View style={styles.dialogPreview}>
						{/* Out of flow, so only the controls decide the height. */}
						<View style={StyleSheet.absoluteFill}>
							<ExportPreview
								state={state}
								aspect={activeDocument.width / activeDocument.height}
								caption={`${dimensions} · sRGB · ${exportFormats[format].label}`}
								onBlack={format === "jpeg" && transparent}
								checkered={
									(format === "png" || format === "webp") && transparent
								}
								canCompareOriginal={compareDocument !== null}
								originalPreview={originalPreview}
								onRetry={retry}
							/>
						</View>
					</View>
					<View style={styles.dialogControls}>
						<View
							style={styles.dialogHeader}
							onLayout={dialog.measure("header")}
						>
							<View style={styles.dialogTitleRow}>
								<Text style={styles.dialogTitle} accessibilityRole="header">
									Export
								</Text>
								{sizeBadge}
							</View>
							<IconButton icon="close" label="Close" onPress={close} />
						</View>
						<ScrollView
							style={styles.dialogScroll}
							contentContainerStyle={styles.dialogScrollContent}
							alwaysBounceVertical={false}
							keyboardShouldPersistTaps="handled"
						>
							{controls}
						</ScrollView>
						{actions}
					</View>
				</Surface>
			</View>
		);
	}

	return (
		<View
			ref={sheet.containerRef}
			accessibilityViewIsModal
			style={[styles.container, { height: sheet.height }]}
			onLayout={sheet.measure}
		>
			{/* Behind the sheet, not around it: on web, a click on the sheet
			    would bubble up to it and close the sheet. */}
			<Pressable
				style={[StyleSheet.absoluteFill, styles.scrim]}
				onPress={close}
				accessibilityLabel="Close export"
			/>
			{sheet.measured && (
				<View style={styles.column}>
					<BottomSheet
						title="Export"
						headerBadge={sizeBadge}
						closeLabel="Close"
						onClose={close}
					>
						<SheetScrollView
							bounces={false}
							contentContainerStyle={styles.content}
						>
							<ExportSummaryCard
								state={state}
								aspect={activeDocument.width / activeDocument.height}
								fileName={fileName}
								dimensions={dimensions}
								formatStatus={formatStatus}
								onBlack={format === "jpeg" && transparent}
								checkered={
									(format === "png" || format === "webp") && transparent
								}
								onRetry={retry}
							/>
							{controls}
							{actions}
						</SheetScrollView>
					</BottomSheet>
				</View>
			)}
		</View>
	);
}

function QualitySlider({
	value,
	disabled,
	accessibilityLabel,
	onBegin,
	onChange,
	onEnd,
}: {
	value: number;
	disabled: boolean;
	accessibilityLabel: string;
	onBegin: () => void;
	onChange: (quality: number) => void;
	onEnd: () => void;
}) {
	const range = MAX_JPEG_QUALITY - MIN_JPEG_QUALITY;
	const fraction = Math.min(1, Math.max(0, (value - MIN_JPEG_QUALITY) / range));
	return (
		<View
			style={[styles.sliderWrap, disabled && styles.fieldDisabled]}
			pointerEvents={disabled ? "none" : "auto"}
		>
			<Slider
				value={fraction}
				onBegin={onBegin}
				onMove={(next) =>
					onChange(clampJpegQuality(MIN_JPEG_QUALITY + next * range))
				}
				onEnd={onEnd}
				onStep={(step) =>
					onChange(clampJpegQuality(value + step * QUALITY_STEP))
				}
				accessibilityLabel={accessibilityLabel}
				accessibilityValue={{
					min: MIN_JPEG_QUALITY,
					max: MAX_JPEG_QUALITY,
					now: value,
					text: `${value}%`,
				}}
				trackStyle={styles.sliderTrackHit}
				thumbStyle={styles.sliderThumb}
				thumbSize={SLIDER_THUMB}
			>
				<View style={styles.sliderTrack} />
				<View style={[styles.sliderFill, { width: `${fraction * 100}%` }]} />
			</Slider>
		</View>
	);
}

function sizeName(index: number, sizes: ExportSize[]) {
	if (index === 0) return sizes[0].scale === 1 ? "Original" : "Largest";
	if (sizes.length > 2 && index === 1) return "Medium";
	return "Small";
}

const styles = StyleSheet.create({
	container: {
		position: "absolute",
		top: 0,
		left: 0,
		right: 0,
		justifyContent: "flex-end",
		alignItems: "center",
	},
	wideBackdrop: {
		position: "absolute",
		top: 0,
		left: 0,
		right: 0,
		alignItems: "center",
		paddingHorizontal: space.lg,
	},
	scrim: {
		backgroundColor: colors.sheetScrim,
	},
	dialogScrim: {
		backgroundColor: colors.scrim,
	},
	dialog: {
		width: "100%",
		maxWidth: 660,
		borderRadius: radii.medium + 2,
	},
	dialogContent: {
		flexDirection: "row",
	},
	dialogPreview: {
		flex: 1.05,
		borderRightWidth: StyleSheet.hairlineWidth,
		borderRightColor: colors.border,
	},
	dialogControls: {
		flex: 1,
		padding: DIALOG_LAYOUT.padding,
		gap: DIALOG_LAYOUT.gap,
	},
	// Reaches into the padding around it, so it doesn't clip focus rings.
	dialogScroll: {
		marginHorizontal: -DIALOG_LAYOUT.padding,
		marginVertical: -space.xxs,
	},
	dialogScrollContent: {
		paddingHorizontal: DIALOG_LAYOUT.padding,
		paddingVertical: space.xxs,
	},
	dialogHeader: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.xs,
	},
	dialogTitleRow: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.xs,
		flexShrink: 1,
	},
	dialogTitle: {
		...typography.title,
		color: colors.textPrimary,
	},
	column: {
		width: "100%",
		maxWidth: 480,
		maxHeight: "90%",
	},
	content: {
		gap: space.md,
		paddingHorizontal: space.md,
		paddingTop: space.md,
		paddingBottom: space.md,
	},
	controlsGroup: {
		gap: DIALOG_LAYOUT.rowGap,
	},
	field: {
		gap: DIALOG_LAYOUT.fieldGap,
	},
	fieldHeader: {
		flexDirection: "row",
		alignItems: "baseline",
		justifyContent: "space-between",
		gap: space.xs,
	},
	fieldLabel: {
		...typography.labelStrong,
		color: colors.textSecondary,
	},
	fieldMeta: {
		...typography.caption,
		color: colors.textSecondary,
	},
	fieldDisabled: {
		opacity: 0.4,
	},
	filenameRow: {
		flexDirection: "row",
		alignItems: "center",
		height: compactControls ? 32 : 36,
		paddingHorizontal: space.sm - 2,
		gap: space.xxs,
		borderRadius: radii.small,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
		backgroundColor: colors.field,
	},
	filenameRowFocused: {
		borderWidth: 1.5,
		borderColor: colors.textPrimary,
		paddingHorizontal: space.sm - 3,
	},
	filenameInput: {
		...typography.label,
		flex: 1,
		minWidth: 0,
		height: "100%",
		// Android pads a TextInput vertically, which cuts the text at this height.
		paddingVertical: 0,
		paddingHorizontal: 0,
		color: colors.textPrimary,
	},
	filenameExtension: {
		...typography.numeral,
		color: colors.textSecondary,
		flexShrink: 0,
	},
	sliderWrap: {
		paddingHorizontal: SLIDER_THUMB / 2,
	},
	sliderTrackHit: {
		height: SLIDER_HIT,
		justifyContent: "center",
	},
	sliderTrack: {
		height: FLAT_LINE,
		borderRadius: FLAT_LINE / 2,
		backgroundColor: colors.segmentTrack,
	},
	sliderFill: {
		position: "absolute",
		left: 0,
		top: (SLIDER_HIT - FLAT_LINE) / 2,
		height: FLAT_LINE,
		borderRadius: FLAT_LINE / 2,
		backgroundColor: colors.textPrimary,
	},
	sliderThumb: {
		position: "absolute",
		width: SLIDER_THUMB,
		height: SLIDER_THUMB,
		marginLeft: -SLIDER_THUMB / 2,
		marginTop: -SLIDER_THUMB / 2,
		borderRadius: SLIDER_THUMB / 2,
		borderWidth: 2,
		borderColor: colors.surface,
		backgroundColor: colors.textPrimary,
	},
	actionsGroup: {
		gap: DIALOG_LAYOUT.actionGap,
	},
	secondaryActions: {
		flexDirection: "row",
		gap: space.xs,
	},
	secondaryAction: {
		flex: 1,
	},
});
