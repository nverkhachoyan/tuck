import Ionicons from "@expo/vector-icons/Ionicons";
import {
	type ReactNode,
	type RefObject,
	useEffect,
	useRef,
	useState,
} from "react";
import {
	Modal,
	Platform,
	Pressable,
	ScrollView,
	StyleSheet,
	TextInput,
	type TextInputInstance,
	type TextStyle,
	View,
	type ViewInstance,
} from "react-native";
import { MAX_CANVAS_SIDE, MIN_CANVAS_SIDE, type Size } from "@/editor/core";
import { readPreference } from "@/platform/preferenceStore";
import {
	CANVAS_FILL_PREFERENCE,
	type CanvasFill,
	CUSTOM_SIZE_PREFERENCE,
	checkCanvasSize,
	newCanvasStart,
	PRESETS,
} from "@/projects/canvasSize";
import { BackgroundPicker } from "@/ui/color/BackgroundPicker";
import { CheckerFill } from "@/ui/color/CheckerFill";
import { Button } from "@/ui/controls/Button";
import { Chip } from "@/ui/controls/Chip";
import { IconButton } from "@/ui/controls/IconButton";
import { Announcement } from "@/ui/overlays/Announcement";
import { BottomSheet } from "@/ui/overlays/BottomSheet";
import { Dialog } from "@/ui/overlays/Dialog";
import { formatShortcut } from "@/ui/overlays/Tooltip";
import { MAX_TEXT_SCALE, Text } from "@/ui/Text";
import {
	CHECKER_CELL,
	colorScheme,
	colors,
	NUMERAL_FAMILY,
	numerals,
	radii,
	space,
	typography,
} from "@/ui/theme";
import { useFontReady } from "@/ui/useFontReady";

const SIDE_HEIGHT = 44;
const nightPrint = colorScheme === "dark";
const SIDES = `${MIN_CANVAS_SIDE} to ${MAX_CANVAS_SIDE.toLocaleString("en-US")} pixels a side`;

export function NewCanvasDialog({
	open,
	chosen,
	onClose,
	onCreate,
}: {
	open: boolean;
	chosen: Size | null;
	onClose: () => void;
	onCreate: (size: Size, fill: CanvasFill) => void;
}) {
	return (
		<Dialog open={open} title="New canvas" onClose={onClose}>
			{open && (
				<NewCanvasForm
					wide
					chosen={chosen}
					onCancel={onClose}
					onCreate={onCreate}
				/>
			)}
		</Dialog>
	);
}

/** The same settings stacked in a bottom sheet, for `HomeSheet`. */
export function NewCanvasSheet({
	chosen,
	onClose,
	onCreate,
}: {
	chosen: Size | null;
	onClose: () => void;
	onCreate: (size: Size, fill: CanvasFill) => void;
}) {
	return (
		<BottomSheet title="New canvas" closeLabel="Close" onClose={onClose}>
			<NewCanvasForm
				wide={false}
				chosen={chosen}
				onCancel={onClose}
				onCreate={onCreate}
			/>
		</BottomSheet>
	);
}

/**
 * Hosts Home's bottom sheets over a scrim. Swapping the sheet inside keeps one
 * modal up, so iOS never presents one while dismissing another.
 * `onDismiss` runs once it's gone, on iOS only.
 */
export function HomeSheet({
	open,
	onClose,
	onDismiss,
	children,
}: {
	open: boolean;
	onClose: () => void;
	onDismiss?: () => void;
	children: ReactNode;
}) {
	return (
		<Modal
			transparent
			visible={open}
			animationType="none"
			onRequestClose={onClose}
			onDismiss={onDismiss}
			statusBarTranslucent
		>
			<View style={styles.sheetHost}>
				{/* Behind the sheet, not around it: on web, a click on the sheet
				    would bubble up to it and close the sheet. */}
				<Pressable
					style={[StyleSheet.absoluteFill, styles.sheetScrim]}
					focusable={false}
					accessible={false}
					onPress={onClose}
				/>
				{open && (
					<View accessibilityViewIsModal style={styles.sheetColumn}>
						{children}
					</View>
				)}
			</View>
		</Modal>
	);
}

