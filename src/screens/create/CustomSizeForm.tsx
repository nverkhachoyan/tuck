import Ionicons from "@expo/vector-icons/Ionicons";
import { type RefObject, useRef, useState } from "react";
import {
	Platform,
	StyleSheet,
	Text,
	TextInput,
	type TextInputInstance,
	type TextStyle,
	View,
} from "react-native";
import type { Size } from "@/editor/core";
import { usePreference } from "@/platform/usePreference";
import { Button } from "@/ui/controls/Button";
import { IconButton } from "@/ui/controls/IconButton";
import { Announcement } from "@/ui/overlays/Announcement";
import { colors, radii, space, typography } from "@/ui/theme";
import {
	checkCanvasSize,
	MAX_CANVAS_SIDE,
	MIN_CANVAS_SIDE,
	parseCustomSize,
} from "./canvasSize";

const SIDE_HEIGHT = 44;

/** Fields for a width and height of the user's own, remembered once used. */
export function CustomSize({
	spread,
	disabled,
	creating,
	onCreate,
}: {
	spread: boolean;
	disabled: boolean;
	creating: boolean;
	onCreate: (size: Size) => Promise<void>;
}) {
	const [saved, setSaved] = usePreference("customCanvasSize", parseCustomSize);
	const [width, setWidth] = useState(String(saved.width));
	const [height, setHeight] = useState(String(saved.height));
	const [showProblem, setShowProblem] = useState(false);
	const [submitted, setSubmitted] = useState(false);
	const widthRef = useRef<TextInputInstance>(null);
	const heightRef = useRef<TextInputInstance>(null);

	const { size, problem } = checkCanvasSize(width, height);
	const incomplete = width === "" || height === "";
	const emptyProblem =
		incomplete && submitted
			? `Each side must be ${MIN_CANVAS_SIDE} to ${MAX_CANVAS_SIDE.toLocaleString("en-US")} pixels.`
			: null;
	const displayedProblem = (showProblem ? problem : null) ?? emptyProblem;
	const widthInvalid =
		width === ""
			? submitted
			: checkCanvasSize(width, "100").size === null && showProblem;
	const heightInvalid =
		height === ""
			? submitted
			: checkCanvasSize("100", height).size === null && showProblem;
	const bothTooLarge =
		!incomplete &&
		checkCanvasSize(width, "100").size !== null &&
		checkCanvasSize("100", height).size !== null &&
		problem !== null;

	const create = () => {
		if (disabled) return;
		if (!size) {
			setShowProblem(true);
			setSubmitted(true);
			const focusWidth =
				width === "" ||
				checkCanvasSize(width, "100").size === null ||
				bothTooLarge;
			(focusWidth ? widthRef : heightRef).current?.focus();
			return;
		}
		setSaved(size);
		void onCreate(size);
	};

	const swap = () => {
		setWidth(height);
		setHeight(width);
	};

	const meta = (
		<View style={styles.problemRow}>
			{displayedProblem !== null && (
				<Ionicons name="alert-circle-outline" size={14} color={colors.danger} />
			)}
			<Text
				style={[styles.metaText, displayedProblem !== null && styles.problem]}
			>
				{displayedProblem ??
					`${MIN_CANVAS_SIDE} to ${MAX_CANVAS_SIDE.toLocaleString("en-US")} pixels a side`}
			</Text>
		</View>
	);

	return (
		<View style={[styles.customBand, spread && styles.customBandSpread]}>
			<View style={[styles.bandText, spread && styles.customHeaderSpread]}>
				<Text style={styles.sectionTitle}>Custom</Text>
				{spread && meta}
			</View>
			<View style={styles.customRow}>
				<SideField
					inputRef={widthRef}
					label="Width"
					value={width}
					invalid={widthInvalid || (displayedProblem !== null && bothTooLarge)}
					onChange={(next) => {
						setWidth(next);
						setShowProblem(false);
						setSubmitted(false);
					}}
					onBlur={() => setShowProblem(true)}
					onSubmit={create}
				/>
				<View style={styles.swap}>
					<IconButton
						icon="swap-horizontal"
						label="Swap width and height"
						onPress={swap}
					/>
				</View>
				<SideField
					inputRef={heightRef}
					label="Height"
					value={height}
					invalid={heightInvalid || (displayedProblem !== null && bothTooLarge)}
					onChange={(next) => {
						setHeight(next);
						setShowProblem(false);
						setSubmitted(false);
					}}
					onBlur={() => setShowProblem(true)}
					onSubmit={create}
				/>
				<View
					style={[
						styles.customCreate,
						spread ? styles.customCreateSpread : styles.customCreatePhone,
					]}
				>
					<Button
						label="Create"
						variant="primary"
						busy={creating}
						disabled={disabled}
						onPress={create}
					/>
				</View>
			</View>
			{!spread && meta}
			<Announcement message={displayedProblem} />
		</View>
	);
}

