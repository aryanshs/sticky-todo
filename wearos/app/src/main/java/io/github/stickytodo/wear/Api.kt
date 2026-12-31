package io.github.stickytodo.wear

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.TimeUnit

/** Client for the Study Tracker backend (GitHub-style heatmap dashboard). */
class Api(private val prefs: Prefs) {
    private val client = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .build()
    private val jsonType = "application/json; charset=utf-8".toMediaType()

    private fun base(): String = prefs.serverUrl.trim().trimEnd('/')

    private fun requestBuilder(path: String): Request.Builder {
        val b = Request.Builder().url(base() + path)
        if (prefs.apiKey.isNotBlank()) b.addHeader("X-Study-Key", prefs.apiKey.trim())
        return b
    }

    fun connect(serverUrl: String, key: String): String {
        prefs.serverUrl = serverUrl.trim().trimEnd('/')
        prefs.apiKey = key.trim()
        if (prefs.serverUrl.isBlank()) return "Set a server URL first"
        client.newCall(requestBuilder("/api/config").get().build()).execute().use { res ->
            val text = res.body?.string().orEmpty()
            if (!res.isSuccessful) return "Connect failed: ${errMsg(text, res.code)}"
            val cfg = JSONObject(text)
            if (cfg.optBoolean("auth_required_for_writes") && prefs.apiKey.isBlank()) {
                return "API key required by server"
            }
            return "Connected to Study Tracker"
        }
    }

    fun logSession(subject: String, minutes: Int): String {
        val now = System.currentTimeMillis()
        val seconds = minutes * 60
        val session = JSONObject()
            .put("id", UUID.randomUUID().toString())
            .put("subject", subject)
            .put("date", LocalDate.now().toString())
            .put("minutes", minutes)
            .put("notes", "")
            .put("source", "wearos")

        prefs.addPending(session.toString())
        return syncPending()
    }

    fun syncPending(): String {
        val pending = prefs.pendingArray()
        if (pending.length() == 0) return "All sessions synced"
        if (prefs.apiKey.isBlank()) return "Saved locally (no API key set)"
        if (base().isBlank()) return "Saved locally (no server URL)"

        val body = JSONObject()
            .put("device", "wearos")
            .put("sessions", pending)
            .toString()
            .toRequestBody(jsonType)
        val req = requestBuilder("/api/sessions/sync").post(body).build()
        client.newCall(req).execute().use { res ->
            val text = res.body?.string().orEmpty()
            if (!res.isSuccessful) return "Saved locally (sync failed: ${errMsg(text, res.code)})"
            prefs.clearPending()
            return "Synced ${pending.length()} session(s) to heatmap"
        }
    }

    private fun errMsg(text: String, code: Int): String {
        return try {
            val e = JSONObject(text).optString("error")
            if (e.isNotBlank()) e else "HTTP $code"
        } catch (_: Exception) {
            "HTTP $code"
        }
    }
}
