/**
 * Bridge simulator CLI.
 *
 *   node services/mapdata/serve.mjs                 # real data (Nominatim/OSRM/OSM)
 *   node services/mapdata/serve.mjs --fixture       # offline fixture data
 *   node services/mapdata/serve.mjs --port 8765
 *
 * Then drive it:
 *   curl http://127.0.0.1:8765/v1/ping
 *   curl -X POST http://127.0.0.1:8765/v1/location -d '{"lat":48.8566,"lon":2.3522}'
 *   curl -X POST http://127.0.0.1:8765/v1/destination -d '{"query":"Eiffel Tower"}'
 *   curl http://127.0.0.1:8765/v1/bundle
 *
 * This lets the watch UI + side service be proven end-to-end on real data
 * without the Android app in the loop. Same protocol, same bundle shape.
 */

import { createBridge } from './bridge.mjs';
import * as realIntegrations from './integrations.mjs';
import * as realMapbuild from '../../shared/map/mapbuild.mjs';
import * as fixtures from './fixtures.mjs';

const args = process.argv.slice(2);
const useFixture = args.includes('--fixture');
const portArg = args.indexOf('--port');
const port = portArg >= 0 ? parseInt(args[portArg + 1], 10) : 8765;

const fixtureIntegrations = {
  async geocode() {
    return [fixtures.DESTINATION];
  },
  async route() {
    return fixtures.OSRM_ROUTE;
  },
  async streetData() {
    return fixtures.OSM_XML;
  },
  viewBbox: realIntegrations.viewBbox,
  localBbox: realIntegrations.localBbox,
};

const bridge = createBridge(
  useFixture
    ? { integrations: fixtureIntegrations, mapbuild: realMapbuild }
    : { integrations: realIntegrations, mapbuild: realMapbuild },
);

bridge.setLocation(fixtures.START);
if (useFixture) {
  await bridge.setDestination({ lat: fixtures.DESTINATION.lat, lon: fixtures.DESTINATION.lon, query: fixtures.DESTINATION.name });
}

const boundPort = await bridge.listen(port);
console.log(`Wrist Navigator bridge simulator on http://127.0.0.1:${boundPort} (${useFixture ? 'fixture' : 'real'} data)`);
console.log('Endpoints: GET /v1/ping, GET /v1/bundle, GET /v1/state, POST /v1/location, POST /v1/destination');