function SideField({
	inputRef,
	label,
	value,
	invalid,
	onChange,
	onBlur,
	onSubmit,
}: {
	inputRef: RefObject<TextInputInstance | null>;
	label: string;
	value: string;
	invalid: boolean;
	onChange: (value: string) => void;
	onBlur: () => void;
	onSubmit: () => void;
}) {
	const [focused, setFocused] = useState(false);
	return (
		<View style={styles.side}>
			<Text style={styles.sideLabel}>{label}</Text>
			<TextInput
				ref={inputRef}
				value={value}
				// Digits only, so a pasted "1080px" still reads as a size.
				onChangeText={(text) => onChange(text.replace(/\D/g, ""))}
				onFocus={() => {
					setFocused(true);
					if (Platform.OS !== "web") {
						inputRef.current?.setSelection(0, value.length);
					} else {
						(
							inputRef.current as unknown as HTMLInputElement | null
						)?.setSelectionRange?.(0, value.length);
					}
				}}
				onBlur={() => {
					setFocused(false);
					onBlur();
				}}
				onSubmitEditing={onSubmit}
				selectTextOnFocus
				inputMode="numeric"
				keyboardType="number-pad"
				returnKeyType="done"
				autoCorrect={false}
				maxLength={5}
				aria-invalid={invalid || undefined}
				accessibilityLabel={`${label} in pixels`}
				style={[
					styles.sideInput,
					invalid && styles.sideInputInvalid,
					focused && styles.sideInputFocused,
					fieldFocusStyle,
				]}
			/>
		</View>
	);
}

// Browsers ring a focused field in their own blue; the field's own border
// shows focus instead.
const fieldFocusStyle =
	Platform.OS === "web"
		? ({ outlineStyle: "none" } as unknown as TextStyle)
		: null;

const styles = StyleSheet.create({
	bandText: {
		gap: 2,
	},
	sectionTitle: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	metaText: {
		...typography.caption,
		fontVariant: ["tabular-nums"],
		color: colors.textSecondary,
	},
	customBand: {
		gap: space.sm,
		paddingTop: space.md,
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: colors.borderStrong,
	},
	customBandSpread: {
		flexDirection: "row",
		alignItems: "flex-end",
		justifyContent: "space-between",
		gap: space.lg,
	},
	customHeaderSpread: {
		minHeight: SIDE_HEIGHT,
		justifyContent: "center",
	},
	customRow: {
		flexDirection: "row",
		flexWrap: "wrap",
		alignItems: "flex-end",
		gap: space.sm,
	},
	customCreate: {
		alignItems: "flex-end",
	},
	customCreatePhone: {
		flexGrow: 1,
	},
	customCreateSpread: {
		marginLeft: space.xxs,
	},
	side: {
		gap: space.xxs,
	},
	// Centered on the fields beside it.
	swap: {
		height: SIDE_HEIGHT,
		justifyContent: "center",
	},
	sideLabel: {
		...typography.caption,
		color: colors.textSecondary,
	},
	sideInput: {
		...typography.body,
		width: 76,
		height: SIDE_HEIGHT,
		paddingHorizontal: space.xs,
		borderRadius: radii.small,
		borderWidth: 1,
		borderColor: colors.borderStrong,
		backgroundColor: colors.surface,
		color: colors.textPrimary,
		fontVariant: ["tabular-nums"],
		textAlign: "center",
	},
	sideInputInvalid: {
		borderWidth: 1,
		borderColor: colors.danger,
	},
	sideInputFocused: {
		borderWidth: 2,
		borderColor: colors.textPrimary,
		paddingHorizontal: space.xs - 1,
	},
	problemRow: {
		flexDirection: "row",
		alignItems: "center",
		gap: 4,
	},
	problem: {
		color: colors.danger,
	},
});
