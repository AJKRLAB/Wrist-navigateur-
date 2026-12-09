package dev.wristnav.app.navigation

import android.util.Log
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit
import kotlin.math.roundToInt

/**
 * Wrist Navigator — Android route repository.
 *
 * Real data pipeline (open/free services, Morocco-only scope):
 *   1. Nominatim geocoding (countrycodes=ma)
 *   2. OSRM routing (foot / bike / car)
 *   3. OSM main API 0.6 map XML for real street geometry around the user
 *
 * Produces the same "bundle" JSON the watch renders: real streets, route line,
 * destination, live location and navigation panel. Mirrors shared/map/mapbuild.mjs
 * so phone and watch stay in sync.
 */

class RouteRepository private constructor(
    private val client: OkHttpClient,
    private val ua: String = "WristNavigator/0.1 (dev MVP; contact: dev@wristnavigator.local)"
) {

    companion object {
        private const val TAG = "RouteRepository"
        private const val NOMINATIM = "https://nominatim.openstreetmap.org/search"
        private const val OSRM_BASE = "https://router.project-osrm.org"
        private const val OSM_API = "https://api.openstreetmap.org/api/0.6/map"

        // Morocco-only scope for this MVP.
        private val MOROCCO_MIN_LAT = 27.0
        private val MOROCCO_MAX_LAT = 36.0
        private val MOROCCO_MIN_LON = -13.5
        private val MOROCCO_MAX_LON = -0.9

        @Volatile private var instance: RouteRepository? = null

        fun get(): RouteRepository {
            return instance ?: synchronized(this) {
                instance ?: RouteRepository(OkHttpClient.Builder()
                    .connectTimeout(15, TimeUnit.SECONDS)
                    .readTimeout(25, TimeUnit.SECONDS)
                    .build()).also { instance = it }
            }
        }
    }

    private fun inMorocco(lat: Double, lon: Double): Boolean =
        lat >= MOROCCO_MIN_LAT && lat <= MOROCCO_MAX_LAT &&
            lon >= MOROCCO_MIN_LON && lon <= MOROCCO_MAX_LON

    // ============================ geocoding =================================

    data class Place(val name: String, val address: String, val lat: Double, val lon: Double)

    fun geocode(query: String): List<Place> {
        val url = "$NOMINATIM?q=${java.net.URLEncoder.encode(query, "UTF-8")}" +
            "&format=jsonv2&limit=5&addressdetails=1&countrycodes=ma"
        val json = getJsonArray(url)
        val results = mutableListOf<Place>()
        for (i in 0 until json.length()) {
            val item = json.getJSONObject(i)
            val lat = item.getString("lat").toDouble()
            val lon = item.getString("lon").toDouble()
            if (!inMorocco(lat, lon)) continue
            val display = item.optString("display_name", "")
            results.add(Place(
                name = display.substringBefore(",").takeIf { it.isNotEmpty() } ?: display,
                address = display,
                lat = lat,
                lon = lon
            ))
        }
        return results
    }

    // ============================ routing ===================================

    /**
     * Calls OSRM and returns a protocol-shaped route:
     * { routeId, profile, destination, distance, duration, geometry:[[lat,lon],...],
     *   steps:[{index,type,modifier,instruction,distance,duration,geometryIndex,location}], createdAt }
     * Geometry is [lat,lon] (OSRM returns [lon,lat], we convert at the boundary).
     */
    fun route(originLat: Double, originLon: Double, destLat: Double, destLon: Double,
              profile: String = "foot"): JSONObject {
        val coords = "$originLon,$originLat;$destLon,$destLat"
        val url = "$OSRM_BASE/route/v1/$profile/$coords?overview=full&geometries=geojson&steps=true&alternatives=false"
        val root = getJsonObject(url)
        if (root.optString("code") != "Ok") {
            throw RuntimeException("OSRM returned ${root.optString("code")}")
        }
        val route = root.getJSONArray("routes").getJSONObject(0)
        val legs = route.getJSONArray("legs").getJSONObject(0)
        val stepsArr = legs.optJSONArray("steps")

        // Convert OSRM geometry [lon,lat] -> protocol [lat,lon], decimate.
        val rawGeom = route.getJSONObject("geometry").getJSONArray("coordinates")
        val geometry = JSONArray()
        for (i in 0 until rawGeom.length()) {
            val pt = rawGeom.getJSONArray(i)
            geometry.put(JSONArray().put(pt.getDouble(1)).put(pt.getDouble(0))) // [lat, lon]
        }
        val geomList = (0 until geometry.length()).map { geometry.getJSONArray(it) }
        val decGeom = JSONArray(decimate(geomList, 240))

        val cumulative = cumulativeDistances(decGeom)
        val totalDist = route.optDouble("distance", 0.0)
        val totalDur = route.optDouble("duration", 0.0)

        // Steps -> protocol steps with lat/lon location.
        val steps = JSONArray()
        if (stepsArr != null) {
            for (i in 0 until stepsArr.length()) {
                val s = stepsArr.getJSONObject(i)
                val man = s.optJSONObject("maneuver")
                val loc = if (man != null && man.has("location")) {
                    val lc = man.getJSONArray("location")
                    JSONArray().put(lc.getDouble(1)).put(lc.getDouble(0)) // [lat, lon]
                } else {
                    decGeom.getJSONArray(decGeom.length() - 1)
                }
                steps.put(buildStep(i, s, man, decGeom, loc))
            }
        }
        if (steps.length() == 0) {
            steps.put(buildArriveStep(0, totalDist, totalDur, decGeom))
        }

        val destName = "Destination"
        return JSONObject().apply {
            put("routeId", "route_${System.currentTimeMillis().toString(36)}")
            put("profile", profile)
            put("destination", JSONObject().apply {
                put("name", destName)
                put("address", "")
                put("lat", destLat)
                put("lon", destLon)
            })
            put("distance", Math.round(totalDist))
            put("duration", Math.round(totalDur))
            put("geometry", decGeom)
            put("steps", steps)
            put("createdAt", System.currentTimeMillis())
            put("cumulative", JSONArray().apply { cumulative.forEach { put(it) } })
        }
    }

    private fun buildStep(index: Int, s: JSONObject, man: org.json.JSONObject?,
                          geometry: JSONArray, loc: JSONArray): JSONObject {
        val manType = man?.optString("type") ?: "continue"
        val manMod = man?.optString("modifier") ?: "none"
        val name = s.optString("name", "")
        val dist = Math.round(s.optDouble("distance", 0.0))
        val dur = Math.round(s.optDouble("duration", 0.0))
        return JSONObject().apply {
            put("index", index)
            put("type", mapType(manType))
            put("modifier", mapModifier(manMod))
            put("instruction", instruction(manType, manMod, name))
            put("distance", dist)
            put("duration", dur)
            put("geometryIndex", nearestVertexIndex(geometry, loc))
            put("location", loc)
        }
    }

    private fun buildArriveStep(index: Int, dist: Double, dur: Double, geometry: JSONArray): JSONObject {
        val last = geometry.getJSONArray(geometry.length() - 1)
        return JSONObject().apply {
            put("index", index)
            put("type", "arrive")
            put("modifier", "none")
            put("instruction", "Arrive at destination")
            put("distance", Math.round(dist))
            put("duration", Math.round(dur))
            put("geometryIndex", geometry.length() - 1)
            put("location", last)
        }
    }

    private fun mapType(t: String): String = when (t) {
        "depart" -> "depart"; "arrive" -> "arrive"; "turn" -> "turn"; "merge" -> "merge"
        "on ramp", "off ramp" -> "fork"; "fork" -> "fork"; "end of road" -> "end_of_road"
        "continue" -> "continue"; "roundabout", "rotary" -> "roundabout"
        else -> "continue"
    }

    private fun mapModifier(m: String): String = when (m) {
        "left" -> "left"; "slight left" -> "slight_left"; "sharp left" -> "sharp_left"
        "right" -> "right"; "slight right" -> "slight_right"; "sharp right" -> "sharp_right"
        "straight" -> "straight"; "uturn", "uturn left", "uturn right" -> "uturn"
        else -> "none"
    }

    private fun instruction(type: String, modifier: String, name: String): String {
        val road = if (name.isNotEmpty()) " onto $name" else ""
        return when {
            type == "depart" -> if (name.isNotEmpty()) "Start on $name" else "Start"
            type == "arrive" -> "Arrive at destination"
            type == "roundabout" -> "Take the roundabout$road"
            else -> {
                val verb = when (modifier) {
                    "left" -> "Turn left"; "slight_left" -> "Slight left"; "sharp_left" -> "Sharp left"
                    "right" -> "Turn right"; "slight_right" -> "Slight right"; "sharp_right" -> "Sharp right"
                    "straight" -> "Continue straight"; "uturn" -> "Make a U-turn"
                    else -> "Continue"
                }
                "$verb$road"
            }
        }
    }

    // ============================ streets ===================================

    /**
     * Download real street geometry for a small bbox around the user (watch
     * follow-view), parse OSM XML, keep drawable highways, simplify + cap.
     */
    fun fetchStreets(centerLat: Double, centerLon: Double, spanDeg: Double = 0.004): List<Map<String, Any?>> {
        val bbox = "$centerLon-$spanDeg,$centerLat-$spanDeg,$centerLon+$spanDeg,$centerLat+$spanDeg"
        val url = "$OSM_API?bbox=$bbox"
        val xml = getString(url)
        val osm = parseOsmXml(xml)
        val streets = extractStreets(osm, centerLat, centerLon, bbox)
        return capStreets(streets, centerLat, centerLon, 420)
    }

    private data class OsmWay(val id: String, val tags: Map<String, String>, val refs: List<String>)

    private fun parseOsmXml(xml: String): Pair<Map<String, JSONArray>, List<OsmWay>> {
        val nodes = mutableMapOf<String, JSONArray>()
        val nodeRegex = """<node\b[^>]*\bid="(-?\d+)"[^>]*\blat="(-?\d[\d.eE+-]*)"[^>]*\blon="(-?\d[\d.eE+-]*)"[^>]*>""".toRegex()
        for (m in nodeRegex.findAll(xml)) {
            nodes[m.groupValues[1]] = JSONArray().put(m.groupValues[2].toDouble()).put(m.groupValues[3].toDouble())
        }
        val ways = mutableListOf<OsmWay>()
        val wayRegex = """<way\b[^>]*\bid="(-?\d+)"[^>]*>([\s\S]*?)</way>""".toRegex()
        for (m in wayRegex.findAll(xml)) {
            val id = m.groupValues[1]
            val inner = m.groupValues[2]
            val refs = mutableListOf<String>()
            val refRegex = """<nd\b[^>]*\bref="(-?\d+)"\s*/?>""".toRegex()
            for (r in refRegex.findAll(inner)) refs.add(r.groupValues[1])
            val tags = mutableMapOf<String, String>()
            val tagRegex = """<tag\b[^>]*\bk="([^"]*)"[^>]*\bv="([^"]*)"[^>]*/?>""".toRegex()
            for (t in tagRegex.findAll(inner)) tags[t.groupValues[1]] = t.groupValues[2]
            ways.add(OsmWay(id, tags, refs))
        }
        return nodes to ways
    }

    private val ROAD_CLASSES = setOf(
        "motorway", "trunk", "primary", "secondary", "tertiary",
        "unclassified", "residential", "living_street", "pedestrian",
        "footway", "path", "service", "track"
    )

    private fun extractStreets(osm: Pair<Map<String, JSONArray>, List<OsmWay>>,
                               centerLat: Double, centerLon: Double, bbox: String): List<Map<String, Any?>> {
        val (nodes, ways) = osm
        val bounds = bbox.split(",").map { it.toDouble() }
        val minLonS = bounds[0]
        val minLatS = bounds[1]
        val maxLonS = bounds[2]
        val maxLatS = bounds[3]
        val streets = mutableListOf<Map<String, Any?>>()
        for (way in ways) {
            val highway = way.tags["highway"] ?: continue
            if (!ROAD_CLASSES.contains(highway)) continue
            val pts = mutableListOf<JSONArray>()
            for (ref in way.refs) {
                val latlon = nodes[ref] ?: continue
                val lat = latlon.getDouble(0)
                val lon = latlon.getDouble(1)
                if (lat < minLatS || lat > maxLatS || lon < minLonS || lon > maxLonS) continue
                pts.add(latlon)
            }
            if (pts.size < 2) continue
            val simplified = decimate(simplify(pts, 5.0), 60)
            if (simplified.size < 2) continue
            streets.add(mapOf(
                "major" to isMajor(highway),
                "points" to simplified
            ))
        }
        return streets
    }

    private fun capStreets(streets: List<Map<String, Any?>>, centerLat: Double, centerLon: Double,
                           maxStreets: Int): List<Map<String, Any?>> {
        if (streets.size <= maxStreets) return streets
        val mPerDegLat = 111320.0
        val mPerDegLon = 111320.0 * Math.cos(centerLat * Math.PI / 180.0)
        data class Ranked(val major: Int, val dist: Double, val street: Map<String, Any?>)
        val ranked = streets.map { s ->
            val pts = s["points"] as JSONArray
            val p = pts.getJSONArray(0)
            val dLat = (p.getDouble(0) - centerLat) * mPerDegLat
            val dLon = (p.getDouble(1) - centerLon) * mPerDegLon
            Ranked(
                major = if (s["major"] as Boolean) 0 else 1,
                dist = Math.hypot(dLat, dLon),
                street = s,
            )
        }.sortedWith(compareBy({ it.major }, { it.dist }))
        return ranked.take(maxStreets).map { it.street }
    }

    private fun isMajor(highway: String): Boolean =
        listOf("motorway", "trunk", "primary", "secondary", "tertiary").contains(highway)

    // ============================ geometry helpers ==========================

    private fun simplify(points: List<JSONArray>, toleranceM: Double): List<JSONArray> {
        if (points.size <= 2) return points.toMutableList()
        val keep = BooleanArray(points.size) { false }
        keep[0] = true; keep[points.size - 1] = true
        val stack = mutableListOf(Pair(0, points.size - 1))
        while (stack.isNotEmpty()) {
            val (start, end) = stack.removeAt(stack.size - 1)
            var maxDist = -1.0; var index = -1
            for (i in start + 1 until end) {
                val d = pointSegDist(points.get(i), points.get(start), points.get(end))
                if (d > maxDist) { maxDist = d; index = i }
            }
            if (index != -1 && maxDist > toleranceM) {
                keep[index] = true
                stack.add(Pair(start, index)); stack.add(Pair(index, end))
            }
        }
        return points.filterIndexed { i, _ -> keep[i] }
    }

    private fun decimate(points: List<JSONArray>, maxPoints: Int): List<JSONArray> {
        if (points.size <= maxPoints) return points.toMutableList()
        val out = mutableListOf<JSONArray>()
        val step = (points.size - 1).toDouble() / (maxPoints - 1)
        for (i in 0 until maxPoints) {
            out.add(points[(i * step).roundToInt()])
        }
        return out
    }

    private fun pointSegDist(p: JSONArray, a: JSONArray, b: JSONArray): Double {
        val mLat = 111320.0
        val mLon = 111320.0 * Math.cos(p.getDouble(0) * Math.PI / 180.0)
        val ax = (a.getDouble(1) - p.getDouble(1)) * mLon
        val ay = (a.getDouble(0) - p.getDouble(0)) * mLat
        val bx = (b.getDouble(1) - p.getDouble(1)) * mLon
        val by = (b.getDouble(0) - p.getDouble(0)) * mLat
        val dx = bx - ax; val dy = by - ay
        val lenSq = dx * dx + dy * dy
        var t = if (lenSq == 0.0) 0.0 else -(ax * dx + ay * dy) / lenSq
        t = t.coerceIn(0.0, 1.0)
        val px = ax + t * dx; val py = ay + t * dy
        return Math.hypot(px, py)
    }

    private fun cumulativeDistances(geometry: JSONArray): List<Double> {
        val out = MutableList(geometry.length()) { 0.0 }
        for (i in 1 until geometry.length()) {
            val a = geometry.getJSONArray(i - 1); val b = geometry.getJSONArray(i)
            out[i] = out[i - 1] + haversine(a.getDouble(0), a.getDouble(1), b.getDouble(0), b.getDouble(1))
        }
        return out
    }

    private fun haversine(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Double {
        val dLat = Math.toRadians(lat2 - lat1)
        val dLon = Math.toRadians(lon2 - lon1)
        val rLat1 = Math.toRadians(lat1); val rLat2 = Math.toRadians(lat2)
        val h = Math.sin(dLat / 2).let { it * it } +
            Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLon / 2).let { it * it }
        return 2 * 6371008.8 * Math.asin(Math.min(1.0, Math.sqrt(h)))
    }

    private fun nearestVertexIndex(geometry: JSONArray, loc: JSONArray): Int {
        var best = 0; var bestD = Double.MAX_VALUE
        for (i in 0 until geometry.length()) {
            val p = geometry.getJSONArray(i)
            val d = (p.getDouble(0) - loc.getDouble(0)).let { it * it } +
                (p.getDouble(1) - loc.getDouble(1)).let { it * it }
            if (d < bestD) { bestD = d; best = i }
        }
        return best
    }

    // ============================ navigation panel ==========================

    /**
     * Compute live nav panel from route + location. Mirrors shared/map/mapbuild.mjs computeNav.
     * Returns null when no route/location.
     */
    fun computeNav(route: JSONObject, lat: Double, lon: Double): JSONObject? {
        val geometry = route.optJSONArray("geometry") ?: return null
        if (geometry.length() < 2) return null
        val cumulative = cumulativeDistances(geometry)
        val proj = projectToRoute(lat, lon, geometry, cumulative)
        val total = cumulative.lastOrNull() ?: 0.0
        val progress = progressAt(route, proj.first, cumulative)
        val remainingDist = progress.second
        val remainingDur = if (total > 0) route.optDouble("duration", 0.0) * remainingDist / total else 0.0
        return JSONObject().apply {
            put("state", if (remainingDist <= 15.0) "arrived" else "navigating")
            put("stepIndex", progress.first)
            put("nextStep", route.getJSONArray("steps").optJSONObject(progress.first) ?: JSONObject())
            put("distanceToNext", Math.round(progress.third))
            put("remainingDistance", Math.round(remainingDist))
            put("remainingDuration", Math.round(remainingDur))
            put("etaEpochMs", System.currentTimeMillis() + Math.round(remainingDur * 1000))
            put("offRoute", proj.second > 40.0)
            put("distanceFromRoute", Math.round(proj.second))
        }
    }

    /** projectToRoute -> Triple(distanceAlong, distanceFromRoute, segmentIndex) */
    private fun projectToRoute(lat: Double, lon: Double, geometry: JSONArray, cumulative: List<Double>):
        Triple<Double, Double, Int> {
        var bestDist = Double.MAX_VALUE; var bestSeg = 0; var bestT = 0.0
        for (i in 0 until geometry.length() - 1) {
            val a = geometry.getJSONArray(i); val b = geometry.getJSONArray(i + 1)
            val proj = projectOnSegment(lat, lon, a, b)
            if (proj.second < bestDist) {
                bestDist = proj.second; bestSeg = i; bestT = proj.first
            }
        }
        val segLen = cumulative[bestSeg + 1] - cumulative[bestSeg]
        val along = cumulative[bestSeg] + bestT * segLen
        return Triple(along, bestDist, bestSeg)
    }

    /** projectOnSegment -> Triple(t, distance, snappedPoint) */
    private fun projectOnSegment(lat: Double, lon: Double, a: JSONArray, b: JSONArray): Triple<Double, Double, JSONArray> {
        val scaleLat = 111320.0
        val scaleLon = 111320.0 * Math.cos(lat * Math.PI / 180.0)
        val ax = (a.getDouble(1) - lon) * scaleLon
        val ay = (a.getDouble(0) - lat) * scaleLat
        val bx = (b.getDouble(1) - lon) * scaleLon
        val by = (b.getDouble(0) - lat) * scaleLat
        val dx = bx - ax; val dy = by - ay
        val lenSq = dx * dx + dy * dy
        var t = if (lenSq == 0.0) 0.0 else -(ax * dx + ay * dy) / lenSq
        t = t.coerceIn(0.0, 1.0)
        val px = ax + t * dx; val py = ay + t * dy
        val dist = Math.hypot(px, py)
        val snappedLat = a.getDouble(0) + t * (b.getDouble(0) - a.getDouble(0))
        val snappedLon = a.getDouble(1) + t * (b.getDouble(1) - a.getDouble(1))
        return Triple(t, dist, JSONArray().put(snappedLat).put(snappedLon))
    }

    /** progressAt -> Triple(stepIndex, distanceToNext, remainingDistance) */
    private fun progressAt(route: JSONObject, distanceAlong: Double, cumulative: List<Double>): Triple<Int, Double, Double> {
        val total = cumulative.lastOrNull() ?: 0.0
        val clamped = distanceAlong.coerceIn(0.0, total)
        val steps = route.getJSONArray("steps")
        val starts = MutableList(steps.length()) { 0.0 }
        for (i in 0 until steps.length()) {
            val gi = steps.getJSONObject(i).optInt("geometryIndex", 0).coerceAtLeast(0).coerceAtMost(cumulative.size - 1)
            starts[i] = cumulative[gi]
        }
        var index = 0
        for (i in starts.indices) { if (starts[i] <= clamped + 0.5) index = i else break }
        val nextStart = if (index + 1 < starts.size) starts[index + 1] else total
        val remainingDist = (total - clamped).coerceAtLeast(0.0)
        return Triple(index, (nextStart - clamped).coerceAtLeast(0.0), remainingDist)
    }

    // ============================ HTTP ======================================

    private fun getJsonArray(url: String): JSONArray {
        val body = getString(url)
        return JSONArray(body)
    }

    private fun getJsonObject(url: String): JSONObject {
        val body = getString(url)
        return JSONObject(body)
    }

    private fun getString(url: String): String {
        val request = Request.Builder().url(url)
            .header("User-Agent", ua)
            .header("Accept", "*/*")
            .get()
            .build()
        val response = client.newCall(request).execute()
        if (!response.isSuccessful) {
            val body = response.body?.string() ?: ""
            throw RuntimeException("HTTP ${response.code} for $url: ${body.take(200)}")
        }
        return response.body!!.string()
    }
}
