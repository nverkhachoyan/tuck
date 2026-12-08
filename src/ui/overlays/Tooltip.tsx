import type { ReactNode, RefObject } from "react";
import type { ViewInstance } from "react-native";

export type TooltipSide = "below" | "right";

export type TooltipAnchorProps = {
	ref?: RefObject<ViewInstance | null>;
	onHoverIn?: () => void;
	onHoverOut?: () => void;
	onPressIn?: () => void;
};

// No-op on native (touch screens have no hover); web implementation is in `Tooltip.web.tsx`.
export function useTooltip(
	_text: string,
	_shortcut?: string,
	_side?: TooltipSide,
): { anchor: TooltipAnchorProps; tooltip: ReactNode } {
	return { anchor: {}, tooltip: null };
}

export function formatShortcut(shortcut: string) {
	return shortcut;
}
