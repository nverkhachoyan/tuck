import {
	Fragment,
	type ReactNode,
	useCallback,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	Platform,
	Pressable,
	type StyleProp,
	StyleSheet,
	Text,
	type TextStyle,
	View,
	type ViewStyle,
} from "react-native";
import type { TextPoint } from "./caretLayout.ts";
import {
	type ClipboardAdapter,
	computeEditMenuPosition,
	EDIT_MENU_EDGE_MARGIN,
	EDIT_MENU_HEIGHT,
	type EditMenuActionId,
	runClipboardCopy,
	runClipboardCut,
	runClipboardPaste,
} from "./editMenuLogic.ts";
import { clampSelection, type TextSelection } from "./selection.ts";

export type { ClipboardAdapter, EditMenuActionId };

export type EditMenuAction = {
	id: EditMenuActionId;
	label: string;
	onPress: () => void | Promise<void>;
};

export type EditMenuTheme = {
	backgroundColor?: string;
	borderColor?: string;
	textColor?: string;
	pressedColor?: string;
	dividerColor?: string;
	radius?: number;
};

export type UseEditMenuOptions = {
	value: string;
	selection: TextSelection;
	editable?: boolean;
	multiline?: boolean;
	maxLength?: number;
	clipboard?: ClipboardAdapter;
	onChangeText: (text: string) => void;
	onSelect: (selection: TextSelection) => void;
	/**
	 * Atomic edit+selection handler (e.g. `HiddenTextInputHandle.applyEdit`) so
	 * selection syncs after React commits `value` to the underlying input.
	 */
	onApplyEdit?: (text: string, selection: TextSelection) => void;
	onAction?: (action: EditMenuActionId) => void;
};

const webClipboard: ClipboardAdapter | undefined =
	Platform.OS === "web" &&
	typeof navigator !== "undefined" &&
	typeof navigator.clipboard !== "undefined"
		? {
				readText: () => navigator.clipboard.readText(),
				// Let denials reject so `cut` does not delete text without copying it.
				writeText: async (text) => {
					await navigator.clipboard.writeText(text);
					return true;
				},
			}
		: undefined;

/**
 * Pure Cut / Copy / Paste / Select All actions for canvas text editing, backed
 * by a pluggable `ClipboardAdapter` (defaults to `navigator.clipboard` on web).
 */
export function useEditMenu({
	value,
	selection,
	editable = true,
	multiline = true,
	maxLength,
	clipboard = webClipboard,
	onChangeText,
	onSelect,
	onApplyEdit,
	onAction,
}: UseEditMenuOptions) {
	const range = clampSelection(selection, value);
	const hasSelection = range.start !== range.end;

	const latest = useRef({
		value,
		selection,
		editable,
		multiline,
		maxLength,
		clipboard,
		onChangeText,
		onSelect,
		onApplyEdit,
		onAction,
	});
	useLayoutEffect(() => {
		latest.current = {
			value,
			selection,
			editable,
			multiline,
			maxLength,
			clipboard,
			onChangeText,
			onSelect,
			onApplyEdit,
			onAction,
		};
	});

	const getSnapshot = useCallback(() => {
		const cur = latest.current;
		return {
			value: cur.value,
			selection: cur.selection,
			editable: cur.editable,
			multiline: cur.multiline,
			maxLength: cur.maxLength,
		};
	}, []);

	const applyEdit = useCallback(
		(nextText: string, nextSelection: TextSelection) => {
			const cur = latest.current;
			if (cur.onApplyEdit) {
				cur.onApplyEdit(nextText, nextSelection);
			} else {
				cur.onChangeText(nextText);
				cur.onSelect(nextSelection);
			}
		},
		[],
	);

	const copy = useCallback(async () => {
		await runClipboardCopy(
			getSnapshot,
			latest.current.clipboard,
			latest.current.onAction,
		);
	}, [getSnapshot]);

	const cut = useCallback(async () => {
		await runClipboardCut(
			getSnapshot,
			latest.current.clipboard,
			applyEdit,
			latest.current.onAction,
		);
	}, [getSnapshot, applyEdit]);

	const paste = useCallback(async () => {
		await runClipboardPaste(
			getSnapshot,
			latest.current.clipboard,
			applyEdit,
			latest.current.onAction,
		);
	}, [getSnapshot, applyEdit]);

	const selectAll = useCallback(() => {
		const cur = latest.current;
		if (cur.value.length === 0) return;
		cur.onSelect({ start: 0, end: cur.value.length, direction: "forward" });
		cur.onAction?.("selectAll");
	}, []);

	const actions = useMemo<EditMenuAction[]>(() => {
		const list: EditMenuAction[] = [];
		if (editable && hasSelection && clipboard) {
			list.push({ id: "cut", label: "Cut", onPress: cut });
		}
		if (hasSelection && clipboard) {
			list.push({ id: "copy", label: "Copy", onPress: copy });
		}
		if (editable && clipboard) {
			list.push({ id: "paste", label: "Paste", onPress: paste });
		}
		if (
			value.length > 0 &&
			!(range.start === 0 && range.end === value.length)
		) {
			list.push({ id: "selectAll", label: "Select All", onPress: selectAll });
		}
		return list;
	}, [
		editable,
		hasSelection,
		clipboard,
		cut,
		copy,
		paste,
		value.length,
		range.start,
		range.end,
		selectAll,
	]);

	return { actions, cut, copy, paste, selectAll };
}

