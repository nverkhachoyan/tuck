import { StyleSheet, View } from "react-native";
import { Text } from "@/ui/Text";
import { colors, space, typography } from "@/ui/theme";
import {
	crispShadow,
	type LayerShadow,
	matchingShadowPreset,
	shadowsEqual,
	softShadow,
} from "../layers/shadow";
import { ColorOptions } from "./ColorControls";
import { OptionSegments } from "./OptionSegments";

const SHADOW_OPTIONS = [
	{ title: "Off" },
	{ title: "Soft" },
	{ title: "Crisp" },
] as const;

export function selectedShadowIndex(
	shadow: LayerShadow | null | undefined,
): number {
	if (!shadow) return 0;
	const preset = matchingShadowPreset(shadow);
	return preset === "soft" ? 1 : preset === "crisp" ? 2 : -1;
}

export function nextShadowForIndex(
	current: LayerShadow | null | undefined,
	index: number,
): LayerShadow | null {
	if (index === 0) return null;
	if (index === 1) return softShadow(current?.color);
	if (index === 2) return crispShadow(current?.color);
	return current ?? null;
}

export function withShadowColor<T extends { shadow: LayerShadow | null }>(
	settings: T,
	color: string,
): T {
	return settings.shadow
		? { ...settings, shadow: { ...settings.shadow, color } }
		: settings;
}

export function shadowChipLabel(
	shadow: LayerShadow | null | undefined,
): string {
	if (!shadow) return "Shadow";
	const preset = matchingShadowPreset(shadow);
	if (preset === "soft") return "Soft";
	if (preset === "crisp") return "Crisp";
	return "Shadow";
}

export function ShadowSegments({
	value,
	stretch = true,
	onChange,
}: {
	value: LayerShadow | null | undefined;
	stretch?: boolean;
	onChange: (next: LayerShadow | null) => void;
}) {
	return (
		<OptionSegments
			label="Shadow"
			variant="track"
			stretch={stretch}
			options={SHADOW_OPTIONS}
			selected={selectedShadowIndex(value)}
			onSelect={(index) => {
				const current = value ?? null;
				const next = nextShadowForIndex(current, index);
				if (!shadowsEqual(next, current)) {
					onChange(next);
				}
			}}
		/>
	);
}

export function ShadowPopover({
	value,
	customColor,
	onChange,
	onPickCustom,
	onPreview,
	onEndPreview,
	onEyedropper,
	onClose,
}: {
	value: LayerShadow | null;
	customColor: string | null;
	onChange: (next: LayerShadow | null) => void;
	onPickCustom: (color: string) => void;
	onPreview?: (next: LayerShadow) => void;
	onEndPreview?: () => void;
	onEyedropper?: () => void;
	onClose?: () => void;
}) {
	return (
		<View style={styles.popover}>
			<View style={styles.section}>
				<Text style={styles.label}>Shadow</Text>
				<ShadowSegments value={value} onChange={onChange} />
			</View>
			{value && (
				<View style={styles.section}>
					<Text style={styles.label}>Shadow color</Text>
					<ColorOptions
						value={value.color}
						customColor={customColor}
						onPick={(color) => color && onChange({ ...value, color })}
						onPickCustom={onPickCustom}
						onPreview={
							onPreview ? (color) => onPreview({ ...value, color }) : undefined
						}
						onEndPreview={onEndPreview}
						onEyedropper={
							onEyedropper &&
							(() => {
								onClose?.();
								onEyedropper();
							})
						}
					/>
				</View>
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	popover: {
		gap: space.sm,
		minWidth: 240,
	},
	section: {
		gap: space.xxs,
	},
	label: {
		...typography.label,
		color: colors.textSecondary,
	},
});
