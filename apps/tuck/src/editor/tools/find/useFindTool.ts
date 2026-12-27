import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CanvasInput } from "../../canvas/input/canvasInput";
import type { CanvasRegion } from "../../canvas/RegionOutline";
import { regionAt } from "../../canvas/selection/hitTest";
import { useRedactLook } from "../../controls/redactLook";
import type { DetectionFeature } from "../../detection/imageDetection";
import { boundingBox, type Point, type Rect } from "../../document/geometry";
import {
	boxFeatureSize,
	type RedactionBoxPlacement,
} from "../../layers/redaction/redaction";
import { useStore } from "../../store";
import type { ToolEnv } from "../toolEnv";
import {
	chosenBoxes,
	detectionTargetKey,
	type FoundRegion,
	isChosen,
	readingOrder,
	redactedNotice,
} from "./findResults";
import { mapDetectionRects, mapWordRects } from "./mapDetectionRects";
import { type DetectionScope, useImageDetection } from "./useImageDetection";

export type FindReview = {
	// The region shown, or null before the first step.
	current: {
		sourceIndex: number;
		position: number;
		count: number;
		feature: DetectionFeature;
		included: boolean;
		bounds: Rect;
	} | null;
	count: number;
	step: (delta: 1 | -1) => void;
	toggle: () => void;
	stop: () => void;
};

export type FindController = ReturnType<typeof useFindTool>;

export function useFindTool({
	document,
	image,
	notify,
	view,
}: Pick<ToolEnv, "document" | "image" | "notify" | "view">) {
	const { addRedactionBoxes } = useStore((state) => state.actions);
	const { effectFor } = useRedactLook();
	const detection = useImageDetection(detectionTargetKey(document, image));
	const documentSize = useMemo(
		() => ({ width: document.width, height: document.height }),
		[document.width, document.height],
	);
	const detectedRegions =
		detection.state.status === "found" ? detection.state.regions : null;
	const regions = useMemo(
		(): FoundRegion[] =>
			image && detectedRegions
				? detectedRegions.flatMap(
						({ feature, words, ...region }, sourceIndex) =>
							mapDetectionRects(image, [region], documentSize, feature).map(
								(mapped) => ({
									...mapped,
									sourceIndex,
									feature,
									// A line of one word has nothing to narrow to.
									words:
										words && words.length > 1
											? mapWordRects(image, region, words, documentSize)
											: [],
								}),
							),
					)
				: [],
		[image, detectedRegions, documentSize],
	);
	const foundState =
		detection.state.status === "found" ? detection.state : null;
	// A narrowed line shows its words, each chosen or not, in its place.
	const overlay = useMemo(
		() =>
			regions.flatMap(
				({ sourceIndex, width, height, transform, words }): CanvasRegion[] => {
					const narrowed = foundState?.words.get(sourceIndex);
					return narrowed
						? words.map(({ sourceIndex: word, ...placement }) => ({
								...placement,
								sourceIndex,
								word,
								selected: narrowed.has(word),
							}))
						: [
								{
									sourceIndex,
									width,
									height,
									transform,
									selected: foundState?.selected.has(sourceIndex) ?? false,
								},
							];
				},
			),
		[regions, foundState],
	);
	const visibleIndices = useMemo(
		() => regions.map(({ sourceIndex }) => sourceIndex),
		[regions],
	);
	const selectedCount = foundState
		? visibleIndices.filter((index) => isChosen(foundState, index)).length
		: 0;
	// Whether a line chosen whole could be narrowed to a word, to say how.
	const canNarrow =
		foundState !== null &&
		regions.some(
			({ sourceIndex, words }) =>
				words.length > 1 && foundState.selected.has(sourceIndex),
		);
	// Picking what's already found keeps the regions chosen from it.
	const find = (scope: DetectionScope) => {
		const { state } = detection;
		if (state.status === "found" && state.scope === scope) return;
		setReviewedSourceIndex(null);
		if (image) detection.start(image.uri, scope);
	};

	// The region under review, by its source index.
	const [reviewedSourceIndex, setReviewedSourceIndex] = useState<number | null>(
		null,
	);
	const readingOrderIndices = useMemo(() => readingOrder(regions), [regions]);
	const reviewPosition =
		reviewedSourceIndex === null
			? -1
			: readingOrderIndices.findIndex(
					(index) => regions[index].sourceIndex === reviewedSourceIndex,
				);
	const reviewedRegion =
		reviewPosition < 0 ? null : regions[readingOrderIndices[reviewPosition]];
	const review: FindReview = {
		current: reviewedRegion && {
			sourceIndex: reviewedRegion.sourceIndex,
			position: reviewPosition,
			count: readingOrderIndices.length,
			feature: reviewedRegion.feature,
			included: foundState
				? isChosen(foundState, reviewedRegion.sourceIndex)
				: false,
			bounds: regionBounds(reviewedRegion),
		},
		count: readingOrderIndices.length,
		step: (delta) => {
			if (readingOrderIndices.length === 0) return;
			const next =
				reviewPosition < 0
					? delta > 0
						? 0
						: readingOrderIndices.length - 1
					: Math.min(
							readingOrderIndices.length - 1,
							Math.max(0, reviewPosition + delta),
						);
			setReviewedSourceIndex(regions[readingOrderIndices[next]].sourceIndex);
		},
		toggle: () => {
			if (reviewedRegion) detection.tap(reviewedRegion.sourceIndex, null);
		},
		stop: () => setReviewedSourceIndex(null),
	};
	useReviewZoom(review, view);

	// A tap on a line chosen whole narrows it to the word nearest the point
	// (`tapChoice`). A review moves to what's tapped.
	const { tap: tapDetection } = detection;
	const wholeSelectedIndices = foundState?.selected;
	const handleRegionTap = useCallback(
		(hit: CanvasRegion, point: Point) => {
			const index = hit.sourceIndex;
			let word = hit.word ?? null;
			if (word === null && wholeSelectedIndices?.has(index)) {
				const line = regions.find(({ sourceIndex }) => sourceIndex === index);
				if (line && line.words.length > 1) {
					word = regionAt(line.words, point, Infinity)?.sourceIndex ?? null;
				}
			}
			tapDetection(index, word);
			setReviewedSourceIndex((current) => (current === null ? null : index));
		},
		[tapDetection, wholeSelectedIndices, regions],
	);
	const { reset: resetDetection } = detection;
	const reset = useCallback(() => {
		setReviewedSourceIndex(null);
		resetDetection();
	}, [resetDetection]);

	const imageId = image?.id;
	const canvasInput = useMemo(
		(): CanvasInput | null =>
			imageId === undefined
				? null
				: {
						type: "regions",
						imageId,
						regions: overlay,
						onTap: handleRegionTap,
					},
		[imageId, overlay, handleRegionTap],
	);

	return {
		state: detection.state,
		overlay,
		visibleIndices,
		selectedCount,
		canNarrow,
		find,
		retry: () => {
			const { state } = detection;
			if (state.status !== "idle") find(state.scope);
		},
		review,
		canvasInput,
		selectAll: () => detection.select(visibleIndices),
		clear: () => detection.select([]),
		reset,
		// The regions chosen, redacted together in one group, saying how many
		// and what they are (null for both kinds).
		redact: () => {
			const result = foundState && chosenBoxes(regions, foundState);
			if (!result) return;
			addRedactionBoxes(
				result.boxes,
				(placement) =>
					effectFor(
						documentSize,
						boxFeatureSize(
							placement.width,
							placement.height,
							placement.transform,
						),
					),
				result.groupName,
			);
			notify(redactedNotice(result.boxes.length, result.feature));
		},
	};
}

