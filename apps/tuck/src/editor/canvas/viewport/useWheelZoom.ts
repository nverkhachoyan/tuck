import {
	type RefObject,
	useCallback,
	useEffect,
	useEffectEvent,
	useLayoutEffect,
	useRef,
} from "react";
import { Platform, type ViewInstance } from "react-native";
import type { Point } from "../../document/geometry";
import {
	readShownViewport,
	type ShownViewport,
	showViewport,
} from "./shownViewport";
import {
	type DocumentViewport,
	panViewport,
	type ViewFrame,
	viewPointToDocument,
	zoomViewportAbout,
} from "./viewport";

// Ignored on keydown because holding Ctrl for wheel zoom repeats on Windows.
const MODIFIER_KEYS = new Set(["Control", "Meta", "Shift", "Alt"]);
const LINE_PX = 16;
// Caps a single mouse-wheel notch so it steps instead of leaping.
const ZOOM_PER_PX = 0.01;
const MAX_ZOOM_PX = 25;
const COMMIT_DELAY_MS = 150;

// Web wheel events have no end event, so `shown` updates live and commits on
// idle or in capture phase before the next pointer/key input.
export function useWheelZoom({
	target,
	shown,
	frame,
	onWheelZoom,
	onCommit,
}: {
	target: RefObject<ViewInstance | null>;
	shown: ShownViewport;
	frame: ViewFrame;
	onWheelZoom?: (factor: number, docFocal: Point) => boolean;
	onCommit: (viewport: DocumentViewport) => void;
}) {
	const commitTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
		undefined,
	);
	const pending = useRef<DocumentViewport | null>(null);
	// Ref avoids re-subscribing listeners and dropping a pending commit on frame change.
	const commit = useRef(onCommit);
	useLayoutEffect(() => {
		commit.current = onCommit;
	});

	const flushPendingCommit = useCallback(() => {
		clearTimeout(commitTimer.current);
		commitTimer.current = undefined;
		const viewport = pending.current;
		pending.current = null;
		if (viewport) commit.current(viewport);
	}, []);

	const handleWheel = useEffectEvent((event: WheelEvent, element: Element) => {
		// Otherwise the browser zooms or scrolls the whole page.
		event.preventDefault();
		const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE_PX : 1;
		const current = readShownViewport(shown);
		if (onWheelZoom && current.scale > 0) {
			const bounds = element.getBoundingClientRect();
			const delta = Math.max(
				-MAX_ZOOM_PX,
				Math.min(MAX_ZOOM_PX, event.deltaY * unit),
			);
			if (delta !== 0) {
				const docFocal = viewPointToDocument(current, {
					x: event.clientX - bounds.left,
					y: event.clientY - bounds.top,
				});
				if (onWheelZoom(Math.exp(-delta * ZOOM_PER_PX), docFocal)) return;
			}
		}
		let next: DocumentViewport;
		// Browsers report a trackpad pinch as a wheel with Ctrl held.
		if (event.ctrlKey || event.metaKey) {
			const bounds = element.getBoundingClientRect();
			const delta = Math.max(
				-MAX_ZOOM_PX,
				Math.min(MAX_ZOOM_PX, event.deltaY * unit),
			);
			next = zoomViewportAbout(frame, current, Math.exp(-delta * ZOOM_PER_PX), {
				x: event.clientX - bounds.left,
				y: event.clientY - bounds.top,
			});
		} else {
			next = panViewport(
				frame,
				current,
				-event.deltaX * unit,
				-event.deltaY * unit,
			);
		}
		showViewport(shown, next);
		pending.current = next;
		clearTimeout(commitTimer.current);
		commitTimer.current = setTimeout(flushPendingCommit, COMMIT_DELAY_MS);
	});

	useEffect(() => {
		// On web, a View's ref is its DOM element.
		const element = target.current as unknown as HTMLElement | null;
		if (Platform.OS !== "web" || !element) return;

		const wheel = (event: WheelEvent) => handleWheel(event, element);
		const keyDown = (event: KeyboardEvent) => {
			if (!MODIFIER_KEYS.has(event.key)) flushPendingCommit();
		};

		element.addEventListener("wheel", wheel, { passive: false });
		window.addEventListener("pointerdown", flushPendingCommit, true);
		window.addEventListener("keydown", keyDown, true);
		return () => {
			element.removeEventListener("wheel", wheel);
			window.removeEventListener("pointerdown", flushPendingCommit, true);
			window.removeEventListener("keydown", keyDown, true);
			clearTimeout(commitTimer.current);
			commitTimer.current = undefined;
			pending.current = null;
		};
	}, [target, flushPendingCommit]);

	return flushPendingCommit;
}
