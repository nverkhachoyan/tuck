import { type ReactNode, useEffect } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { Surface } from "../controls/Surface";
import { colors, radii, space } from "../theme";
import { PanelHeader } from "./BottomSheet";
import { Modal } from "./Modal";

/**
 * A modal card over a 45% scrim, with a title and ✕. Escape, ✕, or a tap on
 * the scrim closes it. Focus stays inside until then, and returns to the
 * control that had it.
 */
export function Dialog({
	open,
	title,
	closeLabel = "Close",
	onClose,
	children,
}: {
	open: boolean;
	title: string;
	closeLabel?: string;
	onClose: () => void;
	children: ReactNode;
}) {
	useInertPage(open);
	return (
		<Modal
			transparent
			visible={open}
			animationType="fade"
			onRequestClose={onClose}
			statusBarTranslucent
			supportedOrientations={["portrait", "landscape"]}
		>
			<View style={styles.scrim}>
				{/* Behind the card, not around it: on web a click on the card
				    would bubble up to it and close the dialog. */}
				<Pressable
					style={StyleSheet.absoluteFill}
					focusable={false}
					accessible={false}
					onPress={onClose}
				/>
				<View
					accessibilityViewIsModal
					role="dialog"
					aria-modal
					aria-label={title}
					style={styles.cardSlot}
				>
					<Surface style={styles.card} contentStyle={styles.shrink}>
						<PanelHeader
							title={title}
							closeLabel={closeLabel}
							onClose={onClose}
						/>
						{children}
					</Surface>
				</View>
			</View>
		</Modal>
	);
}

// React Native Web portals the modal beside the app's root, so the root can go
// inert as a whole. Focus goes back by hand: an inert control can't take it.
function useInertPage(open: boolean) {
	useEffect(() => {
		if (Platform.OS !== "web" || !open) return;
		const page = document.getElementById("root");
		const opener =
			document.activeElement instanceof HTMLElement
				? document.activeElement
				: null;
		page?.toggleAttribute("inert", true);
		return () => {
			page?.toggleAttribute("inert", false);
			requestAnimationFrame(() => {
				if (opener?.isConnected) opener.focus();
			});
		};
	}, [open]);
}

const styles = StyleSheet.create({
	scrim: {
		flex: 1,
		alignItems: "center",
		justifyContent: "center",
		padding: space.lg,
		backgroundColor: colors.scrim,
	},
	cardSlot: {
		width: "100%",
		maxWidth: 560,
		maxHeight: "100%",
	},
	card: {
		flexShrink: 1,
		borderRadius: radii.medium,
	},
	shrink: {
		flexShrink: 1,
	},
});
