package dev.wristnav.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.wristnav.app.bridge.BridgeServer
import dev.wristnav.app.bridge.BridgeState
import kotlinx.coroutines.delay

private val Navy = Color(0xFF0B1220)
private val CardNavy = Color(0xFF111C2E)
private val Cyan = Color(0xFF22D3EE)
private val Muted = Color(0xFF94A3B8)
private val Good = Color(0xFF22C55E)
private val Bad = Color(0xFFEF4444)

class MainActivity : ComponentActivity() {

    private val state = BridgeState()
    private var server: BridgeServer? = null
    private var serverError: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        server = try {
            BridgeServer(state).also {
                it.start(5_000, false)
                state.markStarted()
            }
        } catch (error: Exception) {
            serverError = error.message ?: "could not start bridge"
            null
        }

        setContent {
            MaterialTheme(colorScheme = darkColorScheme(primary = Cyan)) {
                Surface(modifier = Modifier.fillMaxSize(), color = Navy) {
                    BridgeScreen(state = state, serverError = serverError)
                }
            }
        }
    }

    override fun onDestroy() {
        server?.stop()
        state.markStopped()
        super.onDestroy()
    }
}

@Composable
private fun BridgeScreen(state: BridgeState, serverError: String?) {
    var snapshot by remember { mutableStateOf(state.snapshot()) }

    LaunchedEffect(Unit) {
        while (true) {
            snapshot = state.snapshot()
            delay(500)
        }
    }

    val running = snapshot.running && serverError == null

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 24.dp, vertical = 32.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text(
            text = "Wrist Navigator",
            color = Color.White,
            fontSize = 30.sp,
            fontWeight = FontWeight.SemiBold,
        )
        Text(
            text = "Phase 1 · loopback bridge spike",
            color = Cyan,
            fontSize = 14.sp,
        )

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(20.dp),
            colors = CardDefaults.cardColors(containerColor = CardNavy),
        ) {
            Column(
                modifier = Modifier.padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        modifier = Modifier
                            .size(10.dp)
                            .background(if (running) Good else Bad, CircleShape),
                    )
                    Text(
                        text = if (running) "  Bridge server running" else "  Bridge server stopped",
                        color = Color.White,
                        fontSize = 18.sp,
                    )
                }

                InfoRow("Bind address", "127.0.0.1:${BridgeServer.PORT}")
                InfoRow("Requests", snapshot.requestCount.toString())
                InfoRow("Last path", snapshot.lastPath)
                InfoRow("Route", snapshot.routeId ?: "none")
                serverError?.let {
                    Text(text = "Error: $it", color = Bad, fontSize = 13.sp)
                }
            }
        }

        Text(
            text = "1. Keep this screen open.  2. On the watch, run Test bridge.  " +
                "3. The side service fetches /v1/ping and zml carries the reply.",
            color = Muted,
            fontSize = 13.sp,
            modifier = Modifier.padding(top = 4.dp),
        )

        Text(
            text = "curl http://127.0.0.1:${BridgeServer.PORT}/v1/ping",
            color = Cyan,
            fontSize = 12.sp,
            fontFamily = FontFamily.Monospace,
        )
    }
}

@Composable
private fun InfoRow(label: String, value: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(text = label, color = Muted, fontSize = 14.sp)
        Text(text = value, color = Color.White, fontSize = 14.sp)
    }
}
