import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { type ComponentProps, useEffect, useRef } from "react";
import {
	Platform,
	Pressable,
	ScrollView,
	StyleSheet,
	View,
	type ViewInstance,
} from "react-native";
import { Chip } from "@/ui/controls/Chip";
import { FadeRow, MeasuredItem } from "@/ui/controls/FadeRow";
import { interaction } from "@/ui/interaction";
import { Text } from "@/ui/Text";
import {
	colors,
	compactControls,
	radii,
	space,
	webTransition,
} from "@/ui/theme";
import {
	resolveTextFontWeight,
	supportsFontWeight,
	TEXT_FONT_LABELS,
	type TextAlign,
	type TextFont,
	type TextFontWeight,
	textFontFamily,
	textFonts,
} from "../layers/text/text";
import { BarButton, BarChip } from "./BarControls";

const TARGET = 44;
const PADDING = 16;
const MENU_ROW_HEIGHT = compactControls ? 32 : 36;

export const ALIGNS: TextAlign[] = ["left", "center", "right"];

export const NEXT_ALIGN: Record<TextAlign, TextAlign> = {
	left: "center",
	center: "right",
	right: "left",
};

export const ALIGN_ICONS = {
	left: "format-align-left",
	center: "format-align-center",
	right: "format-align-right",
} as const satisfies Record<TextAlign, string>;

export const ALIGN_NAMES: Record<TextAlign, string> = {
	left: "Left",
	center: "Center",
	right: "Right",
};

export function alignLabel(align: TextAlign) {
	return `Alignment: ${ALIGN_NAMES[align]}`;
}

export function FontPicker({
	value,
	onPick,
	bleed = true,
}: {
	value: TextFont | null;
	onPick: (font: TextFont) => void;
	bleed?: boolean;
}) {
	return (
		<FadeRow
			style={bleed ? styles.bleed : undefined}
			contentStyle={bleed ? styles.fonts : styles.fontsInline}
		>
			{textFonts.map((font) => {
				const selected = font === value;
				return (
					<MeasuredItem key={font} chosen={selected}>
						<Chip
							selected={selected}
							onPress={() => onPick(font)}
							accessibilityLabel={TEXT_FONT_LABELS[font]}
							// Half the gap between chips, so neighbors' targets meet.
							hitSlop={4}
							style={styles.target}
							frameStyle={styles.fontChip}
						>
							<Text
								numberOfLines={1}
								style={[styles.fontLabel, { fontFamily: textFontFamily(font) }]}
							>
								{TEXT_FONT_LABELS[font]}
							</Text>
						</Chip>
					</MeasuredItem>
				);
			})}
		</FadeRow>
	);
}

function FontMenu({
	value,
	keepFocus,
	onPick,
}: {
	value: TextFont | null;
	keepFocus: boolean;
	onPick: (font: TextFont) => void;
}) {
	const menuRef = useRef<ViewInstance>(null);
	useEffect(() => {
		if (Platform.OS !== "web" || !keepFocus) return;
		const node = menuRef.current as unknown as HTMLElement | null;
		const holdFocus = (event: MouseEvent) => event.preventDefault();
		node?.addEventListener("mousedown", holdFocus, true);
		return () => node?.removeEventListener("mousedown", holdFocus, true);
	}, [keepFocus]);
	return (
		<ScrollView
			style={styles.menuScroll}
			showsVerticalScrollIndicator={false}
			keyboardShouldPersistTaps="handled"
			bounces={false}
		>
			<View
				ref={menuRef}
				accessibilityRole="radiogroup"
				accessibilityLabel="Font"
				style={styles.menu}
			>
				{textFonts.map((item) => {
					const selected = item === value;
					return (
						<Pressable
							key={item}
							accessibilityRole="radio"
							accessibilityLabel={TEXT_FONT_LABELS[item]}
							accessibilityState={{ checked: selected }}
							aria-checked={selected}
							onPress={() => onPick(item)}
							style={(state) => {
								const { hovered, pressed } = interaction(state);
								return [
									styles.menuRow,
									webTransition,
									selected && styles.menuRowSelected,
									!selected && hovered && styles.menuRowHovered,
									pressed &&
										(selected
											? styles.menuRowSelectedPressed
											: styles.menuRowPressed),
								];
							}}
						>
							<Text
								numberOfLines={1}
								style={[styles.menuLabel, { fontFamily: textFontFamily(item) }]}
							>
								{TEXT_FONT_LABELS[item]}
							</Text>
							{selected ? (
								<MaterialCommunityIcons
									name="check"
									size={16}
									color={colors.textPrimary}
								/>
							) : (
								<View style={styles.checkSpacer} />
							)}
						</Pressable>
					);
				})}
			</View>
		</ScrollView>
	);
}

