import ExpoModulesCore
import Foundation
import onnxruntime_objc

/// Paints in a hole with MI-GAN, as `holeFillWorker.js` does on web.
/// Not thread-safe: the module calls it from one queue.
final class HoleFiller {
	private static let side = 512
	private static let count = side * side

	private var session: ORTSession?

	/// `pixels` is a square of RGBA whose alpha is 0 in the hole. Returns the
	/// square as the network paints it, hole and all.
	func fill(_ pixels: Data) throws -> Data {
		let count = Self.count
		guard pixels.count == count * 4 else {
			throw HoleFillException("The image has the wrong size")
		}
		// Whether each pixel is kept, less a half, then its colors from -1 to 1,
		// each in a plane of its own, with the hole blank.
		let input = NSMutableData(length: count * 4 * MemoryLayout<Float>.size)!
		let planes = input.mutableBytes.assumingMemoryBound(to: Float.self)
		pixels.withUnsafeBytes { (rgba: UnsafeRawBufferPointer) in
			for i in 0..<count {
				let kept = rgba[i * 4 + 3] != 0
				planes[i] = kept ? 0.5 : -0.5
				for channel in 0..<3 {
					planes[(channel + 1) * count + i] = kept ? Float(rgba[i * 4 + channel]) / 127.5 - 1 : 0
				}
			}
		}
		let tensor = try ORTValue(
			tensorData: input,
			elementType: .float,
			shape: [1, 4, Self.side, Self.side].map { NSNumber(value: $0) }
		)
		let output = try loadSession().run(withInputs: ["input": tensor], outputNames: ["output"], runOptions: nil)
		guard let painted = try output["output"]?.tensorData() else {
			throw HoleFillException("The model returned nothing")
		}
		let colors = painted.bytes.assumingMemoryBound(to: Float.self)
		var filled = Data(count: count * 4)
		filled.withUnsafeMutableBytes { (rgba: UnsafeMutableRawBufferPointer) in
			for i in 0..<count {
				for channel in 0..<3 {
					let value = colors[channel * count + i] * 127.5 + 127.5
					rgba[i * 4 + channel] = UInt8(min(255, max(0, value)).rounded())
				}
				rgba[i * 4 + 3] = 255
			}
		}
		return filled
	}

	func release() {
		session = nil
	}

	private func loadSession() throws -> ORTSession {
		if let session { return session }
		guard let path = OnnxRuntime.modelPath("migan_fill", in: "MIGAN") else {
			throw HoleFillException("The model isn't in the app")
		}
		#if targetEnvironment(simulator)
			let options = try ORTSessionOptions()
		#else
			let options = try OnnxRuntime.coreMLOptions(cache: "migan")
		#endif
		let loaded = try ORTSession(env: OnnxRuntime.env(), modelPath: path, sessionOptions: options)
		session = loaded
		return loaded
	}
}

final class HoleFillException: GenericException<String>, @unchecked Sendable {
	override var reason: String {
		"Couldn't fill the hole: \(param)"
	}
}
