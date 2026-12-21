import {
	type RefObject,
	useCallback,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import type { ViewInstance } from "react-native";
import type { Point, Rect, Size } from "../../document/geometry";
import { useShownViewport } from "./shownViewport";
import { useWheelZoom } from "./useWheelZoom";
import {
	actualSizeViewport,
	areaMiddle,
	type DocumentViewport,
	type ViewFrame,
	type ViewZoom,
	viewportForZoom,
	visibleDocumentArea,
	type ZoomTarget,
	zoomForArea,
	zoomForViewport,
	zoomViewportAbout,
} from "./viewport";

const ZOOM_STEP = 2;
const DOUBLE_TAP_ZOOM = 3;
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_SLOP_PX = 12;

const NO_TAP = { time: 0, x: 0, y: 0 };

export function createDoubleTap() {
	let last = NO_TAP;
	return {
		tap(point: Point, now = Date.now()): boolean {
			const double =
				now - last.time < DOUBLE_TAP_MS &&
				Math.hypot(point.x - last.x, point.y - last.y) < DOUBLE_TAP_SLOP_PX;
			last = double ? NO_TAP : { time: now, ...point };
			return double;
		},
		reset() {
			last = NO_TAP;
		},
	};
}

export function useCanvasZoom(
	frame: ViewFrame,
	target: RefObject<ViewInstance | null>,
	onWheelZoom?: (factor: number, docFocal: Point) => boolean,
) {
	const { documentSize } = frame;
	// Paired with `documentSize` so a crop resets to fit.
	const [zoomed, setZoomed] = useState<{
		zoom: ViewZoom;
		documentSize: Size;
	} | null>(null);
	const zoom = zoomed?.documentSize === documentSize ? zoomed.zoom : null;
	const viewport = useMemo(() => viewportForZoom(frame, zoom), [frame, zoom]);
	const shownViewport = useShownViewport(viewport);
	// Tracks pending zooms before they render so chained zoom calls compose.
	const latestViewport = useRef(viewport);
	useLayoutEffect(() => {
		latestViewport.current = viewport;
	}, [viewport]);
	const setZoom = useCallback(
		(zoom: ViewZoom | null) => {
			latestViewport.current = viewportForZoom(frame, zoom);
			setZoomed(zoom && { zoom, documentSize });
		},
		[frame, documentSize],
	);
	const commitViewport = useCallback(
		(next: DocumentViewport) => setZoom(zoomForViewport(frame, next)),
		[frame, setZoom],
	);
	const flushWheel = useWheelZoom({
		target,
		shown: shownViewport,
		frame,
		onWheelZoom,
		onCommit: commitViewport,
	});
	const zoomTo = useCallback(
		(factor: number | null, point: Point) => {
			flushWheel();
			setZoom(
				factor === null
					? null
					: zoomForViewport(
							frame,
							zoomViewportAbout(frame, latestViewport.current, factor, point),
						),
			);
		},
		[flushWheel, frame, setZoom],
	);
	const [emptyTaps] = useState(createDoubleTap);
	// Passing null resets the double-tap sequence after a tap on a layer.
	const tapOnNothing = useCallback(
		(point: Point | null) => {
			if (!point) emptyTaps.reset();
			else if (emptyTaps.tap(point)) {
				zoomTo(zoom ? null : DOUBLE_TAP_ZOOM, point);
			}
		},
		[emptyTaps, zoom, zoomTo],
	);
	const zoomView = useCallback(
		(to: ZoomTarget) => {
			if (to === "actual") {
				flushWheel();
				setZoom(
					zoomForViewport(
						frame,
						actualSizeViewport(frame, latestViewport.current),
					),
				);
				return;
			}
			const factor =
				to === "fit" ? null : to === "in" ? ZOOM_STEP : 1 / ZOOM_STEP;
			zoomTo(factor, areaMiddle(frame.area));
		},
		[zoomTo, flushWheel, setZoom, frame],
	);
	const zoomToArea = useCallback(
		(rect: Rect) => {
			flushWheel();
			setZoom(zoomForArea(frame, rect));
		},
		[flushWheel, frame, setZoom],
	);
	const visibleArea = useCallback(() => {
		flushWheel();
		return visibleDocumentArea(frame, latestViewport.current);
	}, [flushWheel, frame]);

	return {
		zoom,
		viewport,
		shownViewport,
		commitViewport,
		tapOnNothing,
		zoomView,
		zoomToArea,
		visibleArea,
	};
}
