/* globals jest */

// Skia's own mock draws with CanvasKit, but leaves out offscreen drawing and
// can't read `Gray_8` pixels, which native Skia can.
jest.mock("react-native-skia", () => {
	const Skia = {
		...require("react-native-skia/lib/module/mock").Mock(global.CanvasKit),
		...require("react-native-skia/lib/module/renderer/Offscreen"),
	};
	const { ColorType, AlphaType, JsiSkImage } = Skia;
	const { readPixels } = JsiSkImage.prototype;
	JsiSkImage.prototype.readPixels = async function (
		x,
		y,
		info = this.getImageInfo(),
	) {
		if (info.colorType !== ColorType.Gray_8) {
			return readPixels.call(this, x, y, info);
		}
		const rgba = await readPixels.call(this, x, y, {
			...info,
			colorType: ColorType.RGBA_8888,
			alphaType: AlphaType.Unpremul,
		});
		return rgba?.filter((_, i) => i % 4 === 0);
	};
	return Skia;
});

// Jest takes Skia's iOS files, and this one needs the native module.
jest.mock("react-native-skia/lib/module/sksg/Container.native", () =>
	jest.requireActual("react-native-skia/lib/module/sksg/Container.js"),
);

// A device that can detect everything, and finds nothing unless a test says so.
jest.mock("../modules/image-analysis/src/ImageAnalysisModule", () => ({
	__esModule: true,
	default: {
		isAvailable: jest.fn(() => true),
		canSelectObjects: jest.fn(() => true),
		imageSize: jest.fn(),
		detectFaces: jest.fn(async (_uri, tiles) => tiles.map(() => [])),
		detectText: jest.fn(async () => []),
		subjectMask: jest.fn(async () => null),
		prepareObjects: jest.fn(async () => {}),
		objectMasks: jest.fn(async () => null),
		releaseObjects: jest.fn(async () => {}),
		fillHole: jest.fn(async (pixels) => pixels),
		releaseHoleFiller: jest.fn(async () => {}),
	},
}));

jest.mock("react-native-worklets", () =>
	require("react-native-worklets/src/mock"),
);
jest.mock("react-native-reanimated", () =>
	require("react-native-reanimated/mock"),
);
// Its mock still loads this, which needs the native module.
jest.mock("react-native-reanimated/src/initializers", () => ({
	initializeReanimatedModule: () => {},
}));