// Keyed on the region, so other renders don't undo a pan. A view would forget it
// had zoomed when the layout remounts it, and leaving wouldn't fit again.
function useReviewZoom(review: FindReview, view: ToolEnv["view"]) {
	const reviewedRegion = review.current?.sourceIndex ?? null;
	const reviewBounds = useRef<Rect | null>(null);
	reviewBounds.current = review.current?.bounds ?? null;
	const zoomedToReview = useRef(false);
	const viewRef = useRef(view);
	viewRef.current = view;

	useEffect(() => {
		if (reviewedRegion !== null && reviewBounds.current) {
			viewRef.current.zoomToArea(reviewBounds.current);
			zoomedToReview.current = true;
		} else if (zoomedToReview.current) {
			viewRef.current.fit();
			zoomedToReview.current = false;
		}
	}, [reviewedRegion]);

	// Refit when Find unmounts while zoomed into a reviewed region.
	useEffect(() => {
		return () => {
			if (zoomedToReview.current) {
				viewRef.current.fit();
				zoomedToReview.current = false;
			}
		};
	}, []);
}

// A found region's upright bounds in the document.
function regionBounds({
	width,
	height,
	transform,
}: RedactionBoxPlacement): Rect {
	const { halfWidth, halfHeight } = boundingBox(transform, {
		halfWidth: width / 2,
		halfHeight: height / 2,
	});
	return {
		x: transform.x - halfWidth,
		y: transform.y - halfHeight,
		width: halfWidth * 2,
		height: halfHeight * 2,
	};
}
