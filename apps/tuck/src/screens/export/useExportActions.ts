import { useRef, useState } from "react";
import {
	Linking,
	Platform,
	useWindowDimensions,
	type ViewInstance,
} from "react-native";
import type { SkImage } from "react-native-skia";
import { errorMessage } from "@/ui/errorMessage";
import { showAlert } from "@/ui/overlays/showAlert";
import type { ExportFormat } from "./exportFormat";
import { copyImage, saveImage, shareImage } from "./saveImage";
import type { RenderState } from "./useRenderedDocument";

type Busy = "saving" | "sharing" | "copying";

export function useExportActions(
	state: RenderState,
	format: ExportFormat,
	options: {
		cachedBytes?: Uint8Array;
		quality: number;
		fileName: string;
	},
) {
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
			const result = await saveImage(image, format, options);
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
			if (!(await shareImage(image, format, options))) {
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

	return {
		containerRef,
		height: screenSize.height - originY,
		// The sheet waits for this: its entering slide settles where the
		// container's bottom was when it began.
		measured: measuredOriginY !== null,
		measure: () =>
			containerRef.current?.measureInWindow((_x, y) => setOriginY(y)),
	};
}
