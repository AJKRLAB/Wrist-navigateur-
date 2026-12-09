package dev.wristnav.app.bridge

import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.net.HttpURLConnection
import java.net.URL

/**
 * Runs the real NanoHTTPD bridge on an ephemeral loopback port, exactly as the
 * side service will reach it. No Android runtime is required for these routes.
 */
class BridgeServerHttpTest {

    private lateinit var state: BridgeState
    private lateinit var server: BridgeServer
    private var port: Int = 0

    @Before
    fun setUp() {
        state = BridgeState()
        state.markStarted()
        server = BridgeServer(state, port = 0)
        server.start(1_000, true)
        port = server.listeningPort
    }

    @After
    fun tearDown() {
        server.stop()
        state.markStopped()
    }

    @Test
    fun `ping returns the protocol version`() {
        val (code, body) = get("/v1/ping")
        assertEquals(200, code)
        val json = JSONObject(body)
        assertTrue(json.getBoolean("ok"))
        assertEquals(1, json.getInt("version"))
    }

    @Test
    fun `state returns pending nav messages only after the cursor`() {
        state.setNavState("""{"state":"navigating","seq":3}""", 3)

        val (firstCode, firstBody) = get("/v1/state?since=0")
        assertEquals(200, firstCode)
        val first = JSONObject(firstBody)
        assertEquals(3, first.getInt("seq"))
        assertEquals(1, first.getJSONArray("messages").length())
        val message = first.getJSONArray("messages").getJSONObject(0)
        assertEquals("nav_state", message.getString("type"))
        assertEquals("navigating", message.getJSONObject("payload").getString("state"))

        val (secondCode, secondBody) = get("/v1/state?since=3")
        assertEquals(200, secondCode)
        assertEquals(0, JSONObject(secondBody).getJSONArray("messages").length())
    }

    @Test
    fun `malformed since falls back to zero`() {
        state.setNavState("""{"state":"navigating","seq":1}""", 1)

        val (code, body) = get("/v1/state?since=not-a-number")
        assertEquals(200, code)
        assertEquals(1, JSONObject(body).getJSONArray("messages").length())
    }

    @Test
    fun `route endpoint returns a stored route and 404 otherwise`() {
        state.setRoute("route_1", """{"routeId":"route_1","profile":"foot"}""")

        val (foundCode, foundBody) = get("/v1/route/route_1")
        assertEquals(200, foundCode)
        assertEquals("route_1", JSONObject(foundBody).getJSONObject("route").getString("routeId"))

        val (missingCode, missingBody) = get("/v1/route/route_2")
        assertEquals(404, missingCode)
        assertEquals("not_found", JSONObject(missingBody).getString("error"))
    }

    @Test
    fun `unknown endpoint is a structured 404`() {
        val (code, body) = get("/v1/nope")
        assertEquals(404, code)
        assertEquals("not_found", JSONObject(body).getString("error"))
    }

    @Test
    fun `bundle returns an empty renderable bundle when nothing is set`() {
        val (code, body) = get("/v1/bundle")
        assertEquals(200, code)
        val json = JSONObject(body)
        assertEquals(true, json.getBoolean("ok"))
        val bundle = json.getJSONObject("bundle")
        assertEquals("bundle", bundle.getString("type"))
        assertEquals(1, bundle.getInt("v"))
        assertEquals(0, bundle.getJSONArray("streets").length())
    }

    @Test
    fun `bundle returns the stored bundle after it is set`() {
        state.setBundle("""{"v":1,"type":"bundle","streets":[{"major":true,"points":[[31.6,-8.0],[31.61,-8.01]]}]}""")
        val (code, body) = get("/v1/bundle")
        assertEquals(200, code)
        val bundle = JSONObject(body).getJSONObject("bundle")
        assertEquals(1, bundle.getJSONArray("streets").length())
    }

    private fun get(path: String): Pair<Int, String> {
        val connection = URL("http://127.0.0.1:$port$path").openConnection() as HttpURLConnection
        connection.connectTimeout = 2_000
        connection.readTimeout = 2_000
        return try {
            val code = connection.responseCode
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            val body = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            code to body
        } finally {
            connection.disconnect()
        }
    }
}
