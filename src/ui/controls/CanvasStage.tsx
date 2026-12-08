import type { ReactNode, Ref } from "react";
import {
	type LayoutChangeEvent,
	StyleSheet,
	useWindowDimensions,
	View,
	type ViewInstance,
} from "react-native";
import { colors } from "../theme";

const FRAMED_MIN_WIDTH = 600;
const FRAME = 8;

// Canvas well shared by the editor and crop tool; adds outer margins on wide screens unless `frameless`.
export function CanvasStage({
	ref,
	toBottom = false,
	frameless = false,
	onLayout,
	children,
}: {
	ref?: Ref<ViewInstance>;
	toBottom?: boolean;
	frameless?: boolean;
	onLayout?: (event: LayoutChangeEvent) => void;
	children: ReactNode;
}) {
	const wide = useWindowDimensions().width >= FRAMED_MIN_WIDTH;
	const framed = wide && !frameless;
	return (
		<View
			ref={ref}
			onLayout={onLayout}
			style={[
				styles.stage,
				framed && styles.framed,
				framed && toBottom && styles.framedBottom,
			]}
		>
			{children}
		</View>
	);
}

const styles = StyleSheet.create({
	stage: {
		flex: 1,
		overflow: "hidden",
		backgroundColor: colors.canvasWell,
	},
	framed: {
		marginHorizontal: FRAME,
	},
	framedBottom: {
		marginBottom: FRAME,
	},
});
