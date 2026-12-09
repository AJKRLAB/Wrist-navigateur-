package dev.wristnav.app.bridge

import android.util.Log
import dev.wristnav.app.navigation.RouteRepository
import fi.iki.elonen.NanoHTTPD
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLDecoder

/**
 * Phase 2 navigation bridge server.
 *
 * Serves the watch-facing protocol on 127.0.0.1:8765:
 *   GET  /v1/ping            liveness + protocol version
 *   GET  /v1/state?since=<n> navigation state deltas (cursor)
 *   GET  /v1/route/{id}      stored route
 *   GET  /v1/bundle          full watch render bundle (route + streets + location + nav)
 *   POST /v1/location        {lat, lon, accuracy?, ts?, source?} -> sets live phone fix
 *   POST /v1/destination     {query?, lat?, lon?, profile?} -> geocode + route + streets
 *
 * Bound to loopback only. The Zepp Side Service fetches these endpoints and
 * relays them to the watch over ZML.
 */
class BridgeServer(
    private val state: BridgeState,
    hostname: String = "127.0.0.1",
    port: Int = PORT,
) : NanoHTTPD(hostname, port) {

    private val repo = RouteRepository.get()

    override fun serve(session: IHTTPSession): Response {
        val path = session.uri
        state.record(path)
        Log.i(TAG, "request ${session.method} $path")

        return try {
            when {
                path == "/v1/ping" -> pingBody()
                path == "/v1/state" -> stateBody(session.parameters["since"]?.firstOrNull())
                path.startsWith("/v1/route/") -> routeResponse(path.removePrefix("/v1/route/"))
                path == "/v1/bundle" -> bundleBody()
                path == "/v1/location" -> locationBody(session)
                path == "/v1/destination" -> destinationBody(session)
                else -> notFound("unknown endpoint")
            }
        } catch (error: Exception) {
            Log.e(TAG, "request failed", error)
            errorBody(Response.Status.INTERNAL_ERROR, "internal", error.message ?: "internal error")
        }
    }

    // ---- /v1/ping ----------------------------------------------------------

    private fun pingBody(): Response {
        val snapshot = state.snapshot()
        return ok(
            obj(
                "ok" to true,
                "version" to PROTOCOL_VERSION,
                "service" to "wrist-navigator-android",
                "time" to System.currentTimeMillis(),
                "uptimeMs" to (System.currentTimeMillis() - snapshot.startedAtMs),
            )
        )
    }

    // ---- /v1/state ---------------------------------------------------------

    private fun stateBody(sinceParam: String?): Response {
        val since = sinceParam?.toIntOrNull() ?: 0
        val (seq, navJson) = state.navStateJson()
        val messages = JSONArray()
        if (seq > since) {
            messages.put(
                JSONObject()
                    .put("v", PROTOCOL_VERSION)
                    .put("type", "nav_state")
                    .put("id", "state_${seq}_${System.currentTimeMillis()}")
                    .put("ts", System.currentTimeMillis())
                    .put("seq", seq)
                    .put("payload", JSONObject(navJson))
            )
        }
        return ok(obj("seq" to seq, "messages" to messages))
    }

    // ---- /v1/route/{id} ----------------------------------------------------

    private fun routeResponse(encodedId: String): Response {
        val routeId = URLDecoder.decode(encodedId, "UTF-8")
        val route = state.routeJson(routeId) ?: return notFound("route not found")
        return ok(obj("ok" to true, "route" to JSONObject(route)))
    }

    // ---- /v1/bundle --------------------------------------------------------

    private fun bundleBody(): Response {
        val bundle = state.bundleJson()
        if (bundle == null) {
            val empty = JSONObject()
                .put("type", "bundle").put("v", 1).put("ts", System.currentTimeMillis())
                .put("route", JSONObject()).put("streets", JSONArray())
                .put("location", JSONObject()).put("nav", JSONObject())
            return ok(obj("ok" to true, "bundle" to empty))
        }
        return ok(obj("ok" to true, "bundle" to JSONObject(bundle)))
    }

    // ---- /v1/location ------------------------------------------------------

    private fun locationBody(session: IHTTPSession): Response {
        val body = readBody(session)
        val lat = body.optDouble("lat", Double.NaN)
        val lon = body.optDouble("lon", Double.NaN)
        if (lat.isNaN() || lon.isNaN()) return badRequest("lat and lon required")

        val loc = JSONObject()
            .put("lat", lat).put("lon", lon)
            .put("accuracy", body.optDouble("accuracy", 12.0))
            .put("ts", body.optLong("ts", System.currentTimeMillis()))
            .put("source", body.optString("source", "phone"))
        state.setLocation(loc.toString())

        // Recompute the navigation panel against the stored route.
        val routeId = state.snapshot().routeId
        if (routeId != null) {
            state.routeJson(routeId)?.let { routeJson ->
                val nav = repo.computeNav(JSONObject(routeJson), lat, lon)
                if (nav != null) {
                    val seq = state.nextSeq()
                    nav.put("seq", seq)
                    state.setNavState(nav.toString(), seq)
                    Log.i(TAG, "nav updated seq=$seq remaining=${nav.optDouble("remainingDistance")}m")
                }
            }
        }
        return ok(obj("ok" to true, "nav" to state.navStateJson().second))
    }

    // ---- /v1/destination ---------------------------------------------------

    private fun destinationBody(session: IHTTPSession): Response {
        val body = readBody(session)
        val query = body.optString("query", "")
        val lat = body.optDouble("lat", Double.NaN)
        val lon = body.optDouble("lon", Double.NaN)
        val profile = body.optString("profile", "foot")

        val dest: JSONObject
        if (!lat.isNaN() && !lon.isNaN()) {
            dest = JSONObject()
                .put("name", if (query.isNotEmpty()) query else "$lat,$lon")
                .put("address", query).put("lat", lat).put("lon", lon)
        } else if (query.isNotEmpty()) {
            val results = repo.geocode(query)
            if (results.isEmpty()) return badRequest("no geocoding result for \"$query\" in Morocco")
            val p = results[0]
            dest = JSONObject().put("name", p.name).put("address", p.address)
                .put("lat", p.lat).put("lon", p.lon)
        } else {
            return badRequest("a query or lat/lon is required")
        }

        // Default start: Marrakech medina unless a live fix was posted.
        var originLat = 31.6295
        var originLon = -7.9811
        state.locationJson()?.let { loc ->
            originLat = JSONObject(loc).getDouble("lat")
            originLon = JSONObject(loc).getDouble("lon")
        }

        val routeJson = repo.route(originLat, originLon, dest.getDouble("lat"), dest.getDouble("lon"), profile)
        val streets = repo.fetchStreets(originLat, originLon)
        val nav = repo.computeNav(routeJson, originLat, originLon)

        val location = JSONObject()
            .put("lat", originLat).put("lon", originLon)
            .put("accuracy", 10.0).put("ts", System.currentTimeMillis()).put("source", "phone")

        val bundle = JSONObject()
            .put("v", 1).put("type", "bundle").put("ts", System.currentTimeMillis())
            .put("route", routeJson)
            .put("streets", JSONArray(streets))
            .put("location", location)
            .put("nav", nav ?: JSONObject())

        val routeId = routeJson.getString("routeId")
        state.setRoute(routeId, routeJson.toString())
        state.setBundle(bundle.toString())
        val seq = state.nextSeq()
        state.setNavState(nav?.toString() ?: """{"state":"navigating","seq":$seq}""", seq)

        Log.i(TAG, "destination set routeId=$routeId distance=${routeJson.optDouble("distance")}m streets=${streets.size}")
        return ok(
            obj(
                "ok" to true,
                "routeId" to routeId,
                "distance" to routeJson.optDouble("distance"),
                "duration" to routeJson.optDouble("duration"),
                "streetCount" to streets.size,
            )
        )
    }

    // ---- helpers -----------------------------------------------------------

    private fun readBody(session: IHTTPSession): JSONObject {
        val data = session.inputStream.bufferedReader().readText()
        return if (data.isBlank()) JSONObject() else JSONObject(data)
    }

    private fun obj(vararg pairs: Pair<String, Any?>): JSONObject {
        val json = JSONObject()
        for ((key, value) in pairs) json.put(key, value)
        return json
    }

    private fun ok(body: JSONObject): Response = json(Response.Status.OK, body)

    private fun badRequest(message: String): Response =
        errorBody(Response.Status.BAD_REQUEST, "bad_request", message)

    private fun notFound(message: String): Response =
        errorBody(Response.Status.NOT_FOUND, "not_found", message)

    private fun errorBody(status: Response.Status, code: String, message: String): Response =
        json(status, JSONObject().put("ok", false).put("error", code).put("message", message))

    private fun json(status: Response.Status, body: JSONObject): Response =
        newFixedLengthResponse(status, "application/json; charset=utf-8", body.toString()).apply {
            addHeader("Cache-Control", "no-store")
            addHeader("X-WN-Protocol", PROTOCOL_VERSION.toString())
        }

    companion object {
        const val TAG = "WnBridge"
        const val PORT = 8765
        const val PROTOCOL_VERSION = 1
    }
}
