import { describe, expect, test } from "@jest/globals";
import { parseProjectLink } from "../projectRoute";

describe("parseProjectLink", () => {
	test.each([
		["tuck://projects/abc-123", { id: "abc-123", export: false }],
		["tuck://projects/abc-123/", { id: "abc-123", export: false }],
		[
			"tuck://projects/abc-123?from=widget#top",
			{ id: "abc-123", export: false },
		],
		["tuck:///projects/abc-123", { id: "abc-123", export: false }],
		["/projects/abc-123", { id: "abc-123", export: false }],
		["/projects/abc-123?foo=1", { id: "abc-123", export: false }],
		[
			"https://www.tuck.tools/projects/abc-123",
			{ id: "abc-123", export: false },
		],
		["tuck://projects/abc%20def", { id: "abc def", export: false }],
		["tuck://projects/abc-123/export", { id: "abc-123", export: true }],
		["/projects/abc-123/export/", { id: "abc-123", export: true }],
	])("parses %s", (url, expected) => {
		expect(parseProjectLink(url)).toEqual(expected);
	});

	test.each([
		"",
		"/",
		"tuck://",
		"tuck://projects",
		"tuck://projects/",
		"tuck://projects/abc-123/unknown",
		"tuck://projects/%E0%A4%A",
		"tuck://share?file=photo-1.png",
		"tuck://settings",
		"exp+tuck://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081",
		"https://www.tuck.tools/settings",
		"https://www.tuck.tools",
	])("ignores non-project URL %s", (url) => {
		expect(parseProjectLink(url)).toBeNull();
	});
});
