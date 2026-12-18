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
	useState,
} from "react";
import {
	Platform,
	Pressable,
	ScrollView,
	StyleSheet,
	useWindowDimensions,
	View,
} from "react-native";
import { type EditorDocument, hasTransparency } from "@/editor/core";
import { editorHref } from "@/projects/projectRoute";
import { title as sessionTitle } from "@/session/appSession";
import {
	useRouteDocument,
	useSessionProjectId,
} from "@/session/useProjectSession";
import { Button } from "@/ui/controls/Button";
import { IconButton } from "@/ui/controls/IconButton";
import { Segmented } from "@/ui/controls/Segmented";
import { Surface } from "@/ui/controls/Surface";
import { BottomSheet } from "@/ui/overlays/BottomSheet";
import { Text } from "@/ui/Text";
import { colors, numerals, radii, space, typography } from "@/ui/theme";
import {
	DoneLabel,
	ExportPreview,
	ExportSummaryCard,
	FileSizeBadge,
} from "./ExportPreview";
import { exportFileName } from "./exportEstimate";
import {
	type ExportFormat,
	exportFormatFor,
	exportFormats,
} from "./exportFormat";
import { type ExportSize, exportSizes } from "./exportSizes";
import { canShareImages, saveLabels } from "./saveImage";
import { useEncodedExport } from "./useEncodedExport";
import { useExportActions, useSheetFit } from "./useExportActions";
import { useRenderedDocument } from "./useRenderedDocument";

export default function ExportScreen() {
	const { id } = useLocalSearchParams<{ id: string }>();
	const document = useRouteDocument(id);
	const focused = useIsFocused();

	// Reached from a link or a reload, the project isn't open yet: the editor
	// opens it. Left behind in the stack for another project, wait instead.
	if (!document) {
		return focused ? <Redirect href={editorHref(id)} /> : null;
	}

	return <ScreenContent document={document} />;
}

const WIDE_EXPORT_MIN_WIDTH = 720;
// Matches BottomSheet's entering slide duration so web encoding never stalls opening.
const SHEET_OPEN_ANIMATION_MS = 280;

