import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import {
	type ComponentProps,
	type ReactNode,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import {
	Keyboard,
	Platform,
	Pressable,
	StyleSheet,
	TextInput,
	type TextInputInstance,
	type TextStyle,
	View,
} from "react-native";
import { interaction } from "@/ui/interaction";
import { BottomSheet } from "@/ui/overlays/BottomSheet";
import { Modal } from "@/ui/overlays/Modal";
import { SheetScrollView } from "@/ui/overlays/SheetScrollView";
import { MAX_TEXT_SCALE, Text } from "@/ui/Text";
import { colors, radii, space, typography, webTransition } from "@/ui/theme";
import { ColorChip, ColorOptions } from "../controls/ColorControls";
import { OptionSegments } from "../controls/OptionSegments";
import { PanelButton } from "../controls/PanelButton";
import {
	PanelSection,
	PropertyRow,
	PropertyRows,
} from "../controls/PropertyRow";
import { ShadowSegments } from "../controls/ShadowControls";
import { PixelSlider } from "../controls/SizeControls";
import type { EditorDocument } from "../document/document";
import {
	canFrameImage,
	hasImageStyle,
	type ImageFrameChrome,
	type ImageLayer,
	type ImageStyleEdit,
	imageBorderWidth,
	imageCornerRadius,
	imageShapeMask,
	MAX_IMAGE_CHROME_TITLE_LENGTH,
	maxImageBorderWidth,
	maxImageCornerRadius,
	normalizeImageFrameChrome,
} from "../layers/image/image";
import { setImageStyle } from "../layers/image/imageEdits";
import {
	IMAGE_SHAPE_MASK_LABELS,
	type ImageShapeMask,
	imageShapeMasks,
} from "../layers/image/shapeMask";
import { hasLayerShadow } from "../layers/shadow";
import { useStore } from "../store";
import { useColorTarget } from "../tools/editorContext";

function useSelectedImageFrame(
	layer: ImageLayer,
	onRestylePreview?: (document: EditorDocument | null) => void,
) {
	const { setImageStyle: commitAction } = useStore((state) => state.actions);
	const commit = useCallback(
		(patch: ImageStyleEdit) => {
			onRestylePreview?.(null);
			commitAction(layer.id, patch);
		},
		[commitAction, layer.id, onRestylePreview],
	);
	const preview = useCallback(
		(patch: ImageStyleEdit) => {
			if (!onRestylePreview) return;
			const document = useStore.getState().document;
			if (!document) return;
			onRestylePreview(setImageStyle(document, layer.id, patch));
		},
		[layer.id, onRestylePreview],
	);
	const endPreview = useCallback(
		() => onRestylePreview?.(null),
		[onRestylePreview],
	);
	useEffect(() => () => onRestylePreview?.(null), [onRestylePreview]);

	const reset = hasImageStyle(layer)
		? () =>
				commit({
					cornerRadius: 0,
					borderColor: null,
					shadow: null,
					chrome: null,
					shapeMask: null,
				})
		: undefined;

	return { commit, preview, endPreview, reset };
}

const WINDOW_OPTIONS = [
	{ title: "None" },
	{ title: "macOS" },
	{ title: "Browser" },
] as const;

const THEME_OPTIONS = [{ title: "Light" }, { title: "Dark" }] as const;

type ShapeMaskIconName = ComponentProps<typeof MaterialCommunityIcons>["name"];

const SHAPE_MASK_ICONS: Record<ImageShapeMask, ShapeMaskIconName> = {
	circle: "circle-outline",
	pill: "ellipse-outline",
	squircle: "square-rounded-outline",
	diamond: "rhombus-outline",
	hexagon: "hexagon-outline",
	star: "star-outline",
};

const SHAPE_MASK_OPTIONS: readonly {
	value: ImageShapeMask | null;
	label: string;
	icon: ShapeMaskIconName;
}[] = [
	{ value: null, label: "None", icon: "square-outline" },
	...imageShapeMasks.map((mask) => ({
		value: mask,
		label: IMAGE_SHAPE_MASK_LABELS[mask],
		icon: SHAPE_MASK_ICONS[mask],
	})),
];

function ShapeMaskPicker({
	value,
	tall = false,
	commit,
}: {
	value: ImageShapeMask | null;
	tall?: boolean;
	commit: (patch: ImageStyleEdit) => void;
}) {
	return (
		<View
			accessibilityRole="radiogroup"
			accessibilityLabel="Shape mask"
			style={styles.maskGrid}
		>
			{SHAPE_MASK_OPTIONS.map((option) => {
				const selected = option.value === value;
				return (
					<Pressable
						key={option.value ?? "none"}
						accessibilityRole="radio"
						accessibilityLabel={option.label}
						accessibilityState={{ checked: selected }}
						aria-checked={selected}
						onPress={() => {
							if (selected) return;
							commit({ shapeMask: option.value });
						}}
						style={(state) => {
							const { hovered, pressed } = interaction(state);
							return [
								styles.maskTile,
								tall && styles.maskTileTall,
								webTransition,
								selected ? styles.maskTileSelected : styles.maskTileUnselected,
								hovered && !selected && styles.maskTileHovered,
								pressed && styles.maskTilePressed,
							];
						}}
					>
						<MaterialCommunityIcons
							name={option.icon}
							size={16}
							color={colors.textPrimary}
						/>
						<Text numberOfLines={1} style={styles.maskLabel}>
							{option.label}
						</Text>
					</Pressable>
				);
			})}
		</View>
	);
}

// The field's own border shows focus instead of the browser's blue ring.
const fieldFocusStyle =
	Platform.OS === "web"
		? ({ outlineStyle: "none" } as unknown as TextStyle)
		: null;

function chromeTitleLabel(chrome: ImageFrameChrome): string {
	return chrome.style === "browser" ? "URL" : "Title";
}

function withChromeTitle(
	chrome: ImageFrameChrome,
	title: string,
): ImageFrameChrome {
	return {
		style: chrome.style,
		theme: chrome.theme,
		...(title ? { title } : {}),
	};
}

function WindowSegments({
	chrome,
	commit,
}: {
	chrome: ImageFrameChrome | null | undefined;
	commit: (patch: ImageStyleEdit) => void;
}) {
	const selected = !chrome ? 0 : chrome.style === "macos" ? 1 : 2;
	return (
		<OptionSegments
			label="Window"
			variant="track"
			stretch
			options={WINDOW_OPTIONS}
			selected={selected}
			onSelect={(index) => {
				if (index === 0) {
					if (chrome) commit({ chrome: null });
					return;
				}
				const style = index === 1 ? "macos" : "browser";
				if (chrome?.style === style) return;
				commit({
					chrome: {
						style,
						theme: chrome?.theme ?? "light",
						...(chrome?.title ? { title: chrome.title } : {}),
					},
				});
			}}
		/>
	);
}

function ThemeSegments({
	chrome,
	commit,
}: {
	chrome: ImageFrameChrome;
	commit: (patch: ImageStyleEdit) => void;
}) {
	const selected = chrome.theme === "light" ? 0 : 1;
	return (
		<OptionSegments
			label="Theme"
			variant="track"
			stretch
			options={THEME_OPTIONS}
			selected={selected}
			onSelect={(index) => {
				const theme = index === 0 ? "light" : "dark";
				if (chrome.theme === theme) return;
				commit({ chrome: { ...chrome, theme } });
			}}
		/>
	);
}

function ImageChromeTitleField({
	chrome,
	tall = false,
	commit,
}: {
	chrome: ImageFrameChrome;
	tall?: boolean;
	commit: (patch: ImageStyleEdit) => void;
}) {
	const isBrowser = chrome.style === "browser";
	const savedTitle = chrome.title ?? "";
	const [draft, setDraft] = useState<string | null>(null);
	const [focused, setFocused] = useState(false);
	const inputRef = useRef<TextInputInstance | null>(null);
	const draftRef = useRef<string | null>(null);
	const cancelled = useRef(false);
	const chromeRef = useRef(chrome);
	chromeRef.current = chrome;
	const commitRef = useRef(commit);
	commitRef.current = commit;

	// Commits an unblurred edit if the field unmounts without blurring.
	useEffect(() => {
		return () => {
			const typed = draftRef.current;
			draftRef.current = null;
			if (cancelled.current) return;
			if (typed === null) return;
			const current = chromeRef.current;
			const nextTitle =
				normalizeImageFrameChrome({ ...current, title: typed })?.title ?? "";
			if (nextTitle !== (current.title ?? "")) {
				commitRef.current({ chrome: withChromeTitle(current, nextTitle) });
			}
		};
	}, []);

	// Android's Back hides the keyboard but leaves the focus.
	useEffect(() => {
		if (!focused || Platform.OS === "web") return;
		const hidden = Keyboard.addListener("keyboardDidHide", () =>
			inputRef.current?.blur(),
		);
		return () => hidden.remove();
	}, [focused]);

	const finish = () => {
		const typed = draftRef.current;
		draftRef.current = null;
		setDraft(null);
		setFocused(false);
		if (cancelled.current) {
			cancelled.current = false;
			return;
		}
		if (typed === null) return;
		const current = chromeRef.current;
		const nextTitle =
			normalizeImageFrameChrome({ ...current, title: typed })?.title ?? "";
		if (nextTitle !== (current.title ?? "")) {
			commitRef.current({ chrome: withChromeTitle(current, nextTitle) });
		}
	};

	return (
		<TextInput
			ref={inputRef}
			maxFontSizeMultiplier={MAX_TEXT_SCALE}
			value={draft ?? savedTitle}
			hitSlop={8}
			placeholder={isBrowser ? "example.com" : "Window title"}
			placeholderTextColor={colors.textTertiary}
			onFocus={() => {
				setFocused(true);
				draftRef.current = savedTitle;
				setDraft(savedTitle);
				if (Platform.OS !== "web") {
					inputRef.current?.setSelection(0, savedTitle.length);
				} else {
					(
						inputRef.current as unknown as HTMLInputElement | null
					)?.setSelectionRange?.(0, savedTitle.length);
				}
			}}
			onChangeText={(next) => {
				draftRef.current = next;
				setDraft(next);
			}}
			onSubmitEditing={() => inputRef.current?.blur()}
			onBlur={finish}
			onKeyPress={(event) => {
				if (event.nativeEvent.key !== "Escape") return;
				cancelled.current = true;
				inputRef.current?.blur();
			}}
			selectTextOnFocus
			maxLength={MAX_IMAGE_CHROME_TITLE_LENGTH}
			returnKeyType="done"
			autoCapitalize={isBrowser ? "none" : "sentences"}
			autoCorrect={false}
			accessibilityLabel={isBrowser ? "Browser URL" : "Window title"}
			style={[
				styles.chromeField,
				tall && styles.chromeFieldTall,
				focused && styles.chromeFieldFocused,
				fieldFocusStyle,
			]}
		/>
	);
}

function ImageCornerRadiusSlider({
	layer,
	showNumeric,
	commit,
	preview,
	endPreview,
}: {
	layer: ImageLayer;
	showNumeric: boolean;
	commit: (patch: ImageStyleEdit) => void;
	preview: (patch: ImageStyleEdit) => void;
	endPreview: () => void;
}) {
	const max = Math.max(1, Math.round(maxImageCornerRadius(layer)));
	const saved = Math.min(max, Math.round(imageCornerRadius(layer)));
	return (
		<PixelSlider
			label="Corner radius"
			value={saved}
			min={0}
			max={max}
			step={Math.max(1, Math.round(max * 0.04))}
			numeric={
				showNumeric ? { accessibilityLabel: "Corner radius in pixels" } : false
			}
			onPreview={(cornerRadius) => preview({ cornerRadius })}
			onEndPreview={endPreview}
			onCommit={(cornerRadius) => commit({ cornerRadius })}
		/>
	);
}

function ImageBorderWidthSlider({
	layer,
	showNumeric,
	commit,
	preview,
	endPreview,
}: {
	layer: ImageLayer;
	showNumeric: boolean;
	commit: (patch: ImageStyleEdit) => void;
	preview: (patch: ImageStyleEdit) => void;
	endPreview: () => void;
}) {
	const max = Math.max(1, maxImageBorderWidth(layer));
	const saved = Math.min(max, Math.max(1, Math.round(imageBorderWidth(layer))));
	return (
		<PixelSlider
			label="Border width"
			value={saved}
			min={1}
			max={max}
			step={Math.max(1, Math.round(max * 0.05))}
			numeric={
				showNumeric ? { accessibilityLabel: "Border width in pixels" } : false
			}
			thumbColor={layer.borderColor ?? colors.textPrimary}
			onPreview={(borderWidth) => preview({ borderWidth })}
			onEndPreview={endPreview}
			onCommit={(borderWidth) => commit({ borderWidth })}
		/>
	);
}

type FrameVariant = "panel" | "sheet";

function FrameField({
	label,
	variant,
	stacked = true,
	children,
}: {
	label: string;
	variant: FrameVariant;
	stacked?: boolean;
	children: ReactNode;
}) {
	if (variant === "panel") {
		return (
			<PropertyRow label={label} stacked={stacked}>
				{children}
			</PropertyRow>
		);
	}
	return (
		<View style={styles.section}>
			<Text style={styles.sectionLabel}>{label}</Text>
			{children}
		</View>
	);
}

function FrameColorField({
	variant,
	label,
	chipLabel = label,
	value,
	noneLabel,
	customColor,
	onPick,
	onPickCustom,
	onPreview,
	onEndPreview,
	onEyedropper,
	onClose,
}: {
	variant: FrameVariant;
	label: string;
	chipLabel?: string;
	value: string | null;
	noneLabel?: string;
	customColor: string | null;
	onPick: (color: string | null) => void;
	onPickCustom: (color: string) => void;
	onPreview: (color: string) => void;
	onEndPreview: () => void;
	onEyedropper: () => void;
	onClose?: () => void;
}) {
	return (
		<FrameField label={label} variant={variant} stacked={false}>
			{variant === "panel" ? (
				<ColorChip
					label={chipLabel}
					value={value}
					noneLabel={noneLabel}
					customColor={customColor}
					onPick={onPick}
					onPickCustom={onPickCustom}
					onPreview={onPreview}
					onEndPreview={onEndPreview}
					onEyedropper={onEyedropper}
				/>
			) : (
				<ColorOptions
					value={value}
					noneLabel={noneLabel}
					customColor={customColor}
					onPick={onPick}
					onPickCustom={onPickCustom}
					onPreview={onPreview}
					onEndPreview={onEndPreview}
					onEyedropper={() => {
						onClose?.();
						onEyedropper();
					}}
				/>
			)}
		</FrameField>
	);
}

function ImageFrameFields({
	layer,
	variant,
	commit,
	preview,
	endPreview,
	reset,
	onClose,
}: {
	layer: ImageLayer;
	variant: FrameVariant;
	commit: (patch: ImageStyleEdit) => void;
	preview: (patch: ImageStyleEdit) => void;
	endPreview: () => void;
	reset?: () => void;
	onClose?: () => void;
}) {
	const frameable = canFrameImage(layer);
	const shapeMask = imageShapeMask(layer);
	const shadow = hasLayerShadow(layer.shadow) ? layer.shadow : null;
	const borderColor = useColorTarget((color) => commit({ borderColor: color }));
	const shadowColor = useColorTarget((color) => {
		if (!shadow) return;
		commit({ shadow: { ...shadow, color } });
	});

	const fields = (
		<>
			{frameable && (
				<>
					{shapeMask === null && (
						<FrameField label="Corner radius" variant={variant}>
							<ImageCornerRadiusSlider
								layer={layer}
								showNumeric={variant === "panel"}
								commit={commit}
								preview={preview}
								endPreview={endPreview}
							/>
						</FrameField>
					)}
					<FrameField label="Mask" variant={variant}>
						<ShapeMaskPicker
							value={shapeMask}
							tall={variant === "sheet"}
							commit={commit}
						/>
					</FrameField>
					<FrameColorField
						variant={variant}
						label="Border"
						chipLabel="Border color"
						value={layer.borderColor ?? null}
						noneLabel="No border"
						customColor={borderColor.customColor}
						onPick={(color) => commit({ borderColor: color })}
						onPickCustom={borderColor.onPickCustom}
						onPreview={(color) => preview({ borderColor: color })}
						onEndPreview={endPreview}
						onEyedropper={borderColor.onEyedropper}
						onClose={onClose}
					/>
					{layer.borderColor && (
						<FrameField label="Border width" variant={variant}>
							<ImageBorderWidthSlider
								layer={layer}
								showNumeric={variant === "panel"}
								commit={commit}
								preview={preview}
								endPreview={endPreview}
							/>
						</FrameField>
					)}
					<FrameField label="Window" variant={variant}>
						<WindowSegments chrome={layer.chrome} commit={commit} />
					</FrameField>
					{layer.chrome && (
						<>
							<FrameField label="Theme" variant={variant}>
								<ThemeSegments chrome={layer.chrome} commit={commit} />
							</FrameField>
							<FrameField
								label={chromeTitleLabel(layer.chrome)}
								variant={variant}
							>
								<ImageChromeTitleField
									key={layer.id}
									chrome={layer.chrome}
									tall={variant === "sheet"}
									commit={commit}
								/>
							</FrameField>
						</>
					)}
				</>
			)}
			<FrameField label="Shadow" variant={variant}>
				<ShadowSegments
					value={shadow}
					onChange={(next) => commit({ shadow: next })}
				/>
			</FrameField>
			{shadow && (
				<FrameColorField
					variant={variant}
					label="Shadow color"
					value={shadow.color}
					customColor={shadowColor.customColor}
					onPick={(color) => {
						if (color) commit({ shadow: { ...shadow, color } });
					}}
					onPickCustom={shadowColor.onPickCustom}
					onPreview={(color) => preview({ shadow: { ...shadow, color } })}
					onEndPreview={endPreview}
					onEyedropper={shadowColor.onEyedropper}
					onClose={onClose}
				/>
			)}
		</>
	);

	if (variant === "sheet") {
		return (
			<View style={styles.sheetSections}>
				{fields}
				{reset && (
					<View style={styles.resetRow}>
						<PanelButton
							icon="restore"
							label="Reset frame"
							text="Reset frame"
							onPress={reset}
						/>
					</View>
				)}
			</View>
		);
	}
	return <PropertyRows>{fields}</PropertyRows>;
}

export function ImageFramePropertySection({
	layer,
	onRestylePreview,
}: {
	layer: ImageLayer;
	onRestylePreview?: (document: EditorDocument | null) => void;
}) {
	const { commit, preview, endPreview, reset } = useSelectedImageFrame(
		layer,
		onRestylePreview,
	);

	return (
		<PanelSection title="Frame" onReset={reset}>
			<ImageFrameFields
				layer={layer}
				variant="panel"
				commit={commit}
				preview={preview}
				endPreview={endPreview}
			/>
		</PanelSection>
	);
}

export function ImageFrameSheetContent({
	layer,
	onRestylePreview,
	onClose,
}: {
	layer: ImageLayer;
	onRestylePreview?: (document: EditorDocument | null) => void;
	onClose: () => void;
}) {
	const { commit, preview, endPreview, reset } = useSelectedImageFrame(
		layer,
		onRestylePreview,
	);

	return (
		<ImageFrameFields
			layer={layer}
			variant="sheet"
			commit={commit}
			preview={preview}
			endPreview={endPreview}
			reset={reset}
			onClose={onClose}
		/>
	);
}

/** Phone modal `BottomSheet` hosting `ImageFrameSheetContent`; works on locked base photos too. */
export function ImageFrameSheetModal({
	layer,
	open,
	onClose,
	onRestylePreview,
}: {
	layer: ImageLayer;
	open: boolean;
	onClose: () => void;
	onRestylePreview?: (document: EditorDocument | null) => void;
}) {
	return (
		<Modal
			transparent
			visible={open}
			animationType="none"
			onRequestClose={onClose}
			statusBarTranslucent
			supportedOrientations={["portrait", "landscape"]}
		>
			<View style={styles.sheetHost}>
				<Pressable
					style={[StyleSheet.absoluteFill, styles.sheetScrim]}
					focusable={false}
					accessible={false}
					onPress={onClose}
				/>
				{open && (
					<View accessibilityViewIsModal style={styles.sheetColumn}>
						<BottomSheet
							title="Frame"
							closeLabel="Close frame"
							onClose={onClose}
						>
							<SheetScrollView contentContainerStyle={styles.sheetBody}>
								<ImageFrameSheetContent
									layer={layer}
									onRestylePreview={onRestylePreview}
									onClose={onClose}
								/>
							</SheetScrollView>
						</BottomSheet>
					</View>
				)}
			</View>
		</Modal>
	);
}

const styles = StyleSheet.create({
	sheetHost: {
		flex: 1,
		justifyContent: "flex-end",
	},
	sheetScrim: {
		backgroundColor: colors.sheetScrim,
	},
	sheetColumn: {
		maxHeight: "75%",
	},
	sheetBody: {
		paddingTop: space.sm,
		paddingBottom: space.md,
	},
	sheetSections: {
		paddingHorizontal: space.md,
		gap: space.md,
	},
	section: {
		gap: space.xs,
	},
	sectionLabel: {
		...typography.caption,
		color: colors.textSecondary,
	},
	resetRow: {
		flexDirection: "row",
		paddingTop: space.xxs,
	},
	chromeField: {
		...typography.labelStrong,
		color: colors.textPrimary,
		height: 30,
		paddingHorizontal: 8,
		// Android pads a TextInput vertically, which cuts the text at this height.
		paddingVertical: 0,
		borderRadius: radii.small,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: "transparent",
		backgroundColor: colors.field,
	},
	chromeFieldTall: {
		height: 36,
	},
	chromeFieldFocused: {
		borderWidth: 2,
		borderColor: colors.textPrimary,
		paddingHorizontal: 7,
	},
	maskGrid: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: space.xs,
	},
	maskTile: {
		minHeight: 36,
		flexDirection: "row",
		alignItems: "center",
		gap: space.xxs,
		paddingHorizontal: space.xs,
		borderRadius: radii.small,
		borderCurve: "continuous",
	},
	maskTileTall: {
		minHeight: 44,
	},
	maskTileUnselected: {
		backgroundColor: colors.controlFill,
	},
	maskTileSelected: {
		backgroundColor: colors.selectedFill,
	},
	maskTileHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	maskTilePressed: {
		backgroundColor: colors.pressedOverlay,
	},
	maskLabel: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
});