function NewCanvasForm({
	wide,
	chosen,
	onCancel,
	onCreate,
}: {
	wide: boolean;
	chosen: Size | null;
	onCancel: () => void;
	onCreate: (size: Size, fill: CanvasFill) => void;
}) {
	const [start] = useState(() =>
		newCanvasStart(
			{
				size: readPreference(CUSTOM_SIZE_PREFERENCE),
				fill: readPreference(CANVAS_FILL_PREFERENCE),
			},
			chosen,
		),
	);
	const [width, setWidth] = useState(String(start.size.width));
	const [height, setHeight] = useState(String(start.size.height));
	const [fill, setFill] = useState<CanvasFill>(start.fill);
	const [showProblem, setShowProblem] = useState(false);
	const widthRef = useRef<TextInputInstance>(null);
	const heightRef = useRef<TextInputInstance>(null);
	const createRef = useRef<ViewInstance>(null);
	const numeralsReady = useFontReady(NUMERAL_FAMILY);

	// Return then creates at once on the web, where Enter presses the focused button.
	useEffect(() => {
		if (Platform.OS !== "web") return;
		const frame = requestAnimationFrame(() => {
			const create = createRef.current as unknown as HTMLElement | null;
			create?.querySelector<HTMLElement>('[role="button"]')?.focus();
		});
		return () => cancelAnimationFrame(frame);
	}, []);

	const { size, problem } = checkCanvasSize(width, height);
	const incomplete = width === "" || height === "";
	const shownProblem = showProblem
		? (problem ?? (incomplete ? `Each side must be ${SIDES}.` : null))
		: null;
	const preset = PRESETS.find(
		(option) =>
			String(option.width) === width && String(option.height) === height,
	);

	const create = () => {
		if (!size) {
			setShowProblem(true);
			const widthBad = checkCanvasSize(width, "100").size === null;
			(widthBad ? widthRef : heightRef).current?.focus();
			return;
		}
		onCreate(size, fill);
	};

	const setSides = (nextWidth: string, nextHeight: string) => {
		setWidth(nextWidth);
		setHeight(nextHeight);
		setShowProblem(false);
	};

	const preview = (
		<View style={[styles.patch, wide ? styles.patchWide : styles.patchStacked]}>
			<PreviewPrint
				size={size ?? start.size}
				fill={fill}
				box={wide ? 168 : 112}
			/>
		</View>
	);

	const settings = (
		<View style={styles.settings}>
			<View style={styles.section}>
				<Text style={styles.sectionTitle}>Size</Text>
				<View style={styles.chips}>
					{PRESETS.map((option) => {
						const selected = option === preset;
						return (
							<Chip
								key={option.name}
								selected={selected}
								onPress={() =>
									setSides(String(option.width), String(option.height))
								}
								accessibilityLabel={`${option.name}, ${option.width} by ${option.height}`}
								frameStyle={styles.chip}
							>
								<Text style={[styles.chipName, selected && styles.onHighlight]}>
									{option.name}
								</Text>
								<Text
									key={String(numeralsReady)}
									style={[styles.chipDetail, selected && styles.onHighlight]}
								>
									{option.width} × {option.height}
								</Text>
							</Chip>
						);
					})}
					<Chip
						selected={!preset}
						onPress={() => widthRef.current?.focus()}
						accessibilityLabel="Custom size"
						frameStyle={styles.chip}
					>
						<Text style={[styles.chipName, !preset && styles.onHighlight]}>
							Custom
						</Text>
						<Text style={[styles.chipDetail, !preset && styles.onHighlight]}>
							Any size
						</Text>
					</Chip>
				</View>
			</View>

			<View style={styles.section}>
				<View style={styles.sides}>
					<SideField
						inputRef={widthRef}
						label="Width"
						value={width}
						invalid={
							shownProblem !== null &&
							checkCanvasSize(width, "100").size === null
						}
						onChange={(next) => setSides(next, height)}
						onBlur={() => setShowProblem(true)}
						onSubmit={create}
					/>
					<View style={styles.swap}>
						<IconButton
							icon="swap-horizontal"
							label="Swap width and height"
							onPress={() => setSides(height, width)}
						/>
					</View>
					<SideField
						inputRef={heightRef}
						label="Height"
						value={height}
						invalid={
							shownProblem !== null &&
							checkCanvasSize("100", height).size === null
						}
						onChange={(next) => setSides(width, next)}
						onBlur={() => setShowProblem(true)}
						onSubmit={create}
					/>
				</View>
				<View style={styles.problemRow}>
					{shownProblem !== null && (
						<Ionicons
							name="alert-circle-outline"
							size={14}
							color={colors.danger}
						/>
					)}
					<Text style={[styles.meta, shownProblem !== null && styles.problem]}>
						{shownProblem ?? SIDES}
					</Text>
				</View>
				<Announcement message={shownProblem} />
			</View>

			<View style={styles.fillRow}>
				<View style={styles.fillText}>
					<Text style={styles.sectionTitle}>Fill</Text>
					<Text style={styles.meta}>{fillName(fill)}</Text>
				</View>
				<BackgroundPicker
					value={fill}
					onPick={(next) => setFill(next as CanvasFill)}
				/>
			</View>
		</View>
	);

	return (
		<ScrollView
			keyboardShouldPersistTaps="handled"
			automaticallyAdjustKeyboardInsets
			showsVerticalScrollIndicator={false}
			contentContainerStyle={styles.content}
		>
			<View style={wide ? styles.columns : styles.stack}>
				{preview}
				{settings}
			</View>
			<View style={styles.actions}>
				<View style={wide ? undefined : styles.action}>
					<Button label="Cancel" onPress={onCancel} />
				</View>
				<View ref={createRef} style={wide ? undefined : styles.action}>
					<Button
						label="Create"
						variant="primary"
						shortcut={formatShortcut("Enter")}
						onPress={create}
					/>
				</View>
			</View>
		</ScrollView>
	);
}

