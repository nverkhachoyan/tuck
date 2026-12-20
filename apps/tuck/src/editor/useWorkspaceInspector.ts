import { useEffect, useRef, useState } from "react";
import { usePreference } from "@/platform/usePreference";
import { parseRulers, RULERS_KEY } from "./canvas/viewport/rulerTicks";
import {
	INSPECTOR_SPLIT_KEY,
	INSPECTOR_TAB_KEY,
	inspectorTabForRightPanel,
	parseInspectorSplitRatio,
	parseInspectorTab,
	wideInspectorForLayersKey,
} from "./chrome/inspectorLayout";
import {
	INSPECTOR_OPEN_KEY,
	parseInspectorOpen,
	useEditorLayout,
} from "./chrome/useEditorLayout";
import { type EditorMode, toolIn } from "./editorMode";
import { BUILT_IN_SPECS } from "./tools/toolSpecs";

/**
 * Wide inspector, Zen mode, and rulers state, plus auto-reveal effects when
 * opening a right-panel tool or triggering wide Adjust.
 */
export function useWorkspaceInspector({
	mode,
	adjustReveal,
}: {
	mode: EditorMode;
	adjustReveal: number;
}) {
	const tool = toolIn(mode);
	const typing = tool === "text";

	const [zen, setZen] = useState(false);
	const [dockedInspectorOpen, setDockedInspectorOpen] = usePreference(
		INSPECTOR_OPEN_KEY,
		parseInspectorOpen,
	);
	const [floatingInspectorOpen, setFloatingInspectorOpen] = useState(false);
	const [inspectorTab, setInspectorTab] = usePreference(
		INSPECTOR_TAB_KEY,
		parseInspectorTab,
	);
	const [inspectorSplitRatio, setInspectorSplitRatio] = usePreference(
		INSPECTOR_SPLIT_KEY,
		parseInspectorSplitRatio,
	);
	const [rulersShown, setRulersShown] = usePreference(RULERS_KEY, parseRulers);

	const layout = useEditorLayout({
		typing,
		dockedInspectorOpen,
		floatingInspectorOpen,
		zen,
	});
	const { wide, inspectorDocked, inspectorOpen } = layout;
	const inspectorVisible = wide && !zen && inspectorOpen;
	const floatingInspectorVisible =
		wide && !zen && !inspectorDocked && floatingInspectorOpen;
	const effectiveRulers = wide && !zen && rulersShown;

	// Reveal the right inspector (and leave Zen / Layers-only) when opening a
	// tool whose controls live in the inspector's right panel (Crop, Cut, Find,
	// Adjust), or leave Zen when opening Stickers so its rail anchor is mounted.
	const toolSessionKey =
		mode.type === "tool" ? `${mode.tool}-${mode.sessionId}` : null;
	const prevToolSessionRef = useRef<string | null>(toolSessionKey);
	useEffect(() => {
		if (toolSessionKey === prevToolSessionRef.current) return;
		prevToolSessionRef.current = toolSessionKey;
		if (!wide || tool === null) return;
		if (tool === "sticker") {
			setZen(false);
			return;
		}
		if (BUILT_IN_SPECS[tool].rightPanel !== true) return;
		setZen(false);
		if (inspectorDocked) setDockedInspectorOpen(true);
		else setFloatingInspectorOpen(true);
		setInspectorTab(inspectorTabForRightPanel);
	}, [
		toolSessionKey,
		wide,
		tool,
		inspectorDocked,
		setDockedInspectorOpen,
		setInspectorTab,
	]);

	// Wide Adjust opens in PropertiesPanel rather than a tool mode; ensure the
	// inspector is visible and not parked on Layers-only.
	const prevAdjustRevealRef = useRef(adjustReveal);
	useEffect(() => {
		if (adjustReveal === prevAdjustRevealRef.current) return;
		prevAdjustRevealRef.current = adjustReveal;
		if (!wide) return;
		setZen(false);
		if (inspectorDocked) setDockedInspectorOpen(true);
		else setFloatingInspectorOpen(true);
		setInspectorTab(inspectorTabForRightPanel);
	}, [
		adjustReveal,
		wide,
		inspectorDocked,
		setDockedInspectorOpen,
		setInspectorTab,
	]);

	const toggleZen = () => setZen((active) => !active);
	const toggleInspector = () => {
		if (zen) {
			setZen(false);
			if (inspectorDocked) setDockedInspectorOpen(true);
			else setFloatingInspectorOpen(true);
			return;
		}
		if (inspectorDocked) setDockedInspectorOpen((open) => !open);
		else setFloatingInspectorOpen((open) => !open);
	};
	const toggleWideLayers = () => {
		const next = wideInspectorForLayersKey({
			zen,
			inspectorOpen,
			tab: inspectorTab,
		});
		setZen(next.zen);
		if (inspectorDocked) setDockedInspectorOpen(next.inspectorOpen);
		else setFloatingInspectorOpen(next.inspectorOpen);
		setInspectorTab(next.tab);
	};
	const closeFloatingInspector = () => setFloatingInspectorOpen(false);
	const toggleRulers = () => {
		if (zen) {
			setZen(false);
			setRulersShown(true);
			return;
		}
		setRulersShown((shown) => !shown);
	};

	return {
		layout,
		zen,
		inspectorTab,
		setInspectorTab,
		inspectorSplitRatio,
		setInspectorSplitRatio,
		inspectorVisible,
		floatingInspectorVisible,
		effectiveRulers,
		toggleZen,
		toggleInspector,
		toggleWideLayers,
		closeFloatingInspector,
		toggleRulers,
	};
}
