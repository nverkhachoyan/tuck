package expo.modules.sharetarget

import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Parcelable
import android.util.Log
import android.webkit.MimeTypeMap
import android.widget.Toast
import java.io.File
import java.io.IOException
import java.util.Locale
import java.util.UUID

/**
 * Takes a photo shared from another app's share sheet and opens Tuck on it.
 * The photo comes as a content URI that only this activity may read, so it's
 * copied into the cache first, and the app is opened with the copy's name:
 * <scheme>://share?file=<name>, as on iOS.
 */
class ShareActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val intent = intent
    val source = sharedImage(intent)
    if (source == null) {
      Log.w(
        TAG,
        "Couldn't read the shared photo from intent (action=${intent?.action}, type=${intent?.type})",
      )
      failAndFinish()
      return
    }
    val intentType = normalizedMimeType(intent?.type)
    // A large photo, or one a cloud provider fetches, takes a moment to copy.
    Thread {
      val name = try {
        copy(source, intentType)
      } catch (error: Exception) {
        Log.w(TAG, "Couldn't copy the shared photo", error)
        null
      }
      runOnUiThread {
        if (name != null) {
          if (openApp(name)) {
            finish()
          } else {
            File(File(cacheDir, FOLDER), name).delete()
            failAndFinish()
          }
        } else {
          failAndFinish()
        }
      }
    }.start()
  }

  private fun failAndFinish() {
    // Show before finishing so Android 12+ sees the activity in the foreground,
    // using the application context since this activity ends right away.
    Toast.makeText(applicationContext, FAILURE_MESSAGE, Toast.LENGTH_LONG).show()
    finish()
  }

  private fun sharedImage(intent: Intent?): Uri? {
    if (intent == null || intent.action != Intent.ACTION_SEND) return null
    val intentType = normalizedMimeType(intent.type)
    if (intentType != null && !isImageMimeType(intentType)) return null
    val stream = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
    } else {
      @Suppress("DEPRECATION")
      intent.getParcelableExtra<Parcelable>(Intent.EXTRA_STREAM) as? Uri
    }
    return stream ?: intent.clipData?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.uri
  }

  private fun copy(source: Uri, intentType: String?): String {
    val resolvedType = normalizedMimeType(contentResolver.getType(source))
    if (resolvedType != null && !isImageMimeType(resolvedType) && resolvedType != OCTET_STREAM) {
      throw IllegalArgumentException("Unsupported shared photo type: $resolvedType")
    }
    val input = contentResolver.openInputStream(source)
      ?: throw IllegalStateException("No stream for $source")
    return input.use { stream ->
      val folder = File(cacheDir, FOLDER)
      if (!folder.isDirectory && !folder.mkdirs()) {
        throw IOException("Couldn't create $FOLDER directory")
      }
      val ext = extensionFor(resolvedType, intentType)
      val name = "${UUID.randomUUID()}.$ext"
      val target = File(folder, name)
      try {
        val copied = target.outputStream().use { output ->
          stream.copyTo(output)
        }
        if (copied <= 0L) {
          throw IOException("Shared photo is empty")
        }
      } catch (error: Throwable) {
        target.delete()
        throw error
      }
      // Replaces the last photo shared, which the app deletes once it's read it
      // but may not have if it couldn't open.
      folder.listFiles()?.forEach { existing ->
        if (existing != target) existing.deleteRecursively()
      }
      name
    }
  }

  private fun openApp(name: String): Boolean {
    val scheme = try {
      val info = packageManager.getActivityInfo(componentName, PackageManager.GET_META_DATA)
      info.metaData?.getString(SCHEME)
    } catch (error: Exception) {
      Log.w(TAG, "Couldn't read app scheme for shared photo", error)
      return false
    }
    if (scheme.isNullOrBlank()) {
      Log.w(TAG, "Missing $SCHEME metadata")
      return false
    }
    val url = Uri.Builder()
      .scheme(scheme)
      .authority("share")
      .appendQueryParameter("file", name)
      .build()
    // The main activity takes the link like any other, as its launch URL or
    // a new intent if it's running.
    return try {
      startActivity(
        Intent(Intent.ACTION_VIEW, url)
          .setPackage(packageName)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      )
      true
    } catch (error: Exception) {
      Log.w(TAG, "Couldn't open Tuck for the shared photo", error)
      false
    }
  }

  private fun normalizedMimeType(type: String?): String? =
    type?.substringBefore(';')?.trim()?.lowercase(Locale.ROOT)?.takeIf { it.isNotEmpty() }

  private fun isImageMimeType(type: String): Boolean = type.startsWith("image/")

  private fun extensionFor(resolvedType: String?, intentType: String?): String {
    val mime = resolvedType?.takeUnless { it == OCTET_STREAM } ?: intentType
    val ext = mime?.let { MimeTypeMap.getSingleton().getExtensionFromMimeType(it) }
    return ext?.takeIf { EXTENSION_PATTERN.matches(it) } ?: "jpg"
  }

  companion object {
    private const val TAG = "ShareActivity"

    // Matches the home screen's failure copy in src/screens/home/useHomeProjects.ts.
    private const val FAILURE_MESSAGE = "Couldn't open the shared photo"

    private const val OCTET_STREAM = "application/octet-stream"

    // Must satisfy `NAME` in src/photos/sharedPhoto.ts.
    private val EXTENSION_PATTERN = Regex("\\w+")

    // Also named in src/photos/sharedPhoto.ts and the iOS share extension.
    private const val FOLDER = "shared-photos"

    // Set by the config plugin, from app.json's scheme.
    private const val SCHEME = "expo.modules.sharetarget.SCHEME"
  }
}
