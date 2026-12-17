package expo.modules.emojifont

import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.content.pm.ProviderInfo
import android.content.pm.Signature
import android.util.Log
import androidx.core.provider.FontRequest
import androidx.core.provider.FontsContractCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.FileInputStream
import java.io.IOException

private const val TAG = "EmojiFont"
private const val INTENT_LOAD_EMOJI_FONT = "androidx.content.action.LOAD_EMOJI_FONT"
private const val DEFAULT_EMOJI_QUERY = "emojicompat-emoji-font"

class EmojiFontModule : Module() {
	override fun definition() = ModuleDefinition {
		Name("EmojiFont")

		AsyncFunction("loadEmojiFont") {
			val context = appContext.reactContext ?: return@AsyncFunction null
			readEmojiFont(context)
		}
	}

	private fun readEmojiFont(context: Context): ByteArray? {
		return try {
			val request = defaultEmojiFontRequest(context) ?: return null
			val result = FontsContractCompat.fetchFonts(context, null, request)
			if (result.statusCode != FontsContractCompat.FontFamilyResult.STATUS_OK) {
				Log.w(TAG, "Emoji font query failed with status ${result.statusCode}")
				return null
			}
			val font = result.fonts.firstOrNull {
				it.resultCode == FontsContractCompat.Columns.RESULT_CODE_OK
			} ?: return null
			context.contentResolver.openFileDescriptor(font.uri, "r")?.use { descriptor ->
				FileInputStream(descriptor.fileDescriptor).use { it.readBytes() }
			}
		} catch (error: PackageManager.NameNotFoundException) {
			Log.w(TAG, "Emoji font provider package not found", error)
			null
		} catch (error: IOException) {
			Log.w(TAG, "Could not read emoji font file", error)
			null
		} catch (error: SecurityException) {
			Log.w(TAG, "No permission to read emoji font", error)
			null
		} catch (error: RuntimeException) {
			Log.w(TAG, "Could not load emoji font", error)
			null
		}
	}

	private fun defaultEmojiFontRequest(context: Context): FontRequest? {
		val packageManager = context.packageManager
		val provider = findSystemEmojiProvider(packageManager) ?: return null
		val signatures = signingSignatures(packageManager, provider.packageName)
		if (signatures.isEmpty()) return null
		return FontRequest(
			provider.authority,
			provider.packageName,
			DEFAULT_EMOJI_QUERY,
			listOf(signatures.map { it.toByteArray() }),
		)
	}

	private fun findSystemEmojiProvider(packageManager: PackageManager): ProviderInfo? {
		val providers = packageManager.queryIntentContentProviders(
			Intent(INTENT_LOAD_EMOJI_FONT),
			0,
		)
		return providers
			.mapNotNull { it.providerInfo }
			.firstOrNull { provider ->
				val flags = provider.applicationInfo?.flags ?: 0
				(flags and ApplicationInfo.FLAG_SYSTEM) == ApplicationInfo.FLAG_SYSTEM
			}
	}

	// FontsContractCompat verifies provider certificates via GET_SIGNATURES,
	// which returns the active signer only; GET_SIGNING_CERTIFICATES includes
	// rotated history on Play services and fails with STATUS_WRONG_CERTIFICATES.
	@Suppress("DEPRECATION")
	private fun signingSignatures(
		packageManager: PackageManager,
		packageName: String,
	): Array<Signature> {
		val info = packageManager.getPackageInfo(packageName, PackageManager.GET_SIGNATURES)
		return info.signatures ?: emptyArray()
	}
}
