package dev.wristnav.app

import android.Manifest
import android.content.pm.PackageManager
import android.os.Bundle
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts.RequestMultiplePermissions
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextField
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.wristnav.app.bridge.BridgeServer
import dev.wristnav.app.bridge.BridgeState
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import org.json.JSONObject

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

    private val locationPermissionLauncher = registerForActivityResult(RequestMultiplePermissions()) { granted ->
        val allGranted = granted.values.all { it }
        Log.i("WnMain", "location permissions granted=$allGranted")
    }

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
                    NavScreen(
                        state = state,
                        serverError = serverError,
                        onSearch = ::searchDestination,
                        onStart = ::startNavigation,
                        onLocation = ::requestLocationPermission,
                    )
                }
            }
        }
    }

    override fun onDestroy() {
        server?.stop()
        state.markStopped()
        super.onDestroy()
    }

    private fun requestLocationPermission() {
        locationPermissionLauncher.launch(arrayOf(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION
        ))
    }

    private fun startNavigation() {
        val seq = state.nextSeq()
        state.setNavState("""{"state":"navigating","seq":$seq}""", seq)
    }

    private fun searchDestination(query: String) {
        CoroutineScope(Dispatchers.Default).launch {
            try {
                val repo = dev.wristnav.app.navigation.RouteRepository.get()
                var originLat = 31.6295; var originLon = -7.9811
                state.locationJson()?.let { loc ->
                    originLat = JSONObject(loc).getDouble("lat")
                    originLon = JSONObject(loc).getDouble("lon")
                }
                val places = repo.geocode(query)
                if (places.isEmpty()) {
                    Log.w("WnMain", "no geocoding result for $query")
                    return@launch
                }
                val place = places[0]
                val routeJson = repo.route(originLat, originLon, place.lat, place.lon, "foot")
                val streets = repo.fetchStreets(originLat, originLon)
                val nav = repo.computeNav(routeJson, originLat, originLon)

                val bundle = JSONObject().apply {
                    put("v", 1)
                    put("type", "bundle")
                    put("ts", System.currentTimeMillis())
                    put("route", routeJson)
                    put("streets", org.json.JSONArray(streets))
                    put("location", JSONObject().apply {
                        put("lat", originLat); put("lon", originLon)
                        put("accuracy", 10.0); put("ts", System.currentTimeMillis()); put("source", "phone")
                    })
                    put("nav", nav ?: JSONObject())
                }

                state.setRoute(routeJson.getString("routeId"), routeJson.toString())
                state.setBundle(bundle.toString())
                val seq = state.nextSeq()
                state.setNavState(nav?.toString() ?: """{"state":"navigating","seq":$seq}""", seq)
                Log.i("WnMain", "search done routeId=${routeJson.getString("routeId")} " +
                    "dist=${routeJson.optDouble("distance")}m streets=${streets.size}")
            } catch (e: Exception) {
                Log.e("WnMain", "search failed", e)
            }
        }
    }
}

@Composable
private fun NavScreen(
    state: BridgeState,
    serverError: String?,
    onSearch: (String) -> Unit,
    onStart: () -> Unit,
    onLocation: () -> Unit,
) {
    var query by remember { mutableStateOf("") }
    var snapshot by remember { mutableStateOf(state.snapshot()) }

    LaunchedEffect(Unit) {
        while (true) {
            snapshot = state.snapshot()
            kotlinx.coroutines.delay(500)
        }
    }

    val running = snapshot.running && serverError == null

    Column(
        modifier = Modifier.fillMaxSize().padding(horizontal = 20.dp, vertical = 24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text(
            text = "Wrist Navigator", color = Color.White,
            fontSize = 28.sp, fontWeight = FontWeight.SemiBold
        )
        Text(text = "Amazfit Active 2 · phone-guided navigation", color = Cyan, fontSize = 14.sp)

        Card(
            modifier = Modifier.fillMaxWidth(),
            colors = androidx.compose.material3.CardDefaults.cardColors(containerColor = CardNavy),
            shape = RoundedCornerShape(16.dp)
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    androidx.compose.foundation.layout.Box(
                        modifier = Modifier.size(10.dp).background(
                            if (running) Good else Bad, CircleShape
                        )
                    )
                    Text(
                        text = if (running) "  Bridge server running (127.0.0.1:${BridgeServer.PORT})"
                        else "  Bridge server stopped",
                        color = Color.White, fontSize = 16.sp
                    )
                }
                TextField(
                    value = query,
                    onValueChange = { query = it },
                    label = { Text(text = "Where do you want to go? (Morocco)") },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true
                )
                Button(
                    onClick = { if (query.isNotEmpty()) onSearch(query) },
                    modifier = Modifier.fillMaxWidth(),
                    colors = ButtonDefaults.buttonColors(containerColor = Cyan)
                ) {
                    Text(text = "Search & send to watch")
                }

                snapshot.routeId?.let { routeId ->
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        colors = androidx.compose.material3.CardDefaults.cardColors(containerColor = Color(0xFF16243A)),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(text = "Route ready for watch", color = Cyan, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            Text(text = "Route ID: $routeId", color = Muted, fontSize = 12.sp)
                            Text(text = "Profile: foot · Default start: Marrakech medina", color = Muted, fontSize = 12.sp)
                        }
                    }
                }

                serverError?.let {
                    Text(text = "Error: $it", color = Bad, fontSize = 12.sp)
                }
            }
        }

        Button(
            onClick = { onStart() },
            modifier = Modifier.fillMaxWidth(),
            colors = ButtonDefaults.buttonColors(containerColor = Good)
        ) {
            Text(text = "Start navigation on watch", fontWeight = FontWeight.SemiBold)
        }

        Button(
            onClick = { onLocation() },
            modifier = Modifier.fillMaxWidth(),
            colors = ButtonDefaults.outlinedButtonColors()
        ) {
            Text(text = "Request location permission")
        }

        Text(
            text = "1. Search a Moroccan destination → route computed from real OSM/OSRM data.  " +
                "2. Route sent to the watch via the bridge (127.0.0.1).  " +
                "3. Open Wrist Navigator on the watch and tap Test bridge / Navigation.",
            color = Muted, fontSize = 12.sp,
            modifier = Modifier.padding(top = 8.dp)
        )
    }
}
