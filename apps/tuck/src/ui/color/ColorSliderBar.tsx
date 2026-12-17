import type { ComponentProps } from "react";
import { type StyleProp, StyleSheet, type ViewStyle } from "react-native";
import { Slider } from "../controls/Slider";
import { colors, compactControls, thumbShadow } from "../theme";

const BAR_HEIGHT = compactControls ? 14 : 18;
const THUMB = compactControls ? 18 : 22;

type ColorSliderBarProps = Omit<
	ComponentProps<typeof Slider>,
	"trackStyle" | "thumbStyle" | "thumbSize" | "children"
> & {
	thumbColor: string;
	background: StyleProp<ViewStyle>;
};

/** A slider over a color's gradient, its thumb filled with the color picked. */
export function ColorSliderBar({
	thumbColor,
	background,
	...props
}: ColorSliderBarProps) {
	return (
		<Slider
			{...props}
			trackStyle={[styles.bar, background]}
			thumbStyle={[colorThumbStyles.thumb, { backgroundColor: thumbColor }]}
			thumbSize={THUMB}
		/>
	);
}

export const colorThumbStyles = StyleSheet.create({
	thumb: {
		position: "absolute",
		width: THUMB,
		height: THUMB,
		marginLeft: -THUMB / 2,
		marginTop: -THUMB / 2,
		borderRadius: THUMB / 2,
		borderWidth: 2,
		borderColor: colors.surface,
		boxShadow: thumbShadow,
	},
});

const styles = StyleSheet.create({
	// No flex here: in a column sized by its content (the text panel's
	// sliders), flex collapses a bar to zero height.
	bar: {
		height: BAR_HEIGHT,
		borderRadius: BAR_HEIGHT / 2,
	},
});
