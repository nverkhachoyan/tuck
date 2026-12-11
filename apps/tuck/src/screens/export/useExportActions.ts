import { useRef, useState } from "react";
import {
	Linking,
	Platform,
	useWindowDimensions,
	type ViewInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { SkImage } from "react-native-skia";
import { errorMessage } from "@/ui/errorMessage";
import { showAlert } from "@/ui/overlays/showAlert";
import { copyImage } from "./copyImage";
import type { ExportFormat } from "./exportFormat";
import { saveImage, shareImage } from "./saveImage";
import type { RenderState } from "./useRenderedDocument";

type Busy = "saving" | "sharing" | "copying";

const PREVIEW_HEIGHT = 180;
const WIDE_PREVIEW_HEIGHT = 220;
const MIN_PREVIEW_HEIGHT = 120;
const WIDE_MIN_WIDTH = 1024;
// Must match ExportScreen's `styles.column.maxHeight` ("90%").
const SHEET_MAX_SHARE = 0.9;

export function useExportActions(state: RenderState, format: ExportFormat) {
	const [busy, setBusy] = useState<Busy | null>(null);
	const [saved, setSaved] = useState(false);
	const [copied, setCopied] = useState(false);

	const changed = () => {
		setSaved(false);
		setCopied(false);
	};

	const runAction = async (
		action: Busy,
		failureTitle: string,
		run: (image: SkImage) => Promise<void>,
		failureMessage?: string,
	) => {
		if (state.status !== "ready") return;
		setBusy(action);
		try {
			await run(state.image);
		} catch (error) {
			if (failureMessage) console.warn(error);
			showAlert(failureTitle, failureMessage ?? errorMessage(error));
		} finally {
			setBusy(null);
		}
	};

	const handleSave = () =>
		runAction("saving", "Save failed", async (image) => {
			const result = await saveImage(image, format);
			if (result.status === "saved") {
				setSaved(true);
			} else {
				showAlert(
					Platform.OS === "android"
						? "Permission needed"
						: "Photos access needed",
					Platform.OS === "android"
						? "Allow this app to access photos and media in Settings to save your edit."
						: "Allow this app to add photos in Settings to save your edit.",
					[
						{ text: "Cancel", style: "cancel" },
						{ text: "Open settings", onPress: () => Linking.openSettings() },
					],
				);
			}
		});

	const handleShare = () =>
		runAction("sharing", "Share failed", async (image) => {
			if (!(await shareImage(image, format))) {
				showAlert("Sharing unavailable", "This device can't share files.");
			}
		});

	const handleCopy = () =>
		runAction(
			"copying",
			"Couldn't copy the image",
			async (image) => {
				await copyImage(image);
				setCopied(true);
			},
			// A refused write's own message is the browser's, not ours.
			Platform.OS === "web"
				? "Download it instead."
				: "Save or share it instead.",
		);

	return { busy, saved, copied, changed, handleSave, handleShare, handleCopy };
}

export function useSheetFit() {
	// On iOS the modal starts below the window's top but is as tall as the stack,
	// so the height that fits is measured from where the screen starts.
	const screenSize = useWindowDimensions();
	const containerRef = useRef<ViewInstance>(null);
	const [measuredOriginY, setOriginY] = useState<number | null>(null);
	const originY = measuredOriginY ?? 0;
	// On a short window the preview gives way first, down to its least height.
	// Shrinking the sheet's content instead fought its entering slide on web.
	const { bottom } = useSafeAreaInsets();
	const [headerHeight, setHeaderHeight] = useState(0);
	const [optionsHeight, setOptionsHeight] = useState(0);
	const nominalPreview =
		screenSize.width >= WIDE_MIN_WIDTH ? WIDE_PREVIEW_HEIGHT : PREVIEW_HEIGHT;
	const room =
		(screenSize.height - originY) * SHEET_MAX_SHARE -
		headerHeight -
		optionsHeight -
		bottom;
	const previewHeight =
		optionsHeight === 0
			? nominalPreview
			: Math.round(
					Math.min(nominalPreview, Math.max(MIN_PREVIEW_HEIGHT, room)),
				);

	return {
		containerRef,
		height: screenSize.height - originY,
		// The sheet waits for this: its entering slide settles where the
		// container's bottom was when it began.
		measured: measuredOriginY !== null,
		measure: () =>
			containerRef.current?.measureInWindow((_x, y) => setOriginY(y)),
		previewHeight,
		setHeaderHeight,
		setOptionsHeight,
	};
}
