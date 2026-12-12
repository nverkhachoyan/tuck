import type { ReactNode } from "react";
import { StyleSheet } from "react-native";
import { Inspector } from "./Dock";
import { InertArea } from "./InertArea";
import { LayersPanel, type layerListProps } from "./layersPanel/LayersPanel";

/**
 * The wide editor's right panel: `top` over the layers list. An inert part
 * can't be changed or reached.
 */
export function EditorInspector({
	top,
	layerList,
	topInert = false,
	layersInert = false,
}: {
	top?: ReactNode;
	layerList: ReturnType<typeof layerListProps>;
	topInert?: boolean;
	layersInert?: boolean;
}) {
	return (
		<Inspector top={<InertArea inert={topInert}>{top}</InertArea>}>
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
});
