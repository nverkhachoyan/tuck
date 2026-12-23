import { describe, expect, jest, test } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type { ComponentProps } from "react";
import { Platform, StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import type { ProjectSummary } from "@/projects/projectFile";
import { ProjectCard } from "../ProjectCard";
import { ProjectList } from "../ProjectList";
import {
	formatDate,
	type HomeFilter,
	type HomeView,
	queryProjects,
} from "../projectGrid";

const saved = (name: string, template: boolean): ProjectSummary => ({
	status: "ready",
	id: name,
	createdAt: 0,
	updatedAt: 0,
	width: 1600,
	height: 900,
	thumbnail: null,
	label: name,
	kind: "Canvas",
	layerCount: 1,
	thumbnailOutdated: false,
	...(template && { template: true }),
});

const trip = saved("Trip", true);
const beach = saved("Beach", false);

async function renderList(
	projects: ProjectSummary[],
	view: HomeView,
	selecting = false,
) {
	const actions = {
		onOpen: jest.fn(),
		onUseAsTemplate: jest.fn(),
		onToggleSelect: jest.fn(),
	};
	await render(
		<SafeAreaProvider
			initialMetrics={{
				frame: { x: 0, y: 0, width: 800, height: 600 },
				insets: { top: 0, right: 0, bottom: 0, left: 0 },
			}}
		>
			<ProjectList
				projects={projects}
				wide
				disabled={false}
				keysEnabled={false}
				openingProjectId={null}
				scrollTopKey={0}
				view={view}
				selecting={selecting}
				selectedIds={[]}
				onRename={() => {}}
				onDuplicate={() => {}}
				onExport={() => {}}
				onDelete={() => {}}
				onToggleTemplate={() => {}}
				onRangeSelect={() => {}}
				onEnterSelect={() => {}}
				onDeleteSelected={() => {}}
				{...actions}
			/>
		</SafeAreaProvider>,
	);
	const [measured] = screen.container.queryAll(
		(node) => typeof node.props.onLayout === "function",
	);
	await act(() =>
		measured.props.onLayout({ nativeEvent: { layout: { width: 800 } } }),
	);
	return actions;
}

const card = (name: string) => screen.getByLabelText(new RegExp(`^${name},`));

const VIEWS: HomeView[] = ["grid", "list"];
const FILTERS: HomeFilter[] = ["all", "canvas", "template"];

describe.each(VIEWS)("in %s view", (view) => {
	test.each(FILTERS)("a template opens a copy under %s", async (filter) => {
		const shown = queryProjects([trip, beach], {
			search: "",
			sort: "name",
			filter,
		});
		const actions = await renderList(shown, view);
		await fireEvent.press(card("Trip"));
		expect(actions.onUseAsTemplate).toHaveBeenCalledWith("Trip");
		expect(actions.onOpen).not.toHaveBeenCalled();
	});

	test("a template found by searching opens a copy", async () => {
		const shown = queryProjects([trip, beach], {
			search: "tri",
			sort: "name",
		});
		const actions = await renderList(shown, view);
		await fireEvent.press(card("Trip"));
		expect(actions.onUseAsTemplate).toHaveBeenCalledWith("Trip");
		expect(actions.onOpen).not.toHaveBeenCalled();
	});

	test("an ordinary project opens itself", async () => {
		const actions = await renderList([trip, beach], view);
		await fireEvent.press(card("Beach"));
		expect(actions.onOpen).toHaveBeenCalledWith("Beach");
		expect(actions.onUseAsTemplate).not.toHaveBeenCalled();
	});

	test("a template says so, and that it opens a copy", async () => {
		await renderList([trip, beach], view);
		expect(card("Trip").props.accessibilityLabel).toMatch(
			/^Trip, template, .+, 1600 by 900$/,
		);
		expect(card("Trip").props.accessibilityHint).toBe(
			"Opens a copy of the template",
		);
		expect(card("Beach").props.accessibilityLabel).not.toContain("template");
		expect(card("Beach").props.accessibilityHint).toBe("Opens the project");
	});

	test("Edit template in the menu opens the template itself", async () => {
		// Android runs a menu's action at once; iOS waits for the menu to go.
		jest.replaceProperty(Platform, "OS", "android");
		const actions = await renderList([trip], view);
		await fireEvent(card("Trip"), "longPress");
		await fireEvent.press(screen.getByText("Edit template"));
		expect(actions.onOpen).toHaveBeenCalledWith("Trip");
		expect(actions.onUseAsTemplate).not.toHaveBeenCalled();
	});

	test("while selecting, a template is still marked and a press selects it", async () => {
		const actions = await renderList([trip, beach], view, true);
		expect(screen.getByText("Template")).toBeTruthy();
		expect(screen.getByLabelText("Select Trip, template")).toBeTruthy();
		expect(screen.getByLabelText("Select Beach")).toBeTruthy();
		expect(card("Trip").props.accessibilityHint).toBe("Selects the project");
		await fireEvent.press(card("Trip"));
		expect(actions.onToggleSelect).toHaveBeenCalledWith("Trip");
		expect(actions.onUseAsTemplate).not.toHaveBeenCalled();
	});
});

async function renderCard(
	props: Partial<ComponentProps<typeof ProjectCard>> = {},
) {
	await render(
		<ProjectCard
			width={136}
			project={trip}
			renaming={false}
			opening={false}
			disabled={false}
			selecting={false}
			selected={false}
			onOpen={() => {}}
			onRename={() => {}}
			onDuplicate={() => {}}
			onDelete={() => {}}
			onToggleSelect={() => {}}
			onRangeSelect={() => {}}
			onEnterSelect={() => {}}
			onStartRename={() => {}}
			onFinishRename={() => {}}
			onFocusChange={() => {}}
			onContextMenu={() => {}}
			onActionSheet={() => {}}
			{...props}
		/>,
	);
}

// The pill is the badge text's parent.
const badge = () =>
	StyleSheet.flatten(screen.getByText("Template").parent?.props.style);

describe("the Template badge", () => {
	test("sits in the corner", async () => {
		await renderCard();
		expect(badge()).toMatchObject({ left: 6, maxWidth: 124 });
	});

	test("leaves room for the More button", async () => {
		await renderCard({ alwaysShowMore: true });
		expect(badge()).toMatchObject({ left: 6, maxWidth: 88 });
	});

	test("starts past the checkbox while selecting", async () => {
		await renderCard({ selecting: true, alwaysShowMore: true });
		expect(badge()).toMatchObject({ left: 36, maxWidth: 94 });
	});

	test("starts past the checkbox of a hovered card, short of More", async () => {
		await renderCard();
		await fireEvent(screen.getByText("Template"), "pointerEnter", {
			nativeEvent: { pointerType: "mouse" },
		});
		expect(screen.getByLabelText("Select Trip, template")).toBeTruthy();
		expect(badge()).toMatchObject({ left: 36, maxWidth: 58 });
	});
});

describe("the line under a card's name", () => {
	const styleOf = (text: string) =>
		StyleSheet.flatten(screen.getByText(text).props.style);

	test.each([false, true])(
		"shortens the date and never the size, renaming %s",
		async (renaming) => {
			await renderCard({ project: beach, renaming });
			expect(styleOf(formatDate(0))).toMatchObject({
				flexShrink: 1,
				minWidth: 0,
			});
			expect(screen.getByText(formatDate(0)).props.numberOfLines).toBe(1);
			expect(styleOf("· 1600 × 900")).toMatchObject({ flexShrink: 0 });
		},
	);

	test("is only the reason on a project that can't open", async () => {
		await renderCard({ project: { status: "unavailable", id: "future" } });
		expect(styleOf("Needs a newer version of the app")).toMatchObject({
			flexShrink: 1,
		});
		expect(screen.queryByText(/·/)).toBeNull();
	});

	test("is spoken with the date and the size", async () => {
		await renderCard({ project: beach });
		expect(card("Beach").props.accessibilityLabel).toBe(
			`Beach, ${formatDate(0)}, 1600 by 900`,
		);
	});
});
