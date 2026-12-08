import { StyleSheet, View } from "react-native";
import { BackgroundPicker, backgroundLabel } from "@/ui/color/BackgroundPicker";
import { SwatchChip } from "@/ui/color/SwatchChip";
import {
	BarButton,
	BarChip,
	BarGroup,
	BarSections,
} from "../../shell/ContextBar";
import { OptionSegments } from "../../shell/OptionSegments";
import { AspectChoice, CROP_TABS, rotateActions } from "./CropDock";
import { ASPECT_ROWS, ASPECTS, type AspectId } from "./cropOptions";
import type { CropController } from "./useCropTool";

/** The wide header's modes, then the options for the one that's chosen. */
export function CropBar({ controller }: { controller: CropController }) {
	const { aspect, background, tab } = controller;
	const current = ASPECTS.find((option) => option.id === aspect);
	return (
		<BarSections>
			<BarGroup>
				<OptionSegments
					label="Crop"
					options={CROP_TABS.map(({ label, icon }) => ({ title: label, icon }))}
					selected={CROP_TABS.findIndex((item) => item.tab === tab)}
					onSelect={(index) => {
						const next = CROP_TABS[index];
						if (next) controller.setTab(next.tab);
					}}
				/>
			</BarGroup>
			{/* Each option is its own child. A fragment would be one slot, and
			    the buttons would stack in it. */}
			<BarGroup>
				{tab === "crop" && (
					<AspectMenu
						label={current?.label ?? "Free"}
						selected={aspect}
						onPick={controller.pickAspect}
					/>
				)}
				{tab === "rotate" &&
					rotateActions(controller).map(
						({ key, icon, label, checked, onPress }) => (
							<BarButton
								key={key}
								icon={
									checked === undefined
										? icon
										: checked
											? "checkbox-marked"
											: "checkbox-blank-outline"
								}
								label={label}
								checked={checked}
								onPress={onPress}
							/>
						),
					)}
				{tab === "canvas" && (
					<BackgroundChip
						value={background}
						onPick={controller.setBackground}
					/>
				)}
			</BarGroup>
		</BarSections>
	);
}

/** The current ratio, opening the three rows of choices. */
function AspectMenu({
	label,
	selected,
	onPick,
}: {
	label: string;
	selected: AspectId;
	onPick: (id: AspectId) => void;
}) {
	return (
		<BarChip label={`Aspect ratio ${label}`} icon="aspect-ratio" text={label}>
			{(close) => (
				<View style={styles.aspectMenu}>
					{ASPECT_ROWS.map((group) => (
						<View key={group.join()} style={styles.aspectRow}>
							{group.map((id) => {
								const choice = ASPECTS.find((option) => option.id === id);
								if (!choice) return null;
								return (
									<AspectChoice
										key={id}
										label={choice.label}
										selected={id === selected}
										onPress={() => {
											onPick(id);
											close();
										}}
									/>
								);
							})}
						</View>
					))}
				</View>
			)}
		</BarChip>
	);
}

/** The canvas fill, as a swatch that opens the three backgrounds. */
function BackgroundChip({
	value,
	onPick,
}: {
	value: string | null;
	onPick: (background: string | null) => void;
}) {
	return (
		<SwatchChip
			label={backgroundLabel(value)}
			title="Background"
			value={value}
			empty="transparent"
		>
			{(close) => (
				<BackgroundPicker
					value={value}
					onPick={(background) => {
						onPick(background);
						close();
					}}
				/>
			)}
		</SwatchChip>
	);
}

const styles = StyleSheet.create({
	aspectMenu: {
		gap: 4,
	},
	aspectRow: {
		flexDirection: "row",
		gap: 8,
	},
});
