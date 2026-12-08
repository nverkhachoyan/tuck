import { createContext, type ReactNode, useContext, useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { colors, radii } from "@/ui/theme";

const TRAY_MAX_WIDTH = 520;

// Told the open tray's height, or 0 once it closes, so the canvas fits above it.
export const TrayHeight = createContext<(height: number) => void>(() => {});

export function Tray({
	bottomInset,
	rightInset = 0,
	dismissLabel,
	onDismiss,
	dismissOnOutsidePress = true,
	children,
}: {
	bottomInset: number;
	rightInset?: number;
	dismissLabel?: string;
	onDismiss?: () => void;
	// False lets the press reach the canvas, whose tool closes the tray afterward.
	dismissOnOutsidePress?: boolean;
	children: ReactNode;
}) {
	const setHeight = useContext(TrayHeight);
	useEffect(() => () => setHeight(0), [setHeight]);
	return (
		<View style={styles.layer}>
			{/* Behind the tray, not around it: on web, a click on the tray would
			    bubble up to it and close the tray. */}
			{dismissOnOutsidePress && onDismiss && (
				<Pressable
					style={StyleSheet.absoluteFill}
					onPress={onDismiss}
					accessibilityLabel={dismissLabel}
				/>
			)}
			<View
				style={[
					styles.trayArea,
					{ bottom: bottomInset, paddingRight: rightInset },
				]}
			>
				<Animated.View
					entering={FadeIn.duration(160)}
					exiting={FadeOut.duration(100)}
					style={styles.tray}
					onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
				>
					{children}
				</Animated.View>
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	// Plain views pass touches through where there's no tray; Reanimated's
	// animated view would drop `box-none` on web.
	layer: {
		...StyleSheet.absoluteFill,
		pointerEvents: "box-none",
	},
	trayArea: {
		position: "absolute",
		left: 0,
		right: 0,
		alignItems: "center",
		pointerEvents: "box-none",
	},
	tray: {
		width: "100%",
		maxWidth: TRAY_MAX_WIDTH,
		borderTopLeftRadius: radii.large,
		borderTopRightRadius: radii.large,
		borderWidth: StyleSheet.hairlineWidth,
		borderBottomWidth: 0,
		borderColor: colors.border,
		backgroundColor: colors.surface,
	},
});
