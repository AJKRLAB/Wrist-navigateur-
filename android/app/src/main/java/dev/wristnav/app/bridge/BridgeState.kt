package dev.wristnav.app.bridge

import org.json.JSONArray
import org.json.JSONObject

/**
 * Thread-safe in-memory state for the Phase 1 loopback spike.
 * Product code (P2-08) replaces this with the navigation repository.
 */
class BridgeState {
    data class Snapshot(
        val running: Boolean,
        val requestCount: Int,
        val lastPath: String,
        val routeId: String?,
        val startedAtMs: Long,
    )

    private val lock = Any()
    private var running = false
    private var requestCount = 0
    private var lastPath = "—"
    private var startedAtMs = 0L
    private var routeId: String? = null
    private var routeJson: String? = null
    private var navSeq = 0
    private var navJson = """{"state":"idle","seq":0}"""
    private var bundleJson: String? = null
    private var locationJson: String? = null

    fun markStarted() {
        synchronized(lock) {
            running = true
            startedAtMs = System.currentTimeMillis()
        }
    }

    fun markStopped() {
        synchronized(lock) { running = false }
    }

    fun record(path: String) {
        synchronized(lock) {
            requestCount += 1
            lastPath = path
        }
    }

    fun setRoute(id: String, json: String) {
        synchronized(lock) {
            routeId = id
            routeJson = json
        }
    }

    fun routeJson(id: String): String? = synchronized(lock) {
        if (routeId == id) routeJson else null
    }

    fun setBundle(json: String) {
        synchronized(lock) { bundleJson = json }
    }

    fun bundleJson(): String? = synchronized(lock) { bundleJson }

    fun setLocation(json: String) {
        synchronized(lock) { locationJson = json }
    }

    fun locationJson(): String? = synchronized(lock) { locationJson }

    fun setNavState(json: String, seq: Int) {
        synchronized(lock) {
            navJson = json
            navSeq = seq
        }
    }

    fun navStateJson(): Pair<Int, String> = synchronized(lock) { navSeq to navJson }

    fun nextSeq(): Int = synchronized(lock) {
        navSeq += 1
        navSeq
    }

    fun snapshot(): Snapshot = synchronized(lock) {
        Snapshot(
            running = running,
            requestCount = requestCount,
            lastPath = lastPath,
            routeId = routeId,
            startedAtMs = startedAtMs,
        )
    }
}
