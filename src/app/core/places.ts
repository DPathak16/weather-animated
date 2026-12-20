import type { Suggestion } from './weather.models';

/** Quick picks shown before anything has been searched. */
export const POPULAR_PLACES_LIST: Suggestion[] = [
  { name: 'Toronto', subtitle: 'Ontario, Canada', lat: 43.70011, lon: -79.4163, country: 'CA' },
  { name: 'London', subtitle: 'England, United Kingdom', lat: 51.50853, lon: -0.12574, country: 'GB' },
  { name: 'Tokyo', subtitle: 'Japan', lat: 35.6895, lon: 139.69171, country: 'JP' },
  { name: 'New York', subtitle: 'New York, United States', lat: 40.71427, lon: -74.00597, country: 'US' },
  { name: 'Reykjavík', subtitle: 'Iceland', lat: 64.13548, lon: -21.89541, country: 'IS' },
  { name: 'Mumbai', subtitle: 'Maharashtra, India', lat: 19.07283, lon: 72.88261, country: 'IN' },
];
