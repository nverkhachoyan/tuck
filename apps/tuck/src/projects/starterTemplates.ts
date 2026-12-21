import {
	createBlankDocument,
	createShapeLayer,
	createTextLayer,
	type EditorDocument,
	GRADIENT_PRESETS,
	normalizeDocumentBackground,
	softShadow,
} from "@/editor/core";

export type StarterTemplate = {
	id: string;
	name: string;
	description: string;
	width: number;
	height: number;
	// Visual preview hint for Home's TemplatePicker cards (gradient/mat colors).
	accent: readonly [string, string];
	createDocument: () => EditorDocument;
};

type TextArea = { x: number; y: number; width: number; height: number };

function gradientBackground(id: string): EditorDocument["background"] {
	const preset = GRADIENT_PRESETS.find((candidate) => candidate.id === id);
	if (!preset) throw new Error(`Missing gradient preset: ${id}`);
	return normalizeDocumentBackground(preset.background);
}

function textLayer(
	document: EditorDocument,
	text: string,
	area: TextArea,
	fontSize: number,
	style: Parameters<typeof createTextLayer>[2],
) {
	return {
		...createTextLayer(document, text, style, area),
		fontSize,
	};
}

function createSocialCard(): EditorDocument {
	const document = createBlankDocument(1080, 1080, gradientBackground("iris"));
	const card = createShapeLayer(
		"rectangle",
		{ x: 540, y: 540, rotation: 0, width: 900, height: 900 },
		{
			color: "#FFFFFF",
			strokeWidth: 2,
			fillMode: "filled",
			fill: "#FFFFFF",
			cornerRadius: 56,
			shadow: softShadow("#18191A"),
		},
	);
	const caption = textLayer(
		document,
		"Share the moment in one bold card.",
		{ x: 150, y: 600, width: 780, height: 120 },
		40,
		{
			font: "sans",
			fontWeight: "regular",
			color: "#5A5F6B",
			outlineColor: null,
			shadow: null,
			align: "center",
		},
	);
	const title = textLayer(
		document,
		"Big idea, small post",
		{ x: 150, y: 390, width: 780, height: 180 },
		96,
		{
			font: "modern",
			color: "#18191A",
			outlineColor: null,
			shadow: null,
			align: "center",
		},
	);
	document.layers.push(card, caption, title);
	return document;
}

function createChangelogBanner(): EditorDocument {
	const document = createBlankDocument(1600, 900, gradientBackground("ocean"));
	const card = createShapeLayer(
		"rectangle",
		{ x: 800, y: 450, rotation: 0, width: 1320, height: 620 },
		{
			color: "#FFFFFF",
			strokeWidth: 2,
			fillMode: "filled",
			fill: "#FFFFFF",
			cornerRadius: 40,
			shadow: softShadow("#18191A"),
		},
	);
	const badge = createShapeLayer(
		"badge",
		{ x: 280, y: 320, rotation: 0, width: 140, height: 140 },
		{
			color: "#FFFFFF",
			strokeWidth: 4,
			fillMode: "filled",
			fill: "#2F6BFF",
			badgeText: "NEW",
		},
	);
	const subtitle = textLayer(
		document,
		"Faster edits, smarter templates, and cleaner exports.",
		{ x: 220, y: 440, width: 1160, height: 120 },
		36,
		{
			font: "sans",
			fontWeight: "regular",
			color: "#4B5563",
			outlineColor: null,
			shadow: null,
			align: "left",
		},
	);
	const headline = textLayer(
		document,
		"What's new in 2.0",
		{ x: 420, y: 240, width: 960, height: 150 },
		78,
		{
			font: "modern",
			color: "#18191A",
			outlineColor: null,
			shadow: null,
			align: "left",
		},
	);
	document.layers.push(card, badge, subtitle, headline);
	return document;
}

