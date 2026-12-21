import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/ui/Text";
import { colors, space, typography } from "@/ui/theme";
import { OptionSegments } from "../controls/OptionSegments";
import { PixelSlider } from "../controls/SizeControls";
import type { TidyLayout, TidyOptions } from "../layers/layerLayout";

export type TidyControlsProps = {
	movableCount: number;
	defaultGap: number;
	maxGap: number;
	onTidy: (options: TidyOptions) => void;
	onPreviewTidy?: (options: TidyOptions) => void;
	onEndPreviewTidy?: () => void;
};

const LAYOUTS: readonly { layout: TidyLayout; title: string }[] = [
	{ layout: "row", title: "Row" },
	{ layout: "column", title: "Column" },
	{ layout: "grid", title: "Grid" },
];

const COLUMN_OPTIONS = [2, 3, 4, 5, 6].map((columns) => ({
	title: String(columns),
}));

/** Shared Tidy controls for the wide popover and the phone `More` sheet. */
export function TidyControls({
	movableCount,
	defaultGap,
	maxGap,
	onTidy,
	onPreviewTidy,
	onEndPreviewTidy,
}: TidyControlsProps) {
	const [layout, setLayout] = useState<TidyLayout>(
		movableCount <= 3 ? "row" : "grid",
	);
	const [gap, setGap] = useState(defaultGap);
	const [columns, setColumns] = useState(
		Math.min(6, Math.max(2, Math.ceil(Math.sqrt(movableCount)))),
	);

	useEffect(() => () => onEndPreviewTidy?.(), [onEndPreviewTidy]);

	const optionsFor = (
		nextLayout: TidyLayout,
		nextGap: number,
		nextColumns: number,
	): TidyOptions => ({
		layout: nextLayout,
		gap: nextGap,
		columns: nextLayout === "grid" ? nextColumns : null,
	});

	return (
		<View style={styles.controls}>
			<OptionSegments
				label="Tidy layout"
				variant="track"
				stretch
				selected={LAYOUTS.findIndex((option) => option.layout === layout)}
				options={LAYOUTS.map(({ title }) => ({ title }))}
				onSelect={(index) => {
					const next = LAYOUTS[index]?.layout;
					if (!next) return;
					setLayout(next);
					onEndPreviewTidy?.();
					onTidy(optionsFor(next, gap, columns));
				}}
			/>
			<PixelSlider
				label="Gap"
				showLabel
				value={gap}
				min={0}
				max={Math.max(1, Math.round(maxGap))}
				step={1}
				onPreview={(value) =>
					onPreviewTidy?.(optionsFor(layout, Math.round(value), columns))
				}
				onEndPreview={() => onEndPreviewTidy?.()}
				onCommit={(value) => {
					const next = Math.round(value);
					setGap(next);
					onEndPreviewTidy?.();
					onTidy(optionsFor(layout, next, columns));
				}}
			/>
			{layout === "grid" && (
				<View style={styles.columns}>
					<Text style={styles.columnsLabel}>Columns</Text>
					<OptionSegments
						label="Grid columns"
						variant="track"
						stretch
						selected={columns - 2}
						options={COLUMN_OPTIONS}
						onSelect={(index) => {
							const next = index + 2;
							setColumns(next);
							onEndPreviewTidy?.();
							onTidy(optionsFor("grid", gap, next));
						}}
					/>
				</View>
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	controls: {
		minWidth: 220,
		gap: space.sm,
	},
	columns: {
		gap: space.xs,
	},
	columnsLabel: {
		...typography.caption,
		color: colors.textSecondary,
	},
});
