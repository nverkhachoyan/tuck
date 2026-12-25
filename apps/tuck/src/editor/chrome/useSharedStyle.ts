import { layerBounds } from "../canvas/selection/layerBounds";
import {
	changeSharedEffect,
	type RedactLook,
	useRedactLook,
	withEffect,
} from "../controls/redactLook";
import { type Layer, sharedStyle } from "../layers/layer";
import type { TextAlign, TextFont } from "../layers/text/text";
import { useStore } from "../store";
import { useColorTarget } from "../tools/editorContext";

// A null `value` is a mix, with none chosen.
export type SharedStyle = {
	color?: {
		value: string | null;
		customColor: string | null;
		onPick: (color: string) => void;
		onPickCustom: (color: string) => void;
		onEyedropper: () => void;
	};
	effect?: {
		value: RedactLook | null;
		onPick: (change: Partial<RedactLook>) => void;
	};
	// `value` is a quick pick's index.
	width?: { value: number | null; onPick: (index: number) => void };
	font?: { value: TextFont | null; onPick: (font: TextFont) => void };
	align?: { value: TextAlign | null; onPick: (align: TextAlign) => void };
};

/** The style `layers` share, each part left out when none of them has it. */
export function useSharedStyle(layers: readonly Layer[]): SharedStyle {
	const { restyleSelectedLayers } = useStore((state) => state.actions);
	const width = useStore((state) => state.document?.width ?? 1);
	const height = useStore((state) => state.document?.height ?? 1);
	const size = { width, height };
	const style = sharedStyle(layers, size);
	const { look } = useRedactLook();
	const shownLook = style.effect ? withEffect(look, style.effect, size) : null;
	const colorTarget = useColorTarget((color) =>
		restyleSelectedLayers({ color }, layerBounds),
	);
	return {
		color:
			style.color === undefined
				? undefined
				: {
						...colorTarget,
						value: style.color,
						onPick: (color) => restyleSelectedLayers({ color }, layerBounds),
					},
		effect:
			style.effect === undefined
				? undefined
				: {
						value: shownLook,
						onPick: (change) =>
							restyleSelectedLayers(
								{
									effect: changeSharedEffect(
										layers.flatMap((layer) =>
											layer.type === "redaction" && !layer.locked
												? [layer.effect]
												: [],
										),
										look,
										change,
										size,
									),
								},
								layerBounds,
							),
					},
		width:
			style.width === undefined
				? undefined
				: {
						value: style.width,
						onPick: (width) => restyleSelectedLayers({ width }, layerBounds),
					},
		font:
			style.font === undefined
				? undefined
				: {
						value: style.font,
						onPick: (font) => restyleSelectedLayers({ font }, layerBounds),
					},
		align:
			style.align === undefined
				? undefined
				: {
						value: style.align,
						onPick: (align) => restyleSelectedLayers({ align }, layerBounds),
					},
	};
}
