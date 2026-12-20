import { buildDays, dayName, shortDate, themeFromOpenMeteo, weatherIcon } from './weather-theme-util';

describe('themeFromOpenMeteo', () => {
  it('maps weather codes to scenes during the day', () => {
    expect(themeFromOpenMeteo(0, true)).toBe('clear');
    expect(themeFromOpenMeteo(2, true)).toBe('cloudy');
    expect(themeFromOpenMeteo(45, true)).toBe('fog');
    expect(themeFromOpenMeteo(61, true)).toBe('rain');
    expect(themeFromOpenMeteo(73, true)).toBe('snow');
    expect(themeFromOpenMeteo(95, true)).toBe('thunder');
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

  it('gives an icon for every weather group', () => {
    expect(weatherIcon(0)).toBe('☀️');
    expect(weatherIcon(63)).toBe('🌧️');
    expect(weatherIcon(71)).toBe('🌨️');
    expect(weatherIcon(96)).toBe('⛈️');
  });

  it('builds one card per day and copes with missing temperatures', () => {
    const days = buildDays({
      time: ['2026-12-19', '2026-12-20'],
      temperature_2m_max: [1.2, null as unknown as number],
      temperature_2m_min: [-4.6, 0.8],
      weather_code: [3, 61],
    });
    expect(days).toEqual([
      { dayName: 'Today', date: 'Dec 19', icon: '☁️', label: 'Overcast', hi: '1°', lo: '-5°' },
      { dayName: 'Sun', date: 'Dec 20', icon: '🌧️', label: 'Light rain', hi: '–', lo: '1°' },
    ]);
  });
});
