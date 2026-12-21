import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import type { ProjectSummary } from "@/projects/projectFile";
import {
	STARTER_TEMPLATES,
	type StarterTemplate,
} from "@/projects/starterTemplates";
import { CheckerFill } from "@/ui/color/CheckerFill";
import { gradientBackground } from "@/ui/color/gradient";
import { interaction } from "@/ui/interaction";
import { BottomSheet } from "@/ui/overlays/BottomSheet";
import { Dialog } from "@/ui/overlays/Dialog";
import { Text } from "@/ui/Text";
import {
	colors,
	numerals,
	radii,
	space,
	typography,
	webTransition,
} from "@/ui/theme";
import { displayLabel } from "./projectGrid";

type SavedTemplate = Extract<ProjectSummary, { status: "ready" }>;

type TemplatePickerProps = {
	open?: boolean;
	savedTemplates: SavedTemplate[];
	onClose: () => void;
	onUseSavedTemplate: (id: string) => void;
	onSelectStarter: (template: StarterTemplate) => void;
};

type TemplatePickerContentProps = Omit<TemplatePickerProps, "open">;

export function TemplatePickerDialog({
	open = false,
	savedTemplates,
	onClose,
	onUseSavedTemplate,
	onSelectStarter,
}: TemplatePickerProps) {
	return (
		<Dialog open={open} title="Start from template" onClose={onClose}>
			{open && (
				<TemplatePickerContent
					savedTemplates={savedTemplates}
					onClose={onClose}
					onUseSavedTemplate={onUseSavedTemplate}
					onSelectStarter={onSelectStarter}
				/>
			)}
		</Dialog>
	);
}

export function TemplatePickerSheet({
	savedTemplates,
	onClose,
	onUseSavedTemplate,
	onSelectStarter,
}: TemplatePickerProps) {
	return (
		<BottomSheet
			title="Start from template"
			closeLabel="Close"
			onClose={onClose}
		>
			<TemplatePickerContent
				savedTemplates={savedTemplates}
				onClose={onClose}
				onUseSavedTemplate={onUseSavedTemplate}
				onSelectStarter={onSelectStarter}
			/>
		</BottomSheet>
	);
}

function TemplatePickerContent({
	savedTemplates,
	onClose,
	onUseSavedTemplate,
	onSelectStarter,
}: TemplatePickerContentProps) {
	const pickSaved = (id: string) => {
		onClose();
		onUseSavedTemplate(id);
	};
	const pickStarter = (template: StarterTemplate) => {
		onClose();
		onSelectStarter(template);
	};
	return (
		<ScrollView
			showsVerticalScrollIndicator={false}
			contentContainerStyle={styles.content}
		>
			{savedTemplates.length > 0 && (
				<View style={styles.section}>
					<Text style={styles.sectionTitle}>Your templates</Text>
					{rowsOf(savedTemplates).map(([first, second]) => (
						<View key={first.id} style={styles.gridRow}>
							<View style={styles.gridCell}>
								<SavedTemplateCard
									project={first}
									onPress={() => pickSaved(first.id)}
								/>
							</View>
							<View style={styles.gridCell}>
								{second && (
									<SavedTemplateCard
										project={second}
										onPress={() => pickSaved(second.id)}
									/>
								)}
							</View>
						</View>
					))}
				</View>
			)}
			<View style={styles.section}>
				<Text style={styles.sectionTitle}>Starter templates</Text>
				{rowsOf(STARTER_TEMPLATES).map(([first, second]) => (
					<View key={first.id} style={styles.gridRow}>
						<View style={styles.gridCell}>
							<StarterTemplateCard
								template={first}
								onPress={() => pickStarter(first)}
							/>
						</View>
						<View style={styles.gridCell}>
							{second && (
								<StarterTemplateCard
									template={second}
									onPress={() => pickStarter(second)}
								/>
							)}
						</View>
					</View>
				))}
			</View>
		</ScrollView>
	);
}

function rowsOf<T>(items: readonly T[]): [T, T | null][] {
	const rows: [T, T | null][] = [];
	for (let i = 0; i < items.length; i += 2) {
		rows.push([items[i] as T, items[i + 1] ?? null]);
	}
	return rows;
}

function SavedTemplateCard({
	project,
	onPress,
}: {
	project: SavedTemplate;
	onPress: () => void;
}) {
	const [failed, setFailed] = useState(false);
	const url = failed ? null : project.thumbnail;
	return (
		<Pressable
			onPress={onPress}
			accessibilityRole="button"
			accessibilityLabel={`Use template ${displayLabel(project.label)}`}
			style={(state) => {
				const { pressed, hovered } = interaction(state);
				return [
					styles.card,
					webTransition,
					hovered && styles.cardHovered,
					pressed && styles.cardPressed,
				];
			}}
		>
			<View style={styles.print}>
				{url ? (
					<>
						{url.startsWith("data:image/png") && (
							<CheckerFill width={400} height={120} cell={8} />
						)}
						<Image
							source={{ uri: url }}
							alt=""
							accessible={false}
							resizeMode="cover"
							onError={() => setFailed(true)}
							style={StyleSheet.absoluteFill}
						/>
					</>
				) : (
					<Ionicons
						name="image-outline"
						size={24}
						color={colors.textTertiary}
					/>
				)}
			</View>
			<Text numberOfLines={1} style={styles.cardTitle}>
				{displayLabel(project.label)}
			</Text>
			<Text numberOfLines={1} style={[styles.cardMeta, numerals]}>
				{project.width} × {project.height}
			</Text>
		</Pressable>
	);
}

