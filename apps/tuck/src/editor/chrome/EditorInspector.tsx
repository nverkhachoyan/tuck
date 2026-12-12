import { type ReactNode, useEffect, useRef } from "react";
import {
	Platform,
	StyleSheet,
	Text,
	View,
	type ViewInstance,
	type ViewStyle,
} from "react-native";
import { colors, typography } from "@/ui/theme";
import type { Size } from "../document/geometry";
import { Inspector } from "./Dock";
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

function InertArea({
	inert,
	style,
	children,
}: {
	inert: boolean;
	style?: ViewStyle;
	children: ReactNode;
}) {
	const ref = useRef<ViewInstance>(null);
	// React Native Web doesn't pass `inert` through.
	useEffect(() => {
		if (Platform.OS !== "web") return;
		const element = ref.current as unknown as HTMLElement | null;
		element?.toggleAttribute("inert", inert);
	}, [inert]);
	return (
		<View
			ref={ref}
			style={[style, inert && styles.inert]}
			accessibilityElementsHidden={inert}
			importantForAccessibility={inert ? "no-hide-descendants" : "auto"}
		>
			{children}
		</View>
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
