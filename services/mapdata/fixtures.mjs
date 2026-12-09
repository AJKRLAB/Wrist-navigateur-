/**
 * Deterministic offline fixtures for tests and `--fixture` demo mode.
 * A small real-shaped street grid near central Paris + a matching OSRM route.
 * Not real data — only used where network access is undesirable.
 */

export const DESTINATION = {
  name: 'Café de la Paix',
  address: '5 Place de l\'Opéra, Paris',
  lat: 48.8606,
  lon: 2.3610,
};

function gridXml() {
  const nodes = [];
  const ways = [];
  const lat0 = 48.8540;
  const lon0 = 2.3480;
  const dLat = 0.0006;
  const dLon = 0.0008;
  let id = 1;
  const ids = [];
  // 6x6 grid of nodes
  for (let r = 0; r < 6; r += 1) {
    ids[r] = [];
    for (let c = 0; c < 6; c += 1) {
      const nid = id++;
      ids[r][c] = nid;
      const lat = lat0 + r * dLat;
      const lon = lon0 + c * dLon;
      nodes.push(`<node id="${nid}" visible="true" version="1" lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"/>`);
    }
  }
  let wid = 10000;
  const pushWay = (refs, tags) => {
    ways.push(
      `<way id="${wid++}" visible="true" version="1">` +
        refs.map((x) => `<nd ref="${x}"/>`).join('') +
        Object.entries(tags).map(([k, v]) => `<tag k="${k}" v="${v}"/>`).join('') +
        `</way>`,
    );
  };
  for (let r = 0; r < 6; r += 1) {
    pushWay(ids[r], { highway: r === 2 ? 'secondary' : 'residential' });
  }
  for (let c = 0; c < 6; c += 1) {
    pushWay(ids.map((row) => row[c]), { highway: c === 3 ? 'primary' : 'residential' });
  }
  // A couple of buildings are irrelevant; a footway shows class filtering works.
  pushWay([ids[0][0], ids[5][5]], { highway: 'footway' });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<osm version="0.6" generator="fixture">\n${nodes.join('\n')}\n${ways.join('\n')}\n</osm>`;
}

export const OSM_XML = gridXml();

/** Synthesised OSRM route object (same shape integrations.route() returns). */
export const OSRM_ROUTE = {
  distance: 820.5,
  duration: 610,
  geometry: {
    coordinates: [
      [2.3522, 48.8566],
      [2.3540, 48.8572],
      [2.3560, 48.8580],
      [2.3580, 48.8592],
      [2.3610, 48.8606],
    ],
  },
  legs: [
    {
      steps: [
        { name: 'Rue de Rivoli', distance: 300, duration: 220, maneuver: { type: 'depart', modifier: 'straight', location: [2.3522, 48.8566] } },
        { name: 'Avenue de l\'Opéra', distance: 400, duration: 300, maneuver: { type: 'turn', modifier: 'left', location: [2.3540, 48.8572] } },
        { name: '', distance: 120, duration: 90, maneuver: { type: 'arrive', modifier: 'straight', location: [2.3610, 48.8606] } },
      ],
    },
  ],
};

export const START = { lat: 48.8566, lon: 2.3522, accuracy: 10, source: 'phone' };
