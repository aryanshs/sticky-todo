package io.github.stickytodo.wear

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

class Prefs(context: Context) {
    private val sp = context.getSharedPreferences("sticky_todo_wear", Context.MODE_PRIVATE)

    var serverUrl: String
        get() = sp.getString("serverUrl", "http://datascience-box.taild8e2dd.ts.net:8099") ?: ""
        set(v) = sp.edit().putString("serverUrl", v).apply()

    var apiKey: String
        get() = sp.getString("apiKey", "") ?: ""
        set(v) = sp.edit().putString("apiKey", v).apply()

    var pendingSessions: String
        get() = sp.getString("pendingSessions", "[]") ?: "[]"
        set(v) = sp.edit().putString("pendingSessions", v).apply()

    fun addPending(sessionJson: String) {
        val arr = JSONArray(pendingSessions)
        arr.put(JSONObject(sessionJson))
        pendingSessions = arr.toString()
    }

    fun pendingArray(): JSONArray = try { JSONArray(pendingSessions) } catch (_: Exception) { JSONArray() }

    fun clearPending() { pendingSessions = "[]" }
}
