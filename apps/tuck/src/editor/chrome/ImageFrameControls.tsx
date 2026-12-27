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
import { handleEscapeKeyPress } from "@/ui/interaction";
import { BottomSheet } from "@/ui/overlays/BottomSheet";
import { Modal } from "@/ui/overlays/Modal";
import { SheetScrollView } from "@/ui/overlays/SheetScrollView";
import { MAX_TEXT_SCALE, Text } from "@/ui/Text";
import { colors, radii, space, typography } from "@/ui/theme";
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
import { type EditorDocument, findLayer } from "../document/document";
import { canvasPixelRange, frameScale } from "../layers/image/frameUnits";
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
import { FrameTile } from "./FrameTile";
import { WindowPicker } from "./WindowPicker";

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
	const commitChromeTitle = useCallback(
		(title: string) => {
			const document = useStore.getState().document;
			const current = document && findLayer(document, layer.id);
			// Removing the window closes its title field, whose unsaved title mustn't
			// bring the window back.
			if (current?.type !== "image" || !current.chrome) return;
			// Naming the mask too, or the window in this edit would remove it.
			commit({
				chrome: { ...current.chrome, title },
				shapeMask: current.shapeMask,
			});
		},
		[commit, layer.id],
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

	return { commit, commitChromeTitle, preview, endPreview, reset };
}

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
			{SHAPE_MASK_OPTIONS.map((option) => (
				<FrameTile
					key={option.value ?? "none"}
					label={option.label}
					selected={option.value === value}
					onSelect={() => commit({ shapeMask: option.value })}
					style={[styles.maskTile, tall && styles.maskTileTall]}
				>
					<MaterialCommunityIcons
						name={option.icon}
						size={16}
						color={colors.textPrimary}
					/>
					<Text numberOfLines={1} style={styles.maskLabel}>
						{option.label}
					</Text>
				</FrameTile>
			))}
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
	onCommit,
}: {
	chrome: ImageFrameChrome;
	tall?: boolean;
	onCommit: (title: string) => void;
}) {
	const isBrowser = chrome.style === "browser";
	const savedTitle = chrome.title ?? "";
	const [draft, setDraft] = useState<string | null>(null);
	const [focused, setFocused] = useState(false);
	const inputRef = useRef<TextInputInstance | null>(null);
	const draftRef = useRef<string | null>(null);
	const cancelled = useRef(false);
	const onCommitRef = useRef(onCommit);
	onCommitRef.current = onCommit;

	// Commits an unblurred edit if the field unmounts without blurring.
	useEffect(() => {
		return () => {
			const typed = draftRef.current;
			draftRef.current = null;
			if (cancelled.current || typed === null) return;
			onCommitRef.current(typed);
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
		if (typed !== null) onCommit(typed);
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
				handleEscapeKeyPress(event, () => {
					cancelled.current = true;
					inputRef.current?.blur();
				});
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
	const { max, toShown, toStored } = canvasPixelRange(
		maxImageCornerRadius(layer),
		frameScale(layer.transform),
	);
	return (
		<PixelSlider
			label="Corner radius"
			value={toShown(imageCornerRadius(layer))}
			min={0}
			max={max}
			step={Math.max(1, Math.round(max * 0.04))}
			numeric={
				showNumeric ? { accessibilityLabel: "Corner radius in pixels" } : false
			}
			onPreview={(shown) => preview({ cornerRadius: toStored(shown) })}
			onEndPreview={endPreview}
			onCommit={(shown) => commit({ cornerRadius: toStored(shown) })}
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
	const { max, toShown, toStored } = canvasPixelRange(
		maxImageBorderWidth(layer),
		frameScale(layer.transform),
	);
	return (
		<PixelSlider
			label="Border width"
			value={Math.max(1, toShown(imageBorderWidth(layer)))}
			min={1}
			max={max}
			step={Math.max(1, Math.round(max * 0.05))}
			numeric={
				showNumeric ? { accessibilityLabel: "Border width in pixels" } : false
			}
			thumbColor={layer.borderColor ?? colors.textPrimary}
			onPreview={(shown) => preview({ borderWidth: toStored(shown) })}
			onEndPreview={endPreview}
			onCommit={(shown) => commit({ borderWidth: toStored(shown) })}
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
	commitChromeTitle,
	preview,
	endPreview,
	reset,
	onClose,
}: {
	layer: ImageLayer;
	variant: FrameVariant;
	commit: (patch: ImageStyleEdit) => void;
	commitChromeTitle: (title: string) => void;
	preview: (patch: ImageStyleEdit) => void;
	endPreview: () => void;
	reset?: () => void;
	onClose?: () => void;
}) {
	const frameable = canFrameImage(layer);
	const shapeMask = imageShapeMask(layer);
	const chrome = shapeMask === null ? layer.chrome : null;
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
					<FrameField label="Window" variant={variant}>
						<WindowPicker
							chrome={layer.chrome}
							masked={shapeMask !== null}
							onPick={(picked) => {
								// None already shows as chosen under a mask, and tapping
								// it mustn't forget the window kept there.
								if (picked === null && shapeMask !== null) return;
								commit({ chrome: picked });
							}}
						/>
					</FrameField>
					{chrome && (
						<>
							<FrameField label="Theme" variant={variant}>
								<ThemeSegments chrome={chrome} commit={commit} />
							</FrameField>
							<FrameField label={chromeTitleLabel(chrome)} variant={variant}>
								<ImageChromeTitleField
									key={layer.id}
									chrome={chrome}
									tall={variant === "sheet"}
									onCommit={commitChromeTitle}
								/>
							</FrameField>
						</>
					)}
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
	const { commit, commitChromeTitle, preview, endPreview, reset } =
		useSelectedImageFrame(layer, onRestylePreview);

	return (
		<PanelSection title="Frame" onReset={reset}>
			<ImageFrameFields
				layer={layer}
				variant="panel"
				commit={commit}
				commitChromeTitle={commitChromeTitle}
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
	const { commit, commitChromeTitle, preview, endPreview, reset } =
		useSelectedImageFrame(layer, onRestylePreview);

	return (
		<ImageFrameFields
			layer={layer}
			variant="sheet"
			commit={commit}
			commitChromeTitle={commitChromeTitle}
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
		gap: space.xxs,
		paddingHorizontal: space.xs,
	},
	maskTileTall: {
		minHeight: 44,
	},
	maskLabel: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
});
