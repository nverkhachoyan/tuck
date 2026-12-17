import type { ComponentProps } from "react";
import { StyleSheet } from "react-native";
import { Chip } from "@/ui/controls/Chip";
import { FadeRow, MeasuredItem } from "@/ui/controls/FadeRow";
import { Text } from "@/ui/Text";
import { colors } from "@/ui/theme";
import {
	TEXT_FONT_FAMILIES,
	TEXT_FONT_LABELS,
	type TextAlign,
	type TextFont,
	textFonts,
} from "../layers/text/text";
import { BarChip } from "./BarControls";

const TARGET = 44;
const PADDING = 16;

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
	value: TextFont;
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
					<MeasuredItem key={font}>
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
								style={[
									styles.fontLabel,
									{ fontFamily: TEXT_FONT_FAMILIES[font] },
								]}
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

export function FontChip({
	font,
	onPick,
	restoreFocus,
	placement,
}: {
	font: TextFont;
	onPick: (font: TextFont) => void;
	restoreFocus?: () => void;
	placement?: ComponentProps<typeof BarChip>["placement"];
}) {
	return (
		<BarChip
			label={TEXT_FONT_LABELS[font]}
			icon="format-font"
			text={TEXT_FONT_LABELS[font]}
			textStyle={{ fontFamily: TEXT_FONT_FAMILIES[font] }}
			restoreFocus={restoreFocus}
			placement={placement}
		>
			{(close) => (
				<FontPicker
					value={font}
					onPick={(picked) => {
						onPick(picked);
						close();
					}}
				/>
			)}
		</BarChip>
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
		gap: 8,
		paddingHorizontal: PADDING,
	},
	fontsInline: {
		gap: 8,
	},
	fontChip: {
		height: 34,
	},
	fontLabel: {
		fontSize: 16,
		color: colors.textPrimary,
	},
});
