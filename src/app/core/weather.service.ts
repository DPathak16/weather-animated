import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { ForecastResponse, GeoResult, Suggestion } from './weather.models';

@Injectable({ providedIn: 'root' })
export class WeatherService {
  private forecastUrl = 'https://api.open-meteo.com/v1/forecast';
  private geoUrl = 'https://geocoding-api.open-meteo.com/v1/search';

  constructor(private http: HttpClient) {}

  searchCity(query: string): Observable<Suggestion[]> {
    const params = new HttpParams()
      .set('name', query)
      .set('count', '8')
      .set('language', 'en')
      .set('format', 'json');

    return this.http.get<GeoResult>(this.geoUrl, { params }).pipe(
      map((res) =>
        (res.results ?? []).map((r) => ({
          name: r.name,
          subtitle: [r.admin1, r.country].filter(Boolean).join(', '),
          lat: r.latitude,
          lon: r.longitude,
        }))
      )
    );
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
      .set('hourly', 'temperature_2m,precipitation_probability,weather_code,is_day,uv_index,visibility')
      .set(
        'daily',
        'temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max,uv_index_max,sunrise,sunset',
      );

    return this.http.get<ForecastResponse>(this.forecastUrl, { params });
  }
}
