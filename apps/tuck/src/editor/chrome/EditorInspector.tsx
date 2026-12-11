import { type ReactNode, useEffect, useRef } from "react";
import {
	Platform,
	StyleSheet,
	Text,
	View,
	type ViewInstance,
} from "react-native";
import { colors, typography } from "@/ui/theme";
import type { Size } from "../document/geometry";
import { Inspector } from "./Dock";
import { LayersPanel, type layerListProps } from "./layersPanel/LayersPanel";

/**
 * The wide editor's right panel: `top` over the layers list, and the
 * document's size at its foot. While `layersInert`, the layers can't be
 * changed or reached.
 */
export function EditorInspector({
	top,
	layerList,
	documentSize,
	layersInert = false,
}: {
	top?: ReactNode;
	layerList: ReturnType<typeof layerListProps>;
	documentSize: Size;
	layersInert?: boolean;
}) {
	const layersRef = useRef<ViewInstance>(null);
	// React Native Web doesn't pass `inert` through.
	useEffect(() => {
		if (Platform.OS !== "web") return;
		const element = layersRef.current as unknown as HTMLElement | null;
		element?.toggleAttribute("inert", layersInert);
	}, [layersInert]);
	return (
		<Inspector
			top={top}
			footer={
				<Text
					style={styles.size}
					accessibilityLabel={`Canvas ${Math.round(documentSize.width)} by ${Math.round(documentSize.height)} pixels`}
				>
					{Math.round(documentSize.width)} × {Math.round(documentSize.height)}{" "}
					px
				</Text>
			}
		>
			<View
				ref={layersRef}
				style={[styles.layers, layersInert && styles.inert]}
				accessibilityElementsHidden={layersInert}
				importantForAccessibility={layersInert ? "no-hide-descendants" : "auto"}
			>
				<LayersPanel {...layerList} layout="inspector" open />
			</View>
		</Inspector>
	);
}

const styles = StyleSheet.create({
	layers: {
		flex: 1,
	},
	size: {
		...typography.numeral,
		color: colors.textSecondary,
	},
	inert: {
		opacity: 0.4,
		pointerEvents: "none",
	},
});
