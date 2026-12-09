package dev.wristnav.app.bridge

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BridgeStateTest {

    @Test
    fun `records requests and last path`() {
        val state = BridgeState()
        state.markStarted()
        state.record("/v1/ping")
        state.record("/v1/state")

        val snapshot = state.snapshot()
        assertTrue(snapshot.running)
        assertEquals(2, snapshot.requestCount)
        assertEquals("/v1/state", snapshot.lastPath)
    }

    @Test
    fun `stores and retrieves a route by id`() {
        val state = BridgeState()
        state.setRoute("route_1", """{"routeId":"route_1"}""")
        assertEquals("""{"routeId":"route_1"}""", state.routeJson("route_1"))
        assertNull(state.routeJson("route_2"))
        assertEquals("route_1", state.snapshot().routeId)
    }

    @Test
    fun `nav state keeps the latest seq and payload`() {
        val state = BridgeState()
        state.setNavState("""{"state":"navigating","seq":4}""", 4)
        val (seq, json) = state.navStateJson()
        assertEquals(4, seq)
        assertEquals("""{"state":"navigating","seq":4}""", json)
    }

    @Test
    fun `stop clears the running flag`() {
        val state = BridgeState()
        state.markStarted()
        state.markStopped()
        assertEquals(false, state.snapshot().running)
    }
}