export function FontChip({
	font,
	fontWeight,
	showIcon = true,
	flexible = false,
	onPick,
	restoreFocus,
	placement,
}: {
	font: TextFont | null;
	fontWeight?: TextFontWeight;
	showIcon?: boolean;
	flexible?: boolean;
	onPick: (font: TextFont) => void;
	restoreFocus?: () => void;
	placement?: ComponentProps<typeof BarChip>["placement"];
}) {
	const title = font ? TEXT_FONT_LABELS[font] : "Mixed";
	return (
		<BarChip
			label={`Font: ${title}`}
			icon={showIcon ? "format-font" : undefined}
			text={title}
			textStyle={
				font
					? { fontFamily: textFontFamily(font, fontWeight) }
					: styles.mixedFontLabel
			}
			flexible={flexible}
			padding="compact"
			restoreFocus={restoreFocus}
			placement={placement}
		>
			{(close) => (
				<FontMenu
					value={font}
					keepFocus={Boolean(restoreFocus)}
					onPick={(picked) => {
						onPick(picked);
						close();
					}}
				/>
			)}
		</BarChip>
	);
}

export function BoldButton({
	font,
	fontWeight,
	onChange,
}: {
	font: TextFont;
	fontWeight?: TextFontWeight;
	onChange: (fontWeight: TextFontWeight | undefined) => void;
}) {
	const canToggle = supportsFontWeight(font);
	const isBold = resolveTextFontWeight(font, fontWeight) === "bold";
	return (
		<BarButton
			label="Bold"
			icon="format-bold"
			iconOnly
			checked={isBold}
			spotlight={canToggle && isBold}
			disabled={!canToggle}
			onPress={() => onChange(isBold ? undefined : "bold")}
		/>
	);
}

const styles = StyleSheet.create({
	target: {
		height: TARGET,
		borderRadius: TARGET / 2,
		justifyContent: "center",
	},
	bleed: {
		marginHorizontal: -PADDING,
	},
	fonts: {
		gap: space.xs,
		paddingHorizontal: PADDING,
	},
	fontsInline: {
		gap: space.xs,
	},
	fontChip: {
		height: 34,
	},
	fontLabel: {
		fontSize: 16,
		color: colors.textPrimary,
	},
	menuScroll: {
		maxHeight: 320,
	},
	menu: {
		minWidth: 196,
		gap: 2,
	},
	menuRow: {
		height: MENU_ROW_HEIGHT,
		paddingHorizontal: space.sm,
		borderRadius: radii.small,
		borderCurve: "continuous",
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.sm,
	},
	menuRowSelected: {
		backgroundColor: colors.selectedFill,
	},
	menuRowSelectedPressed: {
		backgroundColor: colors.controlFillPressed,
	},
	menuRowHovered: {
		backgroundColor: colors.hoverOverlay,
	},
	menuRowPressed: {
		backgroundColor: colors.pressedOverlay,
	},
	menuLabel: {
		fontSize: 15,
		color: colors.textPrimary,
	},
	checkSpacer: {
		width: 16,
		height: 16,
	},
	mixedFontLabel: {
		color: colors.textSecondary,
	},
});
