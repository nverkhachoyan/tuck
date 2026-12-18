import { createContext, type ReactNode, useContext, useEffect } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { Text } from "@/ui/Text";
import { colors, floatingShadow, radii, typography } from "@/ui/theme";

const TRAY_MAX_WIDTH = 520;
const CARD_MARGIN = 10;

// Told the open tray's height, or 0 once it closes, so the canvas fits above it.
export const TrayHeight = createContext<(height: number) => void>(() => {});

type TrayProps = {
	bottomInset: number;
	rightInset?: number;
	dismissLabel?: string;
	onDismiss?: () => void;
	// False lets the press reach the canvas, whose tool closes the tray afterward.
	dismissOnOutsidePress?: boolean;
	// Floats just above the dock instead of joining it.
	card?: boolean;
	children: ReactNode;
};

export function Tray({
	bottomInset,
	rightInset = 0,
	dismissLabel,
	onDismiss,
	dismissOnOutsidePress = true,
	card = false,
	children,
}: TrayProps) {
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
					card && {
						bottom: bottomInset + CARD_MARGIN,
						paddingLeft: CARD_MARGIN,
						paddingRight: rightInset + CARD_MARGIN,
					},
				]}
			>
				<Animated.View
					entering={FadeIn.duration(160)}
					exiting={FadeOut.duration(100)}
					style={[styles.tray, card && styles.card]}
					onLayout={(event) =>
						setHeight(
							event.nativeEvent.layout.height + (card ? CARD_MARGIN : 0),
						)
					}
				>
					{children}
				</Animated.View>
			</View>
		</View>
	);
}

/** A tray of `ToolOption`s, which a press outside it closes. */
export function ToolOptions({
	closeLabel,
	onClose,
	maxHeight,
	children,
	...tray
}: Omit<TrayProps, "dismissLabel" | "onDismiss"> & {
	closeLabel: string;
	onClose: () => void;
	maxHeight?: number;
}) {
	const options = [styles.options, tray.card && styles.cardOptions];
	return (
		<Tray {...tray} dismissLabel={closeLabel} onDismiss={onClose}>
			{maxHeight == null ? (
				<View style={options}>{children}</View>
			) : (
				// The padding goes inside the scroll view, which clips, so rows
				// that bleed into it (`ToolChoices`, swatches) keep their rings.
				<ScrollView
					style={{ maxHeight }}
					contentContainerStyle={options}
					showsVerticalScrollIndicator={false}
				>
					{children}
				</ScrollView>
			)}
		</Tray>
	);
}

export function ToolOption({
	label,
	children,
}: {
	label: string;
	children: ReactNode;
}) {
	return (
		<View style={styles.option}>
			<Text style={styles.optionLabel}>{label}</Text>
			{children}
		</View>
	);
}

export function ToolChoices({
	nowrap = false,
	spread = false,
	children,
}: {
	nowrap?: boolean;
	// Fills the width, the first and last choices at its ends.
	spread?: boolean;
	children: ReactNode;
}) {
	return (
		<View
			style={[
				styles.choices,
				nowrap && styles.choicesNowrap,
				spread && styles.choicesSpread,
			]}
		>
			{children}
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
	card: {
		maxWidth: TRAY_MAX_WIDTH - 2 * CARD_MARGIN,
		borderRadius: radii.medium,
		borderTopLeftRadius: radii.medium,
		borderTopRightRadius: radii.medium,
		borderCurve: "continuous",
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
		boxShadow: floatingShadow,
	},
	options: {
		gap: 6,
		paddingHorizontal: 20,
		paddingTop: 12,
		paddingBottom: 10,
	},
	cardOptions: {
		paddingHorizontal: 14,
		paddingTop: 8,
	},
	option: {
		gap: 2,
	},
	optionLabel: {
		...typography.labelStrong,
		color: colors.textSecondary,
	},
	choices: {
		flexDirection: "row",
		flexWrap: "wrap",
		// As the swatches do, so the rows' first choices line up.
		marginHorizontal: -9,
	},
	choicesNowrap: {
		flexWrap: "nowrap",
		marginHorizontal: 0,
	},
	choicesSpread: {
		justifyContent: "space-between",
	},
});
