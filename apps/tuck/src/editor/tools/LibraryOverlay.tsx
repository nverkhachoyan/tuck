import { type ReactNode, type RefObject, useCallback, useRef } from "react";
import { Pressable, StyleSheet, View, type ViewInstance } from "react-native";
import { BottomSheet } from "@/ui/overlays/BottomSheet";
import { FadePresence } from "@/ui/overlays/FadePresence";
import { Popover } from "@/ui/overlays/Popover";
import { colors } from "@/ui/theme";

export function LibraryOverlay({
	open,
	anchor,
	title,
	label,
	closeLabel = "Close",
	onClose,
	onDismiss,
	children,
}: {
	open: boolean;
	anchor: RefObject<ViewInstance | null> | undefined;
	title: string;
	label: string;
	closeLabel?: string;
	onClose: () => void;
	onDismiss?: () => void;
	children: (close: () => void) => ReactNode;
}) {
	// Stable, so the sheet's swipe isn't rebuilt on every render.
	const latestClose = useRef(onClose);
	latestClose.current = onClose;
	const close = useCallback(() => latestClose.current(), []);

	const body = open ? children(close) : null;

	if (anchor) {
		return (
			<Popover
				anchor={anchor}
				label={label}
				open={open}
				placement="beside"
				padding="none"
				onClose={close}
				onDismiss={onDismiss}
			>
				{body}
			</Popover>
		);
	}
	return (
		<View style={styles.sheetArea} accessibilityViewIsModal={open}>
			<View
				pointerEvents={open ? "auto" : "none"}
				style={StyleSheet.absoluteFill}
			>
				<FadePresence
					open={open}
					enterDuration={200}
					exitDuration={150}
					style={StyleSheet.absoluteFill}
				>
					{/* Behind the sheet, not around it: on web, a click on the
					    sheet would bubble up to it and close the sheet. */}
					<Pressable
						style={[StyleSheet.absoluteFill, styles.scrim]}
						onPress={close}
						accessibilityLabel={closeLabel}
					/>
				</FadePresence>
			</View>
			<View style={styles.sheetColumn}>
				{open && (
					<BottomSheet title={title} closeLabel={closeLabel} onClose={close}>
						{body}
					</BottomSheet>
				)}
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	sheetArea: {
		...StyleSheet.absoluteFill,
		justifyContent: "flex-end",
		alignItems: "center",
		pointerEvents: "box-none",
	},
	scrim: {
		backgroundColor: colors.sheetScrim,
	},
	sheetColumn: {
		width: "100%",
		maxWidth: 560,
		maxHeight: "75%",
		pointerEvents: "box-none",
	},
});