function PreviewPrint({
	size,
	fill,
	box,
}: {
	size: Size;
	fill: CanvasFill;
	box: number;
}) {
	const scale = box / Math.max(size.width, size.height);
	const shown = {
		width: Math.max(4, Math.round(size.width * scale)),
		height: Math.max(4, Math.round(size.height * scale)),
	};
	return (
		<View
			accessible={false}
			style={[
				styles.print,
				shown,
				fill !== null && { backgroundColor: fill },
				(fill === null || nightPrint) && styles.printEdged,
			]}
		>
			{fill === null && <CheckerFill {...shown} cell={CHECKER_CELL} />}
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
				maxFontSizeMultiplier={MAX_TEXT_SCALE}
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
					noOutline,
				]}
			/>
		</View>
	);
}

function fillName(fill: CanvasFill) {
	if (fill === null) return "Transparent";
	return fill === "#000000" ? "Black" : "White";
}

// Browsers ring a focused field in their own blue. The field's own border
// shows focus instead.
const noOutline =
	Platform.OS === "web"
		? ({ outlineStyle: "none" } as unknown as TextStyle)
		: null;

const styles = StyleSheet.create({
	sheetHost: {
		flex: 1,
		justifyContent: "flex-end",
		alignItems: "center",
	},
	sheetScrim: {
		backgroundColor: colors.sheetScrim,
	},
	sheetColumn: {
		width: "100%",
		maxWidth: 560,
		maxHeight: "92%",
	},
	content: {
		gap: space.lg,
		padding: space.md,
	},
	columns: {
		flexDirection: "row",
		gap: space.lg,
	},
	stack: {
		gap: space.md,
	},
	patch: {
		alignItems: "center",
		justifyContent: "center",
		borderRadius: radii.medium,
		backgroundColor: colors.canvasWell,
	},
	patchWide: {
		width: 200,
		alignSelf: "stretch",
		minHeight: 200,
	},
	patchStacked: {
		height: 148,
	},
	// Photo-paper corners and shadows, like a project's print on Home.
	print: {
		borderRadius: 3,
		overflow: "hidden",
		backgroundColor: colors.surface,
		boxShadow: `0 1px 1.5px ${colors.shadow}, 0 8px 18px -6px ${colors.shadow}`,
	},
	printEdged: {
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.borderStrong,
	},
	settings: {
		flex: 1,
		gap: space.md,
	},
	section: {
		gap: space.xs,
	},
	sectionTitle: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	chips: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: space.xxs,
	},
	chip: {
		minHeight: 44,
		paddingVertical: space.xxs,
		paddingHorizontal: 10,
	},
	chipName: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	chipDetail: {
		...typography.caption,
		...numerals,
		color: colors.textSecondary,
	},
	onHighlight: {
		color: colors.onHighlight,
	},
	sides: {
		flexDirection: "row",
		alignItems: "flex-end",
		gap: space.sm,
	},
	side: {
		gap: space.xxs,
	},
	sideLabel: {
		...typography.caption,
		color: colors.textSecondary,
	},
	sideInput: {
		...typography.body,
		width: 84,
		height: SIDE_HEIGHT,
		paddingHorizontal: space.xs,
		borderRadius: radii.small,
		borderWidth: 1,
		borderColor: colors.borderStrong,
		backgroundColor: colors.field,
		color: colors.textPrimary,
		...numerals,
		textAlign: "center",
	},
	sideInputInvalid: {
		borderColor: colors.danger,
	},
	sideInputFocused: {
		borderWidth: 2,
		borderColor: colors.textPrimary,
		paddingHorizontal: space.xs - 1,
	},
	swap: {
		height: SIDE_HEIGHT,
		justifyContent: "center",
	},
	problemRow: {
		flexDirection: "row",
		alignItems: "center",
		gap: 4,
	},
	meta: {
		...typography.caption,
		color: colors.textSecondary,
	},
	problem: {
		color: colors.textPrimary,
	},
	fillRow: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.sm,
	},
	fillText: {
		gap: 2,
	},
	actions: {
		flexDirection: "row",
		justifyContent: "flex-end",
		gap: space.sm,
	},
	action: {
		flex: 1,
	},
});
