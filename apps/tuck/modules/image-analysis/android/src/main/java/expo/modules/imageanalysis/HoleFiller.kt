package expo.modules.imageanalysis

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.content.Context
import expo.modules.kotlin.exception.CodedException
import java.nio.FloatBuffer
import kotlin.math.roundToInt

private const val SIDE = 512
private const val COUNT = SIDE * SIDE

// Paints in a hole with MI-GAN, as `holeFillWorker.js` does on web. Not
// thread-safe: the module calls it from one thread.
internal class HoleFiller(private val context: Context) {
	private val env = OrtEnvironment.getEnvironment().apply { setTelemetry(false) }
	private var session: OrtSession? = null

	// `pixels` is a square of RGBA whose alpha is 0 in the hole. Returns the
	// square as the network paints it, hole and all.
	fun fill(pixels: ByteArray): ByteArray {
		if (pixels.size != COUNT * 4) throw HoleFillException("The image has the wrong size")
		// Whether each pixel is kept, less a half, then its colors from -1 to 1,
		// each in a plane of its own, with the hole blank.
		val planes = FloatArray(COUNT * 4)
		for (i in 0 until COUNT) {
			val kept = pixels[i * 4 + 3].toInt() != 0
			planes[i] = if (kept) 0.5f else -0.5f
			if (!kept) continue
			for (channel in 0 until 3) {
				planes[(channel + 1) * COUNT + i] = (pixels[i * 4 + channel].toInt() and 0xFF) / 127.5f - 1
			}
		}
		val colors = FloatArray(COUNT * 3)
		val shape = longArrayOf(1, 4, SIDE.toLong(), SIDE.toLong())
		OnnxTensor.createTensor(env, FloatBuffer.wrap(planes), shape).use { input ->
			loadSession().run(mapOf("input" to input), setOf("output")).use { result ->
				(result.get(0) as OnnxTensor).floatBuffer.get(colors)
			}
		}
		val filled = ByteArray(COUNT * 4)
		for (i in 0 until COUNT) {
			for (channel in 0 until 3) {
				val value = colors[channel * COUNT + i] * 127.5f + 127.5f
				filled[i * 4 + channel] = value.coerceIn(0f, 255f).roundToInt().toByte()
			}
			filled[i * 4 + 3] = -1
		}
		return filled
	}

	fun release() {
		session?.close()
		session = null
	}

	private fun loadSession(): OrtSession {
		session?.let { return it }
		val model = context.assets.open("migan/migan_fill.onnx").use { it.readBytes() }
		// With either on, a run takes nearly twice the memory, and no less time.
		val options = OrtSession.SessionOptions().apply {
			setCPUArenaAllocator(false)
			setMemoryPatternOptimization(false)
		}
		return env.createSession(model, options).also { session = it }
	}
}

class HoleFillException(message: String) : CodedException("Couldn't fill the hole: $message")
