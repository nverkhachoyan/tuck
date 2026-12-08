import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Image, StyleSheet } from "react-native";
import { CheckerFill } from "@/ui/color/CheckerFill";
import { colors } from "@/ui/theme";

/**
 * The project's last closed look, filling a square as a photo library's
 * thumbnails do. A placeholder until it has one, or if it can't be read.
 */
export function ProjectThumbnail({
	url,
	unavailable,
	size,
}: {
	url: string | null;
	unavailable: boolean;
	size: number;
}) {
	const [failed, setFailed] = useState(false);
	if (!url || failed) {
		return (
			<Ionicons
				name={unavailable ? "alert-circle-outline" : "image-outline"}
				size={28}
				color={colors.textTertiary}
			/>
		);
	}
	return (
		<>
			{/* Thumbnails are PNGs only where the canvas is see-through. */}
			{url.startsWith("data:image/png") && (
				<CheckerFill width={size} height={size} cell={Math.max(4, size / 24)} />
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
	);
}
