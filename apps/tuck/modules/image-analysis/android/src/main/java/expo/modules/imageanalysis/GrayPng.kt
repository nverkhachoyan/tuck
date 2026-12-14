package expo.modules.imageanalysis

import android.net.Uri
import java.io.BufferedOutputStream
import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.util.UUID
import java.util.zip.CRC32
import java.util.zip.Deflater
import java.util.zip.DeflaterOutputStream

// A grayscale PNG of `values`, one byte a pixel. Android's own encoder takes
// only color bitmaps and is slow at mask sizes, so the rows are deflated here
// with filter type 0: the file lives only until the editor reads it.
internal fun writeGrayPng(
	cacheDir: File,
	prefix: String,
	values: ByteArray,
	width: Int,
	height: Int,
): SubjectMaskRecord {
	val rows = ByteArray((width + 1) * height)
	for (row in 0 until height) {
		System.arraycopy(values, row * width, rows, row * (width + 1) + 1, width)
	}
	val deflater = Deflater(Deflater.BEST_SPEED)
	val compressed = ByteArrayOutputStream()
	try {
		DeflaterOutputStream(compressed, deflater).use { it.write(rows) }
	} finally {
		deflater.end()
	}
	val file = File(cacheDir, "$prefix-${UUID.randomUUID()}.png")
	DataOutputStream(BufferedOutputStream(FileOutputStream(file))).use { out ->
		out.write(byteArrayOf(-119, 80, 78, 71, 13, 10, 26, 10))
		fun chunk(type: String, data: ByteArray) {
			val name = type.toByteArray(Charsets.US_ASCII)
			out.writeInt(data.size)
			out.write(name)
			out.write(data)
			out.writeInt(CRC32().apply { update(name); update(data) }.value.toInt())
		}
		chunk("IHDR", ByteBuffer.allocate(13).putInt(width).putInt(height).put(byteArrayOf(8, 0, 0, 0, 0)).array())
		chunk("IDAT", compressed.toByteArray())
		chunk("IEND", ByteArray(0))
	}
	return SubjectMaskRecord(Uri.fromFile(file).toString(), width.toDouble(), height.toDouble())
}