function createStepByStepGuide(): EditorDocument {
	const document = createBlankDocument(1440, 1080, "#F7F7F5");
	document.layers.push(
		textLayer(
			document,
			"How it works",
			{ x: 72, y: 60, width: 1296, height: 130 },
			72,
			{
				font: "modern",
				color: "#18191A",
				outlineColor: null,
				shadow: null,
				align: "center",
			},
		),
	);

	const steps = [
		{
			x: 240,
			badgeText: "1",
			caption: "Add your photo",
			detail: "Drop in a photo or start from a blank canvas.",
		},
		{
			x: 720,
			badgeText: "2",
			caption: "Style it up",
			detail: "Add text, shapes, and a pop of color.",
		},
		{
			x: 1200,
			badgeText: "3",
			caption: "Share it out",
			detail: "Export a crisp image in one tap.",
		},
	];
	const cards = steps.map((step) => {
		const card = createShapeLayer(
			"rectangle",
			{ x: step.x, y: 610, rotation: 0, width: 360, height: 680 },
			{
				color: "#E2E5EA",
				strokeWidth: 4,
				fillMode: "filled",
				fill: "#FFFFFF",
				cornerRadius: 32,
				shadow: softShadow("#18191A"),
			},
		);
		const badge = createShapeLayer(
			"badge",
			{ x: step.x, y: 350, rotation: 0, width: 84, height: 84 },
			{
				color: "#FFFFFF",
				strokeWidth: 4,
				fillMode: "filled",
				fill: "#2F6BFF",
				badgeText: step.badgeText,
			},
		);
		const slot = createShapeLayer(
			"rectangle",
			{ x: step.x, y: 540, rotation: 0, width: 300, height: 220 },
			{
				color: "#D1D5DB",
				strokeWidth: 3,
				fillMode: "filled",
				fill: "#F4F5F7",
				cornerRadius: 20,
				photoSlot: true,
			},
		);
		const caption = textLayer(
			document,
			step.caption,
			{ x: step.x - 150, y: 690, width: 300, height: 80 },
			32,
			{
				font: "sans",
				fontWeight: "bold",
				color: "#18191A",
				outlineColor: null,
				shadow: null,
				align: "center",
			},
		);
		const detail = textLayer(
			document,
			step.detail,
			{ x: step.x - 150, y: 790, width: 300, height: 120 },
			22,
			{
				font: "sans",
				fontWeight: "regular",
				color: "#6B7280",
				outlineColor: null,
				shadow: null,
				align: "center",
			},
		);
		document.layers.push(card, badge, slot, caption, detail);
		return card;
	});

	const arrows = [cards[0], cards[1]].map((from, index) => {
		const to = cards[index + 1];
		return createShapeLayer(
			"arrow",
			{
				x: 480 + index * 480,
				y: 610,
				rotation: 0,
				width: 120,
				height: 0,
			},
			{
				color: "#2F6BFF",
				strokeWidth: 6,
				startBinding: { layerId: from.id, anchor: "right" },
				endBinding: { layerId: to.id, anchor: "left" },
			},
		);
	});
	document.layers.push(...arrows);
	return document;
}

function createBeforeAfterSplit(): EditorDocument {
	const document = createBlankDocument(1600, 900, "#F4F5F7");
	const panels = [420, 1180].map((x) =>
		createShapeLayer(
			"rectangle",
			{ x, y: 520, rotation: 0, width: 700, height: 600 },
			{
				color: "#D1D5DB",
				strokeWidth: 4,
				fillMode: "filled",
				fill: "#FFFFFF",
				cornerRadius: 28,
				shadow: softShadow("#18191A"),
				photoSlot: true,
			},
		),
	);
	const labels = [
		{ x: 420, text: "BEFORE", color: "#18191A" },
		{ x: 1180, text: "AFTER", color: "#2F6BFF" },
	].map((label) =>
		textLayer(
			document,
			label.text,
			{ x: label.x - 130, y: 140, width: 260, height: 80 },
			38,
			{
				font: "sans",
				fontWeight: "bold",
				color: "#FFFFFF",
				outlineColor: null,
				backgroundColor: label.color,
				backgroundStyle: "block",
				backgroundRadius: 0.5,
				backgroundOpacity: 1,
				shadow: null,
				align: "center",
				textCase: "uppercase",
			},
		),
	);
	document.layers.push(...panels, ...labels);
	return document;
}

export const STARTER_TEMPLATES: readonly StarterTemplate[] = [
	{
		id: "social-card",
		name: "Social Card",
		description: "A bold square card for feeds and stories.",
		width: 1080,
		height: 1080,
		accent: ["#5B4BFF", "#EC4899"],
		createDocument: createSocialCard,
	},
	{
		id: "changelog-banner",
		name: "Changelog Banner",
		description: "Announce what's new with a crisp 16:9 banner.",
		width: 1600,
		height: 900,
		accent: ["#2F6BFF", "#38C6F4"],
		createDocument: createChangelogBanner,
	},
	{
		id: "step-by-step",
		name: "Step-by-Step Guide",
		description: "Walk through three steps with numbered cards.",
		width: 1440,
		height: 1080,
		accent: ["#10B981", "#06B6D4"],
		createDocument: createStepByStepGuide,
	},
	{
		id: "before-after",
		name: "Before / After Split",
		description: "Compare two photos side by side.",
		width: 1600,
		height: 900,
		accent: ["#18191A", "#2F6BFF"],
		createDocument: createBeforeAfterSplit,
	},
];
