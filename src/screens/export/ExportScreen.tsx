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
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { type EditorDocument, hasTransparency } from "@/editor/core";
import { editorHref } from "@/projects/projectRoute";
import { useRouteDocument } from "@/session/useProjectSession";
import { Button } from "@/ui/controls/Button";
import { Segmented } from "@/ui/controls/Segmented";
import { BottomSheet } from "@/ui/overlays/BottomSheet";
import { colors, space, typography } from "@/ui/theme";
import { DoneLabel, ExportPreview } from "./ExportPreview";
import {
	type ExportFormat,
	exportFormatFor,
	exportFormats,
} from "./exportFormat";
import { type ExportSize, exportSizes } from "./exportSizes";
import { canShareImages, saveLabels } from "./saveImage";
import { useExportActions, useSheetFit } from "./useExportActions";
import { useRenderedDocument } from "./useRenderedDocument";

/** Export, as a sheet over the editor. */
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

function ScreenContent({ document }: { document: EditorDocument }) {
	const router = useRouter();
	const sizes = useMemo(() => exportSizes(document), [document]);
	const [sizeIndex, setSizeIndex] = useState(0);
	const exportSize = sizes[Math.min(sizeIndex, sizes.length - 1)];
	const transparent = hasTransparency(document);
	const [format, setFormat] = useState<ExportFormat>(() =>
		exportFormatFor(document),
	);
	const { state, retry } = useRenderedDocument(document, exportSize.scale);
	const [canShare] = useState(canShareImages);
	const close = useCallback(() => router.back(), [router]);

	const { busy, saved, copied, changed, handleSave, handleShare, handleCopy } =
		useExportActions(state, format);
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
					<BottomSheet title="Export" closeLabel="Close" onClose={close}>
						<ExportPreview
							state={state}
							aspect={document.width / document.height}
							height={sheet.previewHeight}
							onHeaderHeight={sheet.setHeaderHeight}
							onBlack={format === "jpeg" && transparent}
							checkered={format === "png" && transparent}
							onRetry={retry}
						/>
						<View
							style={styles.content}
							onLayout={(event) =>
								sheet.setOptionsHeight(event.nativeEvent.layout.height)
							}
						>
							{sizes.length > 1 && (
								<Segmented
									label="Size"
									disabled={busy !== null}
									options={sizes.map(({ width, height }, index) => ({
										title: sizeName(index, sizes),
										detail: `${width} × ${height}`,
										accessibilityLabel: `${sizeName(index, sizes)}, ${width} by ${height} pixels`,
									}))}
									selected={Math.min(sizeIndex, sizes.length - 1)}
									onSelect={(index) => {
										setSizeIndex(index);
										changed();
									}}
								/>
							)}
							<Segmented
								label="Format"
								disabled={busy !== null}
								options={(["jpeg", "png"] as const).map((value) => ({
									title: exportFormats[value].label,
									detail:
										value === "png"
											? transparent
												? "Keeps transparency"
												: "Sharper text"
											: transparent
												? "Fills transparency black"
												: "Smaller file",
								}))}
								selected={format === "jpeg" ? 0 : 1}
								onSelect={(index) => {
									setFormat(index === 0 ? "jpeg" : "png");
									changed();
								}}
							/>
							{saved ? (
								<DoneLabel label={saveLabels.done} />
							) : (
								<Button
									label={busy === "saving" ? saveLabels.busy : saveLabels.idle}
									icon="download-outline"
									variant="primary"
									size="large"
									disabled={!ready || busy !== null}
									onPress={handleSave}
								/>
							)}
							<View style={styles.secondaryActions}>
								{/* Most desktop browsers can't share files. */}
								{canShare && (
									<View style={styles.secondaryAction}>
										<Button
											label={busy === "sharing" ? "Opening…" : "Share"}
											icon="share-outline"
											size="large"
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
											size="large"
											disabled={!ready || busy !== null}
											onPress={handleCopy}
										/>
									)}
								</View>
							</View>
							<Text style={styles.note}>
								Exports leave out the photo's location and camera details.
							</Text>
							{/* Saved, the edit is finished: straight back to the projects,
						    which ends the session, rather than through the editor. */}
							{saved && (
								<Button
									label="Back to projects"
									size="large"
									onPress={() => router.dismissTo("/")}
								/>
							)}
						</View>
					</BottomSheet>
				</View>
			)}
		</View>
	);
}

/**
 * A size's name: the document's own size (or the largest export can hold,
 * when that's too big), then smaller ones for sharing.
 */
function sizeName(index: number, sizes: ExportSize[]) {
	if (index === 0) return sizes[0].scale === 1 ? "Full size" : "Largest";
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
	scrim: {
		backgroundColor: colors.sheetScrim,
	},
	// A phone's width, and no wider on a large screen.
	column: {
		width: "100%",
		maxWidth: 480,
		maxHeight: "90%",
	},
	content: {
		gap: space.md,
		paddingHorizontal: space.md,
		paddingTop: space.md,
		paddingBottom: space.lg,
	},
	note: {
		...typography.caption,
		color: colors.textSecondary,
		textAlign: "center",
	},
	secondaryActions: {
		flexDirection: "row",
		gap: space.sm,
	},
	secondaryAction: {
		flex: 1,
	},
});
