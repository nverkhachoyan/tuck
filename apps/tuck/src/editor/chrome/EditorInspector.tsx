import type { ReactNode } from "react";
import { StyleSheet, Text } from "react-native";
import { colors, typography } from "@/ui/theme";
import type { Size } from "../document/geometry";
import { Inspector } from "./Dock";
import { InertArea } from "./InertArea";
import { LayersPanel, type layerListProps } from "./layersPanel/LayersPanel";

/**
 * The wide editor's right panel: `top` over the layers list, and the
 * document's size at its foot. An inert part can't be changed or reached.
 */
export function EditorInspector({
	top,
	layerList,
	documentSize,
	topInert = false,
	layersInert = false,
}: {
	top?: ReactNode;
	layerList: ReturnType<typeof layerListProps>;
	documentSize: Size;
	topInert?: boolean;
	layersInert?: boolean;
}) {
	return (
		<Inspector
			top={<InertArea inert={topInert}>{top}</InertArea>}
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
			<InertArea inert={layersInert} style={styles.layers}>
				<LayersPanel {...layerList} layout="inspector" open />
			</InertArea>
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
});
