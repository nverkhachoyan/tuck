import type { MenuEntry } from "@/ui/controls/Menu";

export type CanvasContextMenuState = {
	x: number;
	y: number;
	target: "layer" | "canvas";
};

export type CanvasContextMenuProps = {
	menu: CanvasContextMenuState | null;
	items: readonly MenuEntry[];
	onClose: () => void;
};

// Right-click canvas context menu is desktop/web-only; native touch builds stay clean.
export function CanvasContextMenu(_props: CanvasContextMenuProps) {
	return null;
}