export type EditMenuRenderProps = {
	actions: readonly EditMenuAction[];
	placement: "above" | "below";
};

export type EditMenuProps = {
	actions: readonly EditMenuAction[];
	/** Anchor point (top-center of the selection) in the overlay container's coordinates. */
	anchor: TextPoint;
	/** Optional alternate anchor below the selection when the top edge is too tight. */
	belowAnchor?: TextPoint;
	/** Bounds of the container so the menu stays onscreen. */
	containerSize?: { width: number; height: number };
	/** Safe vertical margin from the top edge (default `8`). */
	topInset?: number;
	/** Safe horizontal margin from the left edge (default `8`). */
	leftInset?: number;
	/** Gap between anchor and menu pill (default `12`). */
	offset?: number;
	theme?: EditMenuTheme;
	/** Custom menu renderer replacing the default pill while keeping positioning and web focus retention. */
	renderMenu?: (props: EditMenuRenderProps) => ReactNode;
	style?: StyleProp<ViewStyle>;
	labelStyle?: StyleProp<TextStyle>;
};

const DEFAULT_THEME: Required<EditMenuTheme> = {
	backgroundColor: "#1C1C1E",
	borderColor: "rgba(255, 255, 255, 0.14)",
	textColor: "#FFFFFF",
	pressedColor: "rgba(255, 255, 255, 0.14)",
	dividerColor: "rgba(255, 255, 255, 0.16)",
	radius: 10,
};

/**
 * Floating Cut / Copy / Paste / Select All pill anchored above (or below) the
 * current text selection. Does not steal keyboard focus on web.
 */
export function EditMenu({
	actions,
	anchor,
	belowAnchor,
	containerSize,
	topInset = EDIT_MENU_EDGE_MARGIN,
	leftInset = EDIT_MENU_EDGE_MARGIN,
	offset = 12,
	theme,
	renderMenu,
	style,
	labelStyle,
}: EditMenuProps) {
	const [menuWidth, setMenuWidth] = useState(0);
	const colors = { ...DEFAULT_THEME, ...theme };
	if (actions.length === 0) return null;

	const { top, left, placeBelow } = computeEditMenuPosition({
		anchor,
		belowAnchor,
		menuWidth,
		containerSize,
		topInset,
		leftInset,
		offset,
	});

	// Prevent mouse/touch taps from blurring the hidden input on web.
	const webKeepFocus =
		Platform.OS === "web"
			? {
					onMouseDown: (e: { preventDefault: () => void }) =>
						e.preventDefault(),
					onPointerDown: (e: { preventDefault: () => void }) =>
						e.preventDefault(),
				}
			: undefined;

	if (renderMenu) {
		return (
			<View
				{...webKeepFocus}
				accessibilityRole="menu"
				onLayout={(event) => {
					const w = event.nativeEvent.layout.width;
					if (w > 0 && w !== menuWidth) setMenuWidth(w);
				}}
				style={[
					styles.customContainer,
					{ top, left, opacity: menuWidth > 0 ? 1 : 0 },
					style,
				]}
			>
				{renderMenu({
					actions,
					placement: placeBelow ? "below" : "above",
				})}
			</View>
		);
	}

	return (
		<View
			{...webKeepFocus}
			accessibilityRole="menu"
			onLayout={(event) => {
				const w = event.nativeEvent.layout.width;
				if (w > 0 && w !== menuWidth) setMenuWidth(w);
			}}
			style={[
				styles.menu,
				{
					top,
					left,
					opacity: menuWidth > 0 ? 1 : 0,
					backgroundColor: colors.backgroundColor,
					borderColor: colors.borderColor,
					borderRadius: colors.radius,
				},
				style,
			]}
		>
			{actions.map((action, index) => (
				<Fragment key={action.id}>
					{index > 0 && (
						<View
							style={[styles.divider, { backgroundColor: colors.dividerColor }]}
						/>
					)}
					<Pressable
						accessibilityRole="menuitem"
						accessibilityLabel={action.label}
						{...(Platform.OS === "web" ? { tabIndex: -1 } : undefined)}
						onPress={() => {
							Promise.resolve(action.onPress()).catch(() => {});
						}}
						style={({ pressed }) => [
							styles.button,
							pressed && { backgroundColor: colors.pressedColor },
						]}
					>
						<Text
							style={[styles.label, { color: colors.textColor }, labelStyle]}
						>
							{action.label}
						</Text>
					</Pressable>
				</Fragment>
			))}
		</View>
	);
}

const styles = StyleSheet.create({
	customContainer: {
		position: "absolute",
	},
	menu: {
		position: "absolute",
		flexDirection: "row",
		alignItems: "center",
		height: EDIT_MENU_HEIGHT,
		borderWidth: StyleSheet.hairlineWidth,
		overflow: "hidden",
		...Platform.select({
			ios: {
				shadowColor: "#000000",
				shadowOpacity: 0.22,
				shadowRadius: 10,
				shadowOffset: { width: 0, height: 4 },
			},
			android: { elevation: 6 },
			web: {
				boxShadow: "0 4px 16px rgba(0, 0, 0, 0.22)",
			} as unknown as ViewStyle,
		}),
	},
	divider: {
		width: StyleSheet.hairlineWidth,
		height: 18,
	},
	button: {
		height: "100%",
		paddingHorizontal: 12,
		justifyContent: "center",
		alignItems: "center",
	},
	label: {
		fontSize: 13,
		fontWeight: "600",
	},
});
