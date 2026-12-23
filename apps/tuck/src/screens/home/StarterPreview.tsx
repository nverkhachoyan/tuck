import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { type EditorDocument, gradientCss } from "@/editor/core";
import type { StarterTemplate } from "@/projects/starterTemplates";
import { gradientBackground } from "@/ui/color/gradient";
import { colors, space } from "@/ui/theme";
import { templatePreview } from "./templatePreview";

export function StarterPreview({ template }: { template: StarterTemplate }) {
	const [document] = useState(template.createDocument);
	const [size, setSize] = useState<{ width: number; height: number } | null>(
		null,
	);
	return (
		<View aria-hidden style={styles.mat}>
			<View
				style={styles.fit}
				onLayout={(event) => setSize(event.nativeEvent.layout)}
			>
				{size && <Drawing document={document} size={size} />}
			</View>
		</View>
	);
}

function Drawing({
	document,
	size,
}: {
	document: EditorDocument;
	size: { width: number; height: number };
}) {
	const { canvas, background, boxes } = templatePreview(document, size);
	return (
		<>
			<View
				style={[
					styles.box,
					frame(canvas),
					typeof background === "string"
						? { backgroundColor: background }
						: background && gradientBackground(gradientCss(background)),
				]}
			/>
			{boxes.map((box) => (
				<View
					key={box.id}
					style={[
						styles.box,
						frame(box),
						{
							borderRadius: box.radius,
							backgroundColor: box.color,
							borderWidth: box.border?.width,
							borderColor: box.border?.color,
							transform: [{ rotate: `${box.rotation}rad` }],
						},
					]}
				/>
			))}
		</>
	);
}

function frame(box: { x: number; y: number; width: number; height: number }) {
	return { left: box.x, top: box.y, width: box.width, height: box.height };
}

const styles = StyleSheet.create({
	mat: {
		height: 88,
		padding: space.xxs,
		borderRadius: 3,
		backgroundColor: colors.canvasWell,
	},
	fit: {
		flex: 1,
	},
	box: {
		position: "absolute",
	},
});
