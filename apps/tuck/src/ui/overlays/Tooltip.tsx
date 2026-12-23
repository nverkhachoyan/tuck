import type { ReactNode, RefObject } from "react";
import type { ViewInstance } from "react-native";

export type TooltipSide = "below" | "right";

export type TooltipAnchorProps = {
	ref?: RefObject<ViewInstance | null>;
	onHoverIn?: () => void;
	onHoverOut?: () => void;
	onPressIn?: () => void;
};

// Touch screens have no hover, so only `Tooltip.web.tsx` does anything.
export function useTooltip(
	_text: string,
	_shortcut?: string,
	_side?: TooltipSide,
): { anchor: TooltipAnchorProps; tooltip: ReactNode } {
	return { anchor: {}, tooltip: null };
}

// Keys are only handled on the web, so menus here have no shortcut to show.
export function formatShortcut(_shortcut: string): string | undefined {
	return undefined;
}
