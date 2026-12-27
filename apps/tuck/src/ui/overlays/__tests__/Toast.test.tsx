import { afterEach, describe, expect, jest, test } from "@jest/globals";
import { fireEvent, render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import * as Reanimated from "react-native-reanimated";
import { clampNoticeBottom, NOTICE_TOP_MARGIN, Toast } from "../Toast";

describe("clampNoticeBottom", () => {
	test("leaves bottom unchanged when availableHeight is omitted or room is ample", () => {
		expect(clampNoticeBottom({ bottom: 216, overlayHeight: 44 })).toBe(216);
		expect(
			clampNoticeBottom({
				bottom: 216,
				overlayHeight: 44,
				availableHeight: 788,
			}),
		).toBe(216);
		expect(
			clampNoticeBottom({
				bottom: 216,
				overlayHeight: 44,
				availableHeight: 611,
			}),
		).toBe(216);
	});

	test("clamps below the header on short viewports with tall trays or wrapped toasts", () => {
		// 390x667 phone: 56 pt header -> 611 pt stage.
		expect(
			clampNoticeBottom({
				bottom: 590,
				overlayHeight: 44,
				availableHeight: 611,
			}),
		).toBe(611 - 44 - NOTICE_TOP_MARGIN);

		// 320x568 phone: 56 pt header -> 512 pt stage, two-line wrapped toast (60 pt).
		expect(
			clampNoticeBottom({
				bottom: 480,
				overlayHeight: 60,
				availableHeight: 512,
			}),
		).toBe(512 - 60 - NOTICE_TOP_MARGIN);
	});

	test("never returns a negative offset even in a tiny container", () => {
		expect(
			clampNoticeBottom({
				bottom: 100,
				overlayHeight: 60,
				availableHeight: 40,
			}),
		).toBe(0);
		expect(clampNoticeBottom({ bottom: -10, overlayHeight: 44 })).toBe(0);
	});
});

describe("Toast", () => {
	afterEach(() => {
		jest.restoreAllMocks();
	});

	test("renders message, two actions, and dismiss button, and fires callbacks", async () => {
		const onInclude = jest.fn();
		const onUndo = jest.fn();
		const onDismiss = jest.fn();
		const { getByText, getByLabelText } = await render(
			<Toast
				message="Redaction left out"
				secondAction={{ label: "Include", onPress: onInclude }}
				action={{ label: "Undo", onPress: onUndo }}
				onDismiss={onDismiss}
				inset={{ left: 0, right: 0, bottom: 216, availableHeight: 788 }}
			/>,
		);

		await fireEvent.press(getByText("Include"));
		await fireEvent.press(getByText("Undo"));
		await fireEvent.press(getByLabelText("Dismiss"));

		expect(onInclude).toHaveBeenCalledTimes(1);
		expect(onUndo).toHaveBeenCalledTimes(1);
		expect(onDismiss).toHaveBeenCalledTimes(1);
	});

	test("clamps bottom using measured toast height so it stays below the header", async () => {
		const { getByText } = await render(
			<Toast
				message="Redaction left out"
				inset={{ left: 0, right: 0, bottom: 500, availableHeight: 512 }}
			/>,
		);
		const textNode = getByText("Redaction left out");
		const animatedToast = textNode.parent;
		const area = animatedToast?.parent;
		if (!animatedToast || !area) {
			throw new Error("expected Toast container hierarchy");
		}

		// Before layout: uses 44 pt min height -> 512 - 44 - 8 = 460.
		expect(StyleSheet.flatten(area.props.style).bottom).toBe(
			512 - 44 - NOTICE_TOP_MARGIN,
		);

		// After wrapping to 62 pt: clamps further down -> 512 - 62 - 8 = 442.
		await fireEvent(animatedToast, "layout", {
			nativeEvent: { layout: { x: 0, y: 0, width: 280, height: 62 } },
		});
		expect(StyleSheet.flatten(area.props.style).bottom).toBe(
			512 - 62 - NOTICE_TOP_MARGIN,
		);
	});

	test("animates bottom inset transitions normally and skips timing with reduced motion", async () => {
		const timingSpy = jest.spyOn(Reanimated, "withTiming");
		const { rerender, getByText } = await render(
			<Toast
				message="Style copied"
				inset={{ left: 0, right: 0, bottom: 170, availableHeight: 788 }}
			/>,
		);
		const callsAtMount = timingSpy.mock.calls.length;

		await rerender(
			<Toast
				message="Style copied"
				inset={{ left: 0, right: 0, bottom: 216, availableHeight: 788 }}
			/>,
		);
		expect(timingSpy.mock.calls.length).toBeGreaterThan(callsAtMount);
		const area = getByText("Style copied").parent?.parent;
		expect(StyleSheet.flatten(area?.props.style).bottom).toBe(216);

		jest.restoreAllMocks();
		jest.spyOn(Reanimated, "useReducedMotion").mockReturnValue(true);
		const reducedTimingSpy = jest.spyOn(Reanimated, "withTiming");
		const reduced = await render(
			<Toast
				message="Style copied"
				inset={{ left: 0, right: 0, bottom: 170, availableHeight: 788 }}
			/>,
		);
		await reduced.rerender(
			<Toast
				message="Style copied"
				inset={{ left: 0, right: 0, bottom: 216, availableHeight: 788 }}
			/>,
		);
		expect(reducedTimingSpy).not.toHaveBeenCalled();
	});
});
