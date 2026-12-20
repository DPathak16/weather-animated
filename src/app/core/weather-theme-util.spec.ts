import { makeForecast } from '../testing/forecast-fixture';
import { STARS_ICON, moonIcon, moonView } from './moon';
import { buildDays, buildHours, clockTime, dayName, shortDate, themeFromOpenMeteo, weatherIcon } from './weather-theme-util';

describe('themeFromOpenMeteo', () => {
  it('maps weather codes to scenes during the day', () => {
    expect(themeFromOpenMeteo(0, true)).toBe('clear');
    expect(themeFromOpenMeteo(2, true)).toBe('cloudy');
    expect(themeFromOpenMeteo(45, true)).toBe('fog');
    expect(themeFromOpenMeteo(61, true)).toBe('rain');
    expect(themeFromOpenMeteo(73, true)).toBe('snow');
    expect(themeFromOpenMeteo(95, true)).toBe('thunder');
  });

  it('treats freezing drizzle and freezing rain as rain, since they fall as rain', () => {
    expect(themeFromOpenMeteo(56, true)).toBe('rain');
    expect(themeFromOpenMeteo(67, true)).toBe('rain');
    expect(themeFromOpenMeteo(77, true)).toBe('snow');
  });

  it('shows the night scene for clear and mostly clear skies after dark', () => {
    expect(themeFromOpenMeteo(0, false)).toBe('night');
    expect(themeFromOpenMeteo(1, false)).toBe('night');
    expect(themeFromOpenMeteo(2, false)).toBe('night');
  });

  it('keeps real weather scenes after dark', () => {
    expect(themeFromOpenMeteo(3, false)).toBe('cloudy');
    expect(themeFromOpenMeteo(48, false)).toBe('fog');
    expect(themeFromOpenMeteo(65, false)).toBe('rain');
    expect(themeFromOpenMeteo(75, false)).toBe('snow');
    expect(themeFromOpenMeteo(99, false)).toBe('thunder');
  });
});

describe('forecast day formatting', () => {
  it('calls the first day "Today" and the rest by weekday', () => {
    expect(dayName('2026-12-19', 0)).toBe('Today');
    expect(dayName('2026-12-20', 1)).toBe('Sun');
    expect(dayName('2026-12-25', 6)).toBe('Fri');
  });

  it('formats the calendar date without shifting it across time zones', () => {
    expect(shortDate('2026-12-20')).toBe('Dec 20');
    expect(shortDate('2027-01-01')).toBe('Jan 1');
  });

  it('picks an animated icon for every weather group, by day or night', () => {
    expect(weatherIcon(0)).toBe('icons/clear-day.svg');
    expect(weatherIcon(0, false)).toBe('icons/clear-night.svg');
    expect(weatherIcon(2, false)).toBe('icons/partly-cloudy-night.svg');
    expect(weatherIcon(45)).toBe('icons/fog-day.svg');
    expect(weatherIcon(63)).toBe('icons/rain.svg');
    expect(weatherIcon(66)).toBe('icons/sleet.svg');
    expect(weatherIcon(71)).toBe('icons/snow.svg');
    expect(weatherIcon(81, false)).toBe('icons/partly-cloudy-night-rain.svg');
    expect(weatherIcon(95)).toBe('icons/thunderstorms-day-rain.svg');
    expect(weatherIcon(99)).toBe('icons/hail.svg');
    expect(weatherIcon(12345)).toBe('icons/not-available.svg');
  });

  it('shows the real moon on a clear night, or stars while it is down', () => {
    const up = { fraction: 0.8, phase: 0.35, litAngle: 0.3, faceAngle: 0, arc: 0.5, altitude: 40 };
    expect(weatherIcon(0, false, up)).toBe(moonIcon(up));
    expect(weatherIcon(0, false, { ...up, altitude: -5 })).toBe(STARS_ICON);
    // Only on a clear night.
    expect(weatherIcon(0, true, up)).toBe('icons/clear-day.svg');
    expect(weatherIcon(2, false, up)).toBe('icons/partly-cloudy-night.svg');
  });

  it('builds one row per day and copes with missing values', () => {
    const days = buildDays({
      time: ['2026-12-19', '2026-12-20'],
      temperature_2m_max: [1.2, null as unknown as number],
      temperature_2m_min: [-4.6, 0.8],
      weather_code: [3, 61],
      precipitation_probability_max: [5, 70],
      uv_index_max: [1, 1],
    });
    expect(days).toEqual([
      { dayName: 'Today', date: 'Dec 19', code: 3, icon: 'icons/overcast-day.svg', label: 'Overcast', hiC: 1.2, loC: -4.6, precip: 5 },
      { dayName: 'Sun', date: 'Dec 20', code: 61, icon: 'icons/rain.svg', label: 'Light rain', hiC: null, loC: 0.8, precip: 70 },
    ]);
  });

  it('reads sunrise and sunset times as written, in 12-hour time', () => {
    expect(clockTime('2026-12-20T07:47')).toBe('7:47 AM');
    expect(clockTime('2026-12-20T16:44')).toBe('4:44 PM');
    expect(clockTime('2026-12-20T00:05')).toBe('12:05 AM');
    expect(clockTime(undefined)).toBe('–');
  });
});

describe('buildHours', () => {
  it('starts at the current hour and gives 24 hours with night icons after dark', () => {
    const hours = buildHours(makeForecast({ time: '2026-12-19T22:45', code: 0 }));
    expect(hours.length).toBe(24);
    expect(hours[0].label).toBe('Now');
    expect(hours[1].label).toBe('11 PM');
    expect(hours[2].label).toBe('12 AM');
    // Toronto, 10 PM on 19 Dec 2026: a waxing gibbous moon high in the sky.
    expect(hours[0].icon).toBe(moonIcon(moonView(new Date('2026-12-20T03:00Z'), 43.7, -79.4)));
    // It sets before 4 AM, leaving just the stars.
    expect(hours[7].label).toBe('5 AM');
    expect(hours[7].icon).toBe(STARS_ICON);
    // 10 AM the next day is daytime.
    expect(hours[12].label).toBe('10 AM');
    expect(hours[12].icon).toBe('icons/clear-day.svg');
  });

  it('turns the moon icon the way the moon looks from the place', () => {
    // Sydney (UTC+11), 10 PM on 19 Dec 2026: the same waxing gibbous moon, lit on the other side.
    const f = makeForecast({ time: '2026-12-19T22:45', code: 0 });
    Object.assign(f, { latitude: -33.87, longitude: 151.2, utc_offset_seconds: 39_600 });
    const sydney = moonView(new Date('2026-12-19T11:00Z'), -33.87, 151.2);
    expect(buildHours(f)[0].icon).toBe(moonIcon(sydney));
    expect(Math.cos(sydney.litAngle)).toBeLessThan(0);
  });
});
