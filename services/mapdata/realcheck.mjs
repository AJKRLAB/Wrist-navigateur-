import { createBridge } from './bridge.mjs';

const bridge = createBridge();
bridge.setLocation({ lat: 31.6295, lon: -7.9811, accuracy: 8, source: 'phone' }); // Marrakech medina
const info = await bridge.setDestination({ query: 'Koutoubia Marrakech', profile: 'foot' });
console.log('route:', info.route.routeId, 'dist', info.route.distance, 'm dur', info.route.duration, 's');
console.log('streets:', info.streetCount, 'view bbox:', info.view.map((x) => x.toFixed(4)).join(','));
const bundle = bridge.buildBundle();
console.log('bundle: geometry pts', bundle.route.geometry.length, 'streets', bundle.streets.length, 'steps', bundle.route.steps.length);
console.log('nav: state', bundle.nav.state, 'nextStep', bundle.nav.nextStep.instruction.slice(0, 50), 'distToNext', bundle.nav.distanceToNext, 'remaining', bundle.nav.remainingDistance);
const firstStreet = bundle.streets[0];
console.log('street0 major', firstStreet.major, 'pts', firstStreet.points.length, 'sample', JSON.stringify(firstStreet.points[0]));
await bridge.close();
