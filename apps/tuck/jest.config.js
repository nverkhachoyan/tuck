const preset = require("jest-expo/jest-preset");

const SOURCE = "\\.[jt]sx?$";
const [babelJest, babelOptions] = preset.transform[SOURCE];

/** @type {import("jest").Config} */
module.exports = {
	preset: "jest-expo",
	testMatch: ["<rootDir>/{src,modules}/**/__tests__/*.test.{ts,tsx}"],
	moduleNameMapper: {
		"^@/(.*)$": "<rootDir>/src/$1",
		"^emoji-font$": "<rootDir>/modules/emoji-font",
		"^image-analysis$": "<rootDir>/modules/image-analysis",
		"^process-memory$": "<rootDir>/modules/process-memory",
	},
	transform: {
		// Metro passes the engine and jest-expo doesn't, which would compile the
		// code for an older engine than the app's.
		[SOURCE]: [
			babelJest,
			{ ...babelOptions, caller: { ...babelOptions.caller, engine: "hermes" } },
		],
	},
	testEnvironment: "<rootDir>/jest/environment.js",
	setupFiles: ["react-native-gesture-handler/jestSetup.js"],
	setupFilesAfterEnv: ["<rootDir>/jest/setup.js"],
	// Jest's sandbox makes each global lookup slow enough to fail the hit-test
	// scaling test.
	sandboxInjectedGlobals: ["Math"],
	restoreMocks: true,
};
