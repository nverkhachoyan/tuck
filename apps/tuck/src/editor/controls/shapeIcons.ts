import type MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { ComponentProps } from "react";
import type { ShapeKind } from "../layers/shape/shape";

export const SHAPE_ICONS: Record<
	ShapeKind,
	ComponentProps<typeof MaterialCommunityIcons>["name"]
> = {
	rectangle: "rectangle-outline",
	ellipse: "ellipse-outline",
	triangle: "triangle-outline",
	diamond: "rhombus-outline",
	polygon: "hexagon-outline",
	star: "star-outline",
	callout: "chat-outline",
	badge: "numeric-1-circle-outline",
	line: "vector-line",
	arrow: "arrow-top-right",
};
