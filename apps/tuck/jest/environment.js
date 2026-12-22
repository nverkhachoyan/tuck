const { dirname } = require("node:path");
const NativeEnvironment = require(
	require("jest-expo/jest-preset").testEnvironment,
);

const skia = dirname(require.resolve("react-native-skia/package.json"));
const CanvasKitInit = require(
	require.resolve("canvaskit-wasm/bin/full/canvaskit", { paths: [skia] }),
);

// One CanvasKit per Jest worker: this module outlives each test file.
const canvasKit = CanvasKitInit({}).then((CanvasKit) => {
	// It checks for its own realm's arrays, which a test file's aren't.
	const { MakeLinearGradient } = CanvasKit.Shader;
	CanvasKit.Shader.MakeLinearGradient = (start, end, colors, ...rest) =>
		MakeLinearGradient(
			start,
			end,
			Float32Array.from(colors.flatMap((color) => [...color])),
			...rest,
		);
	return CanvasKit;
});

// `react-native-skia/jestEnv.js` sets the same global, but on Node's plain
// environment, which drops the React Native one.
module.exports = class SkiaEnvironment extends NativeEnvironment {
	async setup() {
		await super.setup();
		this.global.CanvasKit = await canvasKit;
	}
};
