// Layers sit in a sidebar instead of a bottom sheet at this width.
const SIDEBAR_MIN_WIDTH = 900;
// The palette, options bar, and docked panel replace the bottom dock at
// this width.
const WIDE_MIN_WIDTH = 1024;

export function editorFrame(windowWidth: number) {
	return {
		layersBeside: windowWidth >= SIDEBAR_MIN_WIDTH,
		wide: windowWidth >= WIDE_MIN_WIDTH,
	};
}
