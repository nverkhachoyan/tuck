import { expect, test } from "@jest/globals";
import { Editor } from "@/editor";

// Guards `jest/setup.js`, which has to stand in for every native module that
// the editor imports.
test("the whole editor loads", () => {
	expect(Editor).toBeDefined();
});
