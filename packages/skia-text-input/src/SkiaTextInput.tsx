import {
	type Ref,
	useEffect,
	useImperativeHandle,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import {
	Platform,
	type StyleProp,
	StyleSheet,
	View,
	type ViewInstance,
	type ViewStyle,
} from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import type { DerivedValue } from "react-native-reanimated";
import {
	Canvas,
	Group,
	Paint,
	Picture,
	type SkPicture,
} from "react-native-skia";
import { Caret, type CaretProps } from "./Caret.tsx";
import { CompositionUnderline } from "./CompositionUnderline.tsx";
import type { TextPoint, TextRect } from "./caretLayout.ts";
import {
	EditMenu,
	type EditMenuProps,
	type EditMenuTheme,
} from "./EditMenu.tsx";
import {
	HiddenTextInput,
	type HiddenTextInputHandle,
} from "./HiddenTextInput.tsx";
import { SelectionHandles } from "./SelectionHandles.tsx";
import { SelectionHighlight } from "./SelectionHighlight.tsx";
import {
	type UseSkiaTextInputOptions,
	useSkiaTextInput,
} from "./useSkiaTextInput.ts";

export type SkiaTextInputHandle = HiddenTextInputHandle;

export type SkiaTextInputContentProps = {
	picture: SkPicture | null;
	isPlaceholder?: boolean;
	placeholderOpacity?: number;
	origin?: TextPoint;
	focused: boolean;
	caretRect: TextRect;
	selectionRects: readonly TextRect[];
	compositionRects?: readonly TextRect[];
	startHandleRect?: TextRect | null;
	endHandleRect?: TextRect | null;
	showHandles?: boolean;
	pixel?: DerivedValue<number> | number;
	caretColor?: string;
	caretHaloColor?: string;
	caretWidth?: CaretProps["width"];
	caretHalo?: CaretProps["halo"];
	caretBlinkMs?: CaretProps["blinkMs"];
	caretFadeMs?: CaretProps["fadeMs"];
	blinkResetKey?: string | number;
	selectionColor?: string;
	compositionColor?: string;
};

/**
 * Skia-only rendering subcomponent for embedding a Skia text field inside an
 * existing `<Canvas>` (with optional zoom/pan/rotation transforms around it).
 */
export function SkiaTextInputContent({
	picture,
	isPlaceholder = false,
	placeholderOpacity = 0.45,
	origin = { x: 0, y: 0 },
	focused,
	caretRect,
	selectionRects,
	compositionRects = [],
	startHandleRect = null,
	endHandleRect = null,
	showHandles = false,
	pixel = 1,
	caretColor,
	caretHaloColor,
	caretWidth,
	caretHalo,
	caretBlinkMs,
	caretFadeMs,
	blinkResetKey,
	selectionColor,
	compositionColor,
}: SkiaTextInputContentProps) {
	if (!picture) return null;
	const hasSelection = selectionRects.length > 0;
	return (
		<Group transform={[{ translateX: origin.x }, { translateY: origin.y }]}>
			{hasSelection && (
				<SelectionHighlight rects={selectionRects} color={selectionColor} />
			)}
			{isPlaceholder ? (
				<Group layer={<Paint opacity={placeholderOpacity} />}>
					<Picture picture={picture} />
				</Group>
			) : (
				<Picture picture={picture} />
			)}
			{compositionRects.length > 0 && (
				<CompositionUnderline
					rects={compositionRects}
					pixel={pixel}
					color={compositionColor ?? caretColor}
				/>
			)}
			{focused && !hasSelection && (
				<Caret
					rect={caretRect}
					pixel={pixel}
					color={caretColor}
					haloColor={caretHaloColor}
					width={caretWidth}
					halo={caretHalo}
					blinkMs={caretBlinkMs}
					fadeMs={caretFadeMs}
					blinkResetKey={blinkResetKey}
				/>
			)}
			{showHandles && startHandleRect && endHandleRect && (
				<SelectionHandles
					startRect={startHandleRect}
					endRect={endHandleRect}
					pixel={pixel}
					color={caretColor}
					haloColor={caretHaloColor}
				/>
			)}
		</Group>
	);
}

export type SkiaTextInputProps = Omit<UseSkiaTextInputOptions, "width"> & {
	ref?: Ref<SkiaTextInputHandle>;
	/** Explicit layout width; omit to measure from container `onLayout`. */
	width?: number;
	placeholderOpacity?: number;
	caretColor?: string;
	caretHaloColor?: string;
	caretWidth?: number;
	caretHalo?: number;
	caretBlinkMs?: number;
	caretFadeMs?: number;
	selectionColor?: string;
	compositionColor?: string;
	editMenuTheme?: EditMenuTheme;
	renderEditMenu?: EditMenuProps["renderMenu"];
	inputStyle?: StyleProp<ViewStyle>;
	style?: StyleProp<ViewStyle>;
};

/**
 * Turnkey, self-contained Skia text input component combining `HiddenTextInput`,
 * `GestureDetector`, `<Canvas colorSpace="srgb">`, `<SkiaTextInputContent>`,
 * and optional touch `EditMenu`.
 */
export function SkiaTextInput({
	ref,
	width: explicitWidth,
	origin = { x: 0, y: 0 },
	placeholderOpacity = 0.45,
	caretColor,
	caretHaloColor,
	caretWidth,
	caretHalo,
	caretBlinkMs,
	caretFadeMs,
	selectionColor,
	compositionColor,
	editMenuTheme,
	renderEditMenu,
	inputStyle,
	style,
	...options
}: SkiaTextInputProps) {
	const surfaceRef = useRef<ViewInstance>(null);
	const [boxSize, setBoxSize] = useState({
		width: explicitWidth ?? 0,
		height: 0,
	});
	// Defer layout until `onLayout` measures a real width to avoid a 1px-wide wrapping spike.
	const resolvedWidth =
		explicitWidth ??
		(boxSize.width > 0 ? Math.max(1, boxSize.width - origin.x * 2) : 0);

	const state = useSkiaTextInput({
		...options,
		width: resolvedWidth,
		origin,
	});

	const selectionRef = useRef(state.selection);
	useLayoutEffect(() => {
		selectionRef.current = state.selection;
	});

	// Keep the hidden `<textarea>` focused when clicking the canvas on web.
	useEffect(() => {
		if (Platform.OS !== "web") return;
		const node = surfaceRef.current as unknown as HTMLElement | null;
		const holdFocus = (event: MouseEvent) => event.preventDefault();
		node?.addEventListener("mousedown", holdFocus);
		return () => node?.removeEventListener("mousedown", holdFocus);
	}, []);

	useImperativeHandle(
		ref,
		() => ({
			focus: () => state.inputRef.current?.focus(),
			blur: () => state.inputRef.current?.blur(),
			select: (selection) => state.inputRef.current?.select(selection),
			selectAll: () => state.inputRef.current?.selectAll(),
			applyEdit: (text, selection) =>
				state.inputRef.current?.applyEdit(text, selection),
			isFocused: () => state.inputRef.current?.isFocused() ?? false,
			getSelection: () =>
				state.inputRef.current?.getSelection() ?? selectionRef.current,
		}),
		[state.inputRef],
	);

	// On web, Skia `<Canvas>` must mount only after `onLayout` has non-zero size.
	const canMountCanvas =
		state.picture !== null &&
		(Platform.OS !== "web" || (boxSize.width > 0 && boxSize.height > 0));
	const minHeight =
		state.height > 0 ? Math.ceil(state.height + origin.y * 2) : undefined;

	return (
		<View
			onLayout={(event) => {
				const { width, height } = event.nativeEvent.layout;
				if (width !== boxSize.width || height !== boxSize.height) {
					setBoxSize({ width, height });
				}
			}}
			style={[
				styles.container,
				minHeight !== undefined ? { minHeight } : undefined,
				Platform.OS === "web"
					? ({ cursor: state.cursor } as unknown as ViewStyle)
					: undefined,
				style,
			]}
		>
			<HiddenTextInput {...state.inputProps} style={inputStyle} />
			<GestureDetector gesture={state.gesture}>
				<View ref={surfaceRef} style={styles.surface}>
					{canMountCanvas && (
						<Canvas style={styles.canvas} colorSpace="srgb">
							<SkiaTextInputContent
								picture={state.picture}
								isPlaceholder={state.isPlaceholder}
								placeholderOpacity={placeholderOpacity}
								origin={origin}
								focused={state.focused}
								caretRect={state.caretRect}
								selectionRects={state.selectionRects}
								compositionRects={state.compositionRects}
								startHandleRect={state.startHandleRect}
								endHandleRect={state.endHandleRect}
								showHandles={state.showHandles}
								caretColor={caretColor}
								caretHaloColor={caretHaloColor}
								caretWidth={caretWidth}
								caretHalo={caretHalo}
								caretBlinkMs={caretBlinkMs}
								caretFadeMs={caretFadeMs}
								blinkResetKey={options.value}
								selectionColor={selectionColor}
								compositionColor={compositionColor}
							/>
						</Canvas>
					)}
				</View>
			</GestureDetector>
			{state.editMenu.visible && state.editMenu.anchor && (
				<EditMenu
					actions={state.editMenu.actions}
					anchor={state.editMenu.anchor}
					belowAnchor={state.editMenu.belowAnchor ?? undefined}
					containerSize={
						boxSize.width > 0 && boxSize.height > 0 ? boxSize : undefined
					}
					theme={editMenuTheme}
					renderMenu={renderEditMenu}
				/>
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	container: {
		position: "relative",
	},
	surface: {
		flex: 1,
	},
	canvas: {
		flex: 1,
	},
});
