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

export function canvasStageFrameMargin(
	windowWidth: number,
	frameless = false,
): number {
	return windowWidth >= FRAMED_MIN_WIDTH && !frameless ? FRAME : 0;
}

// The editor and Crop share it, so the canvas keeps its place between them.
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
	const framed =
		canvasStageFrameMargin(useWindowDimensions().width, frameless) > 0;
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
