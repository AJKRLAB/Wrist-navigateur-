package dev.wristnav.app.bridge

import android.util.Log
import fi.iki.elonen.NanoHTTPD
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLDecoder

/**
 * Phase 1 loopback bridge spike: serves the protocol endpoints to the Zepp OS
 * side service running inside the Zepp app on the same phone.
 *
 * Bound to 127.0.0.1 only. No authentication in the spike; product design adds
 * a token/endpoint policy before release (see PLAN.md P2-08).
 */
class BridgeServer(
    private val state: BridgeState,
    hostname: String = "127.0.0.1",
    port: Int = PORT,
) : NanoHTTPD(hostname, port) {

    override fun serve(session: IHTTPSession): Response {
        val path = session.uri
        state.record(path)
        Log.i(TAG, "request ${session.method} $path")

        return try {
            when {
                path == "/v1/ping" -> json(Response.Status.OK, pingBody())
                path == "/v1/state" -> json(
                    Response.Status.OK,
                    stateBody(session.parameters["since"]?.firstOrNull()),
                )
                path.startsWith("/v1/route/") -> routeResponse(path.removePrefix("/v1/route/"))
                else -> json(
                    Response.Status.NOT_FOUND,
                    JSONObject()
                        .put("ok", false)
                        .put("error", "not_found")
                        .put("message", "unknown endpoint")
                        .toString(),
                )
            }
        } catch (error: Exception) {
            Log.e(TAG, "request failed", error)
            json(
                Response.Status.INTERNAL_ERROR,
                JSONObject()
                    .put("ok", false)
                    .put("error", "internal")
                    .put("message", error.message ?: "internal error")
                    .toString(),
            )
        }
    }

    private fun pingBody(): String {
        val snapshot = state.snapshot()
        return JSONObject()
            .put("ok", true)
            .put("version", PROTOCOL_VERSION)
            .put("service", "wrist-navigator-android")
            .put("time", System.currentTimeMillis())
            .put("uptimeMs", System.currentTimeMillis() - snapshot.startedAtMs)
            .toString()
    }

    private fun stateBody(sinceParam: String?): String {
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
                    .put("payload", JSONObject(navJson)),
            )
        }
        return JSONObject()
            .put("seq", seq)
            .put("messages", messages)
            .toString()
    }

    private fun routeResponse(encodedId: String): Response {
        val routeId = URLDecoder.decode(encodedId, "UTF-8")
        val route = state.routeJson(routeId)
            ?: return json(
                Response.Status.NOT_FOUND,
                JSONObject()
                    .put("ok", false)
                    .put("error", "not_found")
                    .put("message", "route not found")
                    .toString(),
            )
        return json(
            Response.Status.OK,
            JSONObject()
                .put("ok", true)
                .put("route", JSONObject(route))
                .toString(),
        )
    }

    private fun json(status: Response.Status, body: String): Response =
        newFixedLengthResponse(status, "application/json; charset=utf-8", body).apply {
            addHeader("Cache-Control", "no-store")
            addHeader("X-WN-Protocol", PROTOCOL_VERSION.toString())
        }

    companion object {
        const val TAG = "WnBridge"
        const val PORT = 8765
        const val PROTOCOL_VERSION = 1
    }
}
