package io.github.stickytodo.wear

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlin.math.max

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val prefs = Prefs(this)
        val api = Api(prefs)
        setContent { WearApp(prefs, api) }
    }
}

enum class Screen { HOME, LOG, SETTINGS }

@Composable
fun WearApp(prefs: Prefs, api: Api) {
    var screen by remember { mutableStateOf(Screen.HOME) }
    var status by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val listState = rememberScalingLazyListState()

    val darkBg = Color(0xFF1A1A1A)
    val accent = Color(0xFFE8C547)

    Scaffold(
        timeText = { TimeText() },
        vignette = { Vignette(vignettePosition = VignettePosition.TopAndBottom) },
        positionIndicator = { PositionIndicator(scalingLazyListState = listState) }
    ) {
        ScalingLazyColumn(
            modifier = Modifier.fillMaxSize().background(darkBg),
            state = listState,
            horizontalAlignment = Alignment.CenterHorizontally,
            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 28.dp)
        ) {
            item { Text("Sticky Todo", color = accent, fontSize = 14.sp, textAlign = TextAlign.Center) }
            item { Spacer(Modifier.height(4.dp)) }

            when (screen) {
                Screen.HOME -> {
                    item {
                        Text(if (prefs.apiKey.isNotBlank()) "Study Tracker connected" else "Set API key in Settings",
                            fontSize = 10.sp, color = Color(0xFFCCCCCC), textAlign = TextAlign.Center)
                    }
                    item { Chip(label = { Text("Log study") }, onClick = { screen = Screen.LOG }, colors = ChipDefaults.primaryChipColors(), modifier = Modifier.fillMaxWidth()) }
                    item { Chip(label = { Text(if (busy) "Syncing..." else "Sync now") }, onClick = {
                        busy = true; status = "Syncing..."
                        scope.launch {
                            val res = runCatching { withContext(Dispatchers.IO) { api.syncPending() } }
                                .getOrElse { "Sync error: ${it.message}" }
                            status = res; busy = false
                        }
                    }, colors = ChipDefaults.secondaryChipColors(), modifier = Modifier.fillMaxWidth(), enabled = !busy) }
                    item { Chip(label = { Text("Server / API key") }, onClick = { screen = Screen.SETTINGS }, colors = ChipDefaults.secondaryChipColors(), modifier = Modifier.fillMaxWidth()) }
                    item { Text("Pending: ${prefs.pendingArray().length()}", fontSize = 9.sp, color = Color(0xFF999999)) }
                    if (status.isNotBlank()) item { Text(status, fontSize = 10.sp, color = Color(0xFFBBDDBB), textAlign = TextAlign.Center) }
                }

                Screen.LOG -> {
                    item { Text("Quick log", fontSize = 12.sp, color = Color.White) }
                    val subjects = listOf("R / Data Science", "German", "Reading", "Other")
                    var subject by remember { mutableStateOf(subjects.first()) }
                    var minutes by remember { mutableStateOf(25) }

                    item {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly, verticalAlignment = Alignment.CenterVertically) {
                            CompactChip(label = { Text("<") }, onClick = { val i = subjects.indexOf(subject); subject = subjects[(i - 1 + subjects.size) % subjects.size] })
                            Text(subject, color = Color.White, fontSize = 11.sp)
                            CompactChip(label = { Text(">") }, onClick = { val i = subjects.indexOf(subject); subject = subjects[(i + 1) % subjects.size] })
                        }
                    }
                    item {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly, verticalAlignment = Alignment.CenterVertically) {
                            CompactChip(label = { Text("-5") }, onClick = { minutes = max(5, minutes - 5) })
                            Text("${minutes}m", color = accent, fontSize = 16.sp)
                            CompactChip(label = { Text("+5") }, onClick = { minutes = minutes + 5 })
                        }
                    }
                    item { Chip(label = { Text(if (busy) "Saving..." else "Save to heatmap") }, onClick = {
                        busy = true
                        scope.launch {
                            val res = runCatching { withContext(Dispatchers.IO) { api.logSession(subject, minutes) } }
                                .getOrElse { "Saved locally (error: ${it.message})" }
                            status = res
                            busy = false
                            screen = Screen.HOME
                        }
                    }, colors = ChipDefaults.primaryChipColors(), modifier = Modifier.fillMaxWidth(), enabled = !busy) }
                    item { Chip(label = { Text("Back") }, onClick = { screen = Screen.HOME }, colors = ChipDefaults.secondaryChipColors(), modifier = Modifier.fillMaxWidth()) }
                }

                Screen.SETTINGS -> {
                    var server by remember { mutableStateOf(prefs.serverUrl) }
                    var key by remember { mutableStateOf(prefs.apiKey) }

                    item { Text("Server / API key", fontSize = 12.sp, color = Color.White) }
                    item { Field("Server URL", server) { server = it } }
                    item { Field("API key (STUDY_KEY)", key) { key = it } }
                    item { Chip(label = { Text(if (busy) "Testing..." else "Connect & test") }, onClick = {
                        busy = true; status = "Testing..."
                        scope.launch {
                            val res = runCatching { withContext(Dispatchers.IO) { api.connect(server, key) } }
                                .getOrElse { "Error: ${it.message}" }
                            status = res
                            busy = false
                        }
                    }, colors = ChipDefaults.primaryChipColors(), modifier = Modifier.fillMaxWidth(), enabled = !busy) }
                    item { Chip(label = { Text("Clear key") }, onClick = {
                        prefs.apiKey = ""; key = ""; status = "Key cleared."
                    }, colors = ChipDefaults.secondaryChipColors(), modifier = Modifier.fillMaxWidth()) }
                    if (status.isNotBlank()) item { Text(status, fontSize = 9.sp, color = Color(0xFFBBDDBB), textAlign = TextAlign.Center) }
                    item { Chip(label = { Text("Back") }, onClick = { screen = Screen.HOME }, colors = ChipDefaults.secondaryChipColors(), modifier = Modifier.fillMaxWidth()) }
                    item { Text("Your personal Study Tracker key", fontSize = 8.sp, color = Color(0xFF888888), textAlign = TextAlign.Center) }
                }
            }
        }
    }
}

@Composable
fun Field(label: String, value: String, onChange: (String) -> Unit) {
    Column(Modifier.fillMaxWidth().padding(vertical = 2.dp)) {
        Text(label, fontSize = 8.sp, color = Color(0xFFAAAAAA))
        BasicTextField(
            value = value,
            onValueChange = onChange,
            singleLine = true,
            textStyle = TextStyle(color = Color.White, fontSize = 11.sp),
            cursorBrush = SolidColor(Color(0xFFE8C547)),
            modifier = Modifier
                .fillMaxWidth()
                .background(Color(0xFF2A2A2A), shape = RoundedCornerShape(6.dp))
                .padding(8.dp)
        )
    }
}
