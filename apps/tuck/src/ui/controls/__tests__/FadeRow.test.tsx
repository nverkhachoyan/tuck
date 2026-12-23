import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { FadeGroup, FadeRow, MeasuredItem, Unmeasured } from "../FadeRow";

// Five 60-wide options in a 200-wide row, 70 apart.
const LETTERS = ["a", "b", "c", "d", "e"];
const press = jest.fn();
const scrollTo = () =>
	(ScrollView as unknown as { prototype: { scrollTo: jest.Mock } }).prototype
		.scrollTo;

const option = (letter: string) => (
	<Pressable key={letter} onPress={() => press(letter)}>
		<Text>{letter}</Text>
	</Pressable>
);

function Row({ chosen, content }: { chosen: string; content?: string }) {
	return (
		<FadeRow contentKey={content}>
			{LETTERS.map((letter) => (
				<MeasuredItem key={letter} chosen={letter === chosen}>
					{option(letter)}
				</MeasuredItem>
			))}
		</FadeRow>
	);
}

const scroller = () => {
	const [node] = screen.container.queryAll(
		(candidate) => candidate.type === "RCTScrollView",
	);
	if (!node) throw new Error("expected a scroll view");
	return node;
};
const layout = (node: ReturnType<typeof scroller>, x: number, width: number) =>
	fireEvent(node, "layout", { nativeEvent: { layout: { x, width } } });
const layoutRow = () => layout(scroller(), 0, 200);
const layoutContent = () => fireEvent(scroller(), "contentSizeChange", 340, 44);
async function layoutOptions() {
	for (const [index, letter] of LETTERS.entries()) {
		await layout(screen.getByText(letter), index * 70, 60);
	}
}
async function open() {
	await layoutRow();
	await layoutContent();
	await layoutOptions();
}
async function scroll(x: number) {
	await fireEvent.scroll(scroller(), {
		nativeEvent: { contentOffset: { x, y: 0 } },
	});
	await act(async () => {
		jest.advanceTimersByTime(200);
	});
}
const chevron = (side: "start" | "end") =>
	screen.queryByTestId(`rowChevron-${side}`, { includeHiddenElements: true });

beforeEach(() => {
	jest.useFakeTimers();
	scrollTo().mockClear();
	press.mockClear();
});

describe("FadeRow", () => {
	test("brings the chosen option into view at once", async () => {
		await render(<Row chosen="d" />);
		await open();
		expect(scrollTo().mock.calls).toEqual([[{ x: 94, animated: false }]]);
	});

	test("waits for the row and the option in any order", async () => {
		await render(<Row chosen="d" />);
		await layoutOptions();
		await layoutContent();
		expect(scrollTo()).not.toHaveBeenCalled();
		await layoutRow();
		expect(scrollTo().mock.calls).toEqual([[{ x: 94, animated: false }]]);
	});

	test("leaves someone's own scrolling alone", async () => {
		const row = await render(<Row chosen="d" />);
		await open();
		scrollTo().mockClear();
		await scroll(0);
		await row.rerender(<Row chosen="d" />);
		await layoutOptions();
		expect(scrollTo()).not.toHaveBeenCalled();
	});

	test("scrolls again when the choice changes", async () => {
		const row = await render(<Row chosen="d" />);
		await open();
		await scroll(94);
		scrollTo().mockClear();
		await row.rerender(<Row chosen="a" />);
		expect(scrollTo().mock.calls).toEqual([[{ x: 0, animated: true }]]);
	});

	test("starts new contents from the beginning", async () => {
		const row = await render(<Row chosen="" content="one" />);
		await open();
		await scroll(140);
		scrollTo().mockClear();
		await row.rerender(<Row chosen="" content="two" />);
		expect(scrollTo().mock.calls).toEqual([[{ x: 0, animated: false }]]);
	});

	test("shows a chevron only at an end with more", async () => {
		await render(<Row chosen="" />);
		await open();
		expect(chevron("start")).toBeNull();
		expect(chevron("end")).not.toBeNull();
		await scroll(140);
		expect(chevron("start")).not.toBeNull();
		expect(chevron("end")).toBeNull();
	});

	test("scrolls to the first hidden option from its chevron", async () => {
		await render(<Row chosen="" />);
		await open();
		const end = chevron("end");
		if (!end) throw new Error("expected a chevron");
		await fireEvent.press(end);
		expect(scrollTo().mock.calls).toEqual([[{ x: 24, animated: true }]]);
	});

	test("takes no presses on a covered option", async () => {
		await render(<Row chosen="" />);
		await open();
		await fireEvent.press(screen.getByText("c"));
		await fireEvent.press(screen.getByText("b"));
		expect(press.mock.calls).toEqual([["b"]]);
	});

	test("keeps its own choice while a popover inside it has one", async () => {
		await render(
			<FadeRow>
				{LETTERS.map((letter) => (
					<MeasuredItem key={letter} chosen={letter === "d"}>
						{option(letter)}
					</MeasuredItem>
				))}
				<Unmeasured>
					<MeasuredItem chosen>{option("popover")}</MeasuredItem>
				</Unmeasured>
			</FadeRow>,
		);
		await open();
		expect(scrollTo().mock.calls).toEqual([[{ x: 94, animated: false }]]);
	});

	test("brings a group's chosen child into view by its key", async () => {
		await render(
			<FadeRow>
				<FadeGroup style={styles.group} chosenKey="d">
					{false}
					{LETTERS.map(option)}
				</FadeGroup>
			</FadeRow>,
		);
		await layoutRow();
		await layoutContent();
		// The group, then its options inside it.
		const group = screen.getByText("a").parent?.parent?.parent;
		if (!group) throw new Error("expected a group");
		await layout(group, 0, 340);
		await layoutOptions();
		expect(scrollTo().mock.calls).toEqual([[{ x: 94, animated: false }]]);
	});
});

const styles = StyleSheet.create({ group: { flexDirection: "row" } });
