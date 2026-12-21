import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { catchError, forkJoin, map, Observable, of } from 'rxjs';

import { alertServices, EcccResponse, fromEccc, fromNws, NwsResponse, sortAlerts, WeatherAlert } from './alerts';
import { KpEntry } from './aurora';
import { lang } from './i18n';
import { ArchiveResponse } from './normals';
import {
  AirQualityResponse,
  BriefWeather,
  CurrentOnlyResponse,
  ForecastResponse,
  GeoPlace,
  GeoResult,
  Suggestion,
} from './weather.models';

const POLLEN = ['alder', 'birch', 'grass', 'mugwort', 'olive', 'ragweed'].map((p) => `${p}_pollen`).join(',');

/** A geocoding result as the app's place. */
const toPlace = (r: GeoPlace): Suggestion => ({
  name: r.name,
  subtitle: [r.admin1 !== r.name ? r.admin1 : '', r.country].filter(Boolean).join(', '),
  lat: r.latitude,
  lon: r.longitude,
  ...(r.country_code ? { country: r.country_code.toUpperCase() } : {}),
  ...(r.id ? { id: r.id } : {}),
});

@Injectable({ providedIn: 'root' })
export class WeatherService {
  private forecastUrl = 'https://api.open-meteo.com/v1/forecast';
  private geoUrl = 'https://geocoding-api.open-meteo.com/v1/search';
  private airUrl = 'https://air-quality-api.open-meteo.com/v1/air-quality';
  private archiveUrl = 'https://archive-api.open-meteo.com/v1/archive';

  constructor(private http: HttpClient) {}

  searchCity(query: string): Observable<Suggestion[]> {
    const params = new HttpParams()
      .set('name', query)
      .set('count', '8')
      .set('language', lang())
      .set('format', 'json');

    return this.http.get<GeoResult>(this.geoUrl, { params }).pipe(map((res) => (res.results ?? []).map(toPlace)));
  }

  /** One place by its Open-Meteo ID, for a city page's address. Errors with status 400 if there's no such place. */
  getPlace(id: number): Observable<Suggestion> {
    const params = new HttpParams().set('id', String(id)).set('language', lang());
    return this.http.get<GeoPlace>('https://geocoding-api.open-meteo.com/v1/get', { params }).pipe(map(toPlace));
  }

  getForecast(lat: number, lon: number): Observable<ForecastResponse> {
    const params = new HttpParams()
      .set('latitude', String(lat))
      .set('longitude', String(lon))
      .set('timezone', 'auto')
      .set(
        'current',
        'temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,' +
          'wind_speed_10m,wind_gusts_10m,wind_direction_10m,surface_pressure,is_day',
      )
      .set(
        'hourly',
        'temperature_2m,apparent_temperature,precipitation_probability,weather_code,is_day,wind_speed_10m,uv_index,visibility',
      )
      .set(
        'daily',
        'temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max,uv_index_max,sunrise,sunset',
      )
      .set('minutely_15', 'precipitation,weather_code')
      .set('forecast_minutely_15', '12');

    return this.http.get<ForecastResponse>(this.forecastUrl, { params });
  }

  getAirQuality(lat: number, lon: number): Observable<AirQualityResponse> {
    const params = new HttpParams()
      .set('latitude', String(lat))
      .set('longitude', String(lon))
      .set('timezone', 'auto')
      .set('current', `us_aqi,pm2_5,pm10,ozone,nitrogen_dioxide,${POLLEN}`)
      .set('hourly', 'us_aqi')
      .set('forecast_days', '2');
    return this.http.get<AirQualityResponse>(this.airUrl, { params });
  }

  /**
   * Daily highs and lows for the last ten full years, for "warmer than usual". The years are
   * fixed per calendar year, so the service worker can keep the answer.
   */
  getArchive(lat: number, lon: number, year = new Date().getFullYear()): Observable<ArchiveResponse> {
    const params = new HttpParams()
      .set('latitude', lat.toFixed(2))
      .set('longitude', lon.toFixed(2))
      .set('start_date', `${year - 10}-01-01`)
      .set('end_date', `${year - 1}-12-31`)
      .set('daily', 'temperature_2m_max,temperature_2m_min')
      .set('timezone', 'auto');
    return this.http.get<ArchiveResponse>(this.archiveUrl, { params });
  }

  /**
   * Official warnings in force at a place: from the US National Weather Service and Environment
   * Canada. Elsewhere there's no free service to ask, so the list is empty.
   */
  getAlerts(lat: number, lon: number, country?: string): Observable<WeatherAlert[]> {
    const asks: Observable<WeatherAlert[]>[] = [];
    const ask = alertServices(lat, lon, country);
    if (ask.nws) {
      asks.push(
        this.http
          .get<NwsResponse>(`https://api.weather.gov/alerts/active?point=${lat.toFixed(4)},${lon.toFixed(4)}`)
          .pipe(map(fromNws), catchError(() => of([]))),
      );
    }
    if (ask.eccc) {
      const d = 0.02;
      const bbox = [lon - d, lat - d, lon + d, lat + d].map((v) => v.toFixed(4)).join(',');
      asks.push(
        this.http
          .get<EcccResponse>('https://api.weather.gc.ca/collections/weather-alerts/items', {
            params: new HttpParams().set('f', 'json').set('skipGeometry', 'true').set('limit', '50').set('bbox', bbox),
          })
          .pipe(map(fromEccc), catchError(() => of([]))),
      );
    }
    if (!asks.length) return of([]);
    return forkJoin(asks).pipe(map((lists) => sortAlerts(lists.flat())));
  }

  /** NOAA's geomagnetic activity (Kp) for the past week and the next three days, for the northern lights. */
  getKp(): Observable<KpEntry[]> {
    return this.http.get<KpEntry[]>('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json');
  }

  /** The current weather at several places in one request, in the order given. */
  getCurrentFor(places: { lat: number; lon: number }[]): Observable<BriefWeather[]> {
    const params = new HttpParams()
      .set('latitude', places.map((p) => p.lat.toFixed(4)).join(','))
      .set('longitude', places.map((p) => p.lon.toFixed(4)).join(','))
      .set('current', 'temperature_2m,weather_code,is_day');
    return this.http.get<CurrentOnlyResponse | CurrentOnlyResponse[]>(this.forecastUrl, { params }).pipe(
      // One place comes back as an object, several as a list.
      map((res) =>
        (Array.isArray(res) ? res : [res]).map((r) => ({
          tempC: r.current.temperature_2m,
          code: r.current.weather_code,
          isDay: r.current.is_day !== 0,
        })),
      ),
    );
  }
}