function StarterTemplateCard({
	template,
	onPress,
}: {
	template: StarterTemplate;
	onPress: () => void;
}) {
	const [from, to] = template.accent;
	return (
		<Pressable
			onPress={onPress}
			accessibilityRole="button"
			accessibilityLabel={`${template.name}, ${template.width} by ${template.height}`}
			style={(state) => {
				const { pressed, hovered } = interaction(state);
				return [
					styles.card,
					webTransition,
					hovered && styles.cardHovered,
					pressed && styles.cardPressed,
				];
			}}
		>
			<View style={[styles.print, styles.starterPreview]}>
				<View
					style={[
						StyleSheet.absoluteFill,
						gradientBackground(`linear-gradient(135deg, ${from}, ${to})`),
					]}
				/>
				<StarterSchematic id={template.id} />
			</View>
			<Text numberOfLines={1} style={styles.cardTitle}>
				{template.name}
			</Text>
			<Text numberOfLines={2} style={styles.cardDescription}>
				{template.description}
			</Text>
			<Text numberOfLines={1} style={[styles.cardMeta, numerals]}>
				{template.width} × {template.height}
			</Text>
		</Pressable>
	);
}

function StarterSchematic({ id }: { id: string }) {
	if (id === "step-by-step") {
		return (
			<View style={styles.schematicSteps}>
				{[0, 1, 2].map((step) => (
					<View key={step} style={styles.schematicStep}>
						<View style={styles.schematicStepBadge} />
						<View style={styles.schematicStepCard} />
					</View>
				))}
			</View>
		);
	}
	if (id === "before-after") {
		return (
			<View style={styles.schematicSplit}>
				<View style={styles.schematicPanel} />
				<View style={styles.schematicPanel} />
			</View>
		);
	}
	if (id === "changelog-banner") {
		return (
			<View style={styles.schematicCenter}>
				<View style={[styles.schematicCard, styles.bannerCard]}>
					<View style={styles.schematicBadge} />
					<View style={styles.schematicLines}>
						<View style={styles.schematicTitleBar} />
						<View style={styles.schematicCaptionBar} />
					</View>
				</View>
			</View>
		);
	}
	return (
		<View style={styles.schematicCenter}>
			<View style={[styles.schematicCard, styles.socialCard]}>
				<View style={styles.schematicTitleBar} />
				<View style={styles.schematicCaptionBar} />
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	content: {
		gap: space.lg,
		padding: space.md,
	},
	section: {
		gap: space.xs,
	},
	sectionTitle: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	gridRow: {
		flexDirection: "row",
		gap: space.sm,
	},
	gridCell: {
		flex: 1,
		minWidth: 0,
	},
	card: {
		gap: 6,
		padding: space.xs,
		borderRadius: radii.medium,
		borderCurve: "continuous",
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
		backgroundColor: colors.field,
	},
	cardHovered: {
		backgroundColor: colors.surfaceHover,
	},
	cardPressed: {
		backgroundColor: colors.surfacePressed,
	},
	print: {
		height: 84,
		borderRadius: 3,
		overflow: "hidden",
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: colors.surface,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
	},
	starterPreview: {
		height: 88,
		borderWidth: 0,
	},
	cardTitle: {
		...typography.labelStrong,
		color: colors.textPrimary,
	},
	cardDescription: {
		...typography.caption,
		color: colors.textSecondary,
	},
	cardMeta: {
		...typography.caption,
		color: colors.textSecondary,
	},
	schematicCenter: {
		flex: 1,
		width: "100%",
		alignItems: "center",
		justifyContent: "center",
		padding: space.xs,
	},
	schematicCard: {
		borderRadius: 4,
		backgroundColor: colors.surface,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
	},
	socialCard: {
		width: "72%",
		height: "78%",
		alignItems: "center",
		justifyContent: "center",
		gap: 5,
		paddingHorizontal: space.xs,
	},
	bannerCard: {
		width: "88%",
		height: "58%",
		flexDirection: "row",
		alignItems: "center",
		gap: 6,
		paddingHorizontal: space.xs,
	},
	schematicBadge: {
		width: 14,
		height: 14,
		borderRadius: 7,
		backgroundColor: colors.textSecondary,
	},
	schematicLines: {
		flex: 1,
		gap: 4,
	},
	schematicTitleBar: {
		width: "64%",
		height: 5,
		borderRadius: 2,
		backgroundColor: colors.textPrimary,
	},
	schematicCaptionBar: {
		width: "44%",
		height: 4,
		borderRadius: 2,
		backgroundColor: colors.textTertiary,
	},
	schematicSteps: {
		flex: 1,
		width: "100%",
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 6,
		paddingHorizontal: space.sm,
	},
	schematicStep: {
		flex: 1,
		alignItems: "center",
		gap: 4,
	},
	schematicStepBadge: {
		width: 10,
		height: 10,
		borderRadius: 5,
		backgroundColor: colors.textSecondary,
	},
	schematicStepCard: {
		width: "100%",
		height: 32,
		borderRadius: 3,
		backgroundColor: colors.surface,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
	},
	schematicSplit: {
		flex: 1,
		width: "100%",
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: 8,
		paddingHorizontal: space.sm,
	},
	schematicPanel: {
		flex: 1,
		height: 42,
		borderRadius: 3,
		backgroundColor: colors.surface,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.cardEdge,
	},
});
