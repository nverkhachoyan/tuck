import type { ReactNode, Ref } from "react";
import {
	type LayoutChangeEvent,
	StyleSheet,
	useWindowDimensions,
	View,
	type ViewInstance,
} from "react-native";
import { colors } from "../theme";

// Wide enough to spare a margin around the stage.
const FRAMED_MIN_WIDTH = 600;
const FRAME = 8;

/**
 * The area a canvas sits in, in the screen's own color, so the photo rests
 * on the same surface as the bars around it. It's inset on every side on a
 * wide screen, unless `frameless`, for where bars already border it (the wide
 * editor's rail and inspector). The editor and the crop tool share it, so
 * the canvas keeps its place between them. `toBottom` runs it down to the
 * screen's edge, under the editor's dock; otherwise something sits below it.
 */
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