function ScreenContent({ document }: { document: EditorDocument }) {
	const router = useRouter();
	const { width: windowWidth } = useWindowDimensions();
	const wide = windowWidth >= WIDE_EXPORT_MIN_WIDTH;
	const projectId = useSessionProjectId();
	const projectTitle = useMemo(
		() => sessionTitle(projectId, document),
		[projectId, document],
	);
	const sizes = useMemo(() => exportSizes(document), [document]);
	const [sizeIndex, setSizeIndex] = useState(0);
	const exportSize = sizes[Math.min(sizeIndex, sizes.length - 1)];
	const transparent = hasTransparency(document);
	const [format, setFormat] = useState<ExportFormat>(() =>
		exportFormatFor(document),
	);
	const { state, retry } = useRenderedDocument(document, exportSize.scale);
	const estimate = useEncodedExport(
		state,
		format,
		wide ? 0 : SHEET_OPEN_ANIMATION_MS,
	);
	const cachedBytes =
		estimate.status === "ready" ? estimate.cachedBytes : undefined;
	const [canShare] = useState(canShareImages);
	const close = useCallback(() => router.back(), [router]);

	const { busy, saved, copied, changed, handleSave, handleShare, handleCopy } =
		useExportActions(state, format, cachedBytes);
	const ready = state.status === "ready";

	// On web, Escape closes, Enter saves unless a control has focus (which
	// Enter presses), and ⌘/Ctrl+C copies unless text is selected.
	const onKey = useEffectEvent((event: KeyboardEvent) => {
		if (event.key === "Escape") {
			close();
			return;
		}
		const idle = ready && busy === null;
		const onPage = event.target === window.document.body;
		if (event.key === "Enter" && onPage && !saved) {
			event.preventDefault();
			if (idle) handleSave();
		} else if (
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
	const formatHint =
		format === "png"
			? transparent
				? "Keeps transparency"
				: "Lossless"
			: transparent
				? "No transparency"
				: "Smaller file";
	const dimensions = `${exportSize.width} × ${exportSize.height}`;
	const fileName = exportFileName(projectTitle, format);
	const formatStatus = `${exportFormats[format].label} · ${formatHint}`;
	const sizeBadge = <FileSizeBadge estimate={estimate} />;

	const controls = (
		<View style={styles.controlsGroup}>
			<View style={styles.field}>
				<View style={styles.fieldHeader}>
					<Text style={styles.fieldLabel}>Format</Text>
					<Text style={styles.fieldMeta}>{formatHint}</Text>
				</View>
				<Segmented
					accessibilityLabel="Format"
					disabled={busy !== null}
					options={(["jpeg", "png"] as const).map((value) => ({
						title: exportFormats[value].label,
					}))}
					selected={format === "jpeg" ? 0 : 1}
					onSelect={(index) => {
						setFormat(index === 0 ? "jpeg" : "png");
						changed();
					}}
				/>
			</View>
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
		<View style={styles.actionsGroup}>
			{saved ? (
				<DoneLabel label={saveLabels.done} />
			) : (
				<Button
					label={busy === "saving" ? saveLabels.busy : saveLabels.idle}
					icon="download-outline"
					variant="primary"
					disabled={!ready || busy !== null}
					onPress={handleSave}
				/>
			)}
			<View style={styles.secondaryActions}>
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
				<Surface style={styles.dialog} contentStyle={styles.dialogContent}>
					<View style={styles.dialogPreview}>
						<ExportPreview
							state={state}
							aspect={document.width / document.height}
							caption={`${dimensions} · ${exportFormats[format].label}`}
							onBlack={format === "jpeg" && transparent}
							checkered={format === "png" && transparent}
							onRetry={retry}
						/>
					</View>
					<View style={styles.dialogControls}>
						<View style={styles.dialogTop}>
							<View style={styles.dialogHeader}>
								<View style={styles.dialogTitleRow}>
									<Text style={styles.dialogTitle} accessibilityRole="header">
										Export
									</Text>
									{sizeBadge}
								</View>
								<IconButton icon="close" label="Close" onPress={close} />
							</View>
							{controls}
						</View>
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
						<ScrollView
							bounces={false}
							showsVerticalScrollIndicator={false}
							contentContainerStyle={styles.content}
						>
							<ExportSummaryCard
								state={state}
								aspect={document.width / document.height}
								fileName={fileName}
								dimensions={dimensions}
								formatStatus={formatStatus}
								onBlack={format === "jpeg" && transparent}
								checkered={format === "png" && transparent}
								onRetry={retry}
							/>
							{controls}
							{actions}
						</ScrollView>
					</BottomSheet>
				</View>
			)}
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
		justifyContent: "center",
		alignItems: "center",
		padding: space.lg,
	},
	scrim: {
		backgroundColor: colors.sheetScrim,
	},
	dialogScrim: {
		backgroundColor: colors.scrim,
	},
	dialog: {
		width: "100%",
		maxWidth: 600,
		minHeight: 360,
		maxHeight: "88%",
		borderRadius: radii.medium + 2,
	},
	dialogContent: {
		flexDirection: "row",
		minHeight: 360,
	},
	dialogPreview: {
		flex: 1.05,
		borderRightWidth: StyleSheet.hairlineWidth,
		borderRightColor: colors.border,
	},
	dialogControls: {
		flex: 1,
		padding: space.md,
		justifyContent: "space-between",
		gap: space.md,
	},
	dialogTop: {
		gap: space.md,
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
		gap: space.sm,
	},
	field: {
		gap: 6,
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
	actionsGroup: {
		gap: space.xs,
	},
	secondaryActions: {
		flexDirection: "row",
		gap: space.xs,
	},
	secondaryAction: {
		flex: 1,
	},
});
