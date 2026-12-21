import { CITIES, cityPlace } from './seo';
import type { Suggestion } from './weather.models';

/** Quick picks shown before anything has been searched, from the list of cities with their own pages. */
const QUICK_PICKS = ['toronto', 'london', 'tokyo', 'new-york', 'reykjavik', 'mumbai'];

export const POPULAR_PLACES_LIST: Suggestion[] = QUICK_PICKS.map((slug) => cityPlace(CITIES.find((c) => c.slug === slug)!));
