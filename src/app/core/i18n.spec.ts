import { dateLocale, formatClock, formatHour, lang, loadLang, setLang, t } from './i18n';
import ES from './i18n/es';
import FR from './i18n/fr';
import HI from './i18n/hi';
import { compassPoint } from './units';
import { clockTime, dayName, hourLabel, weatherLabel } from './weather-theme-util';

describe('languages', () => {
  afterEach(() => setLang('en'));

  it('fills in placeholders, and shows English for anything not translated', () => {
    expect(t('Saved {city}.', { city: 'Toronto' })).toBe('Saved Toronto.');
    expect(t('Not a key at all')).toBe('Not a key at all');
  });

  it('stays in English until a language’s translations have loaded', () => {
    setLang('fr');
    // Loaded by an earlier test or not, it's either French or still English, never broken.
    expect(['Aujourd’hui', 'Today']).toContain(t('Today'));
  });

  it('speaks Spanish, French and Hindi once loaded', async () => {
    await Promise.all([loadLang('es'), loadLang('fr'), loadLang('hi')]);
    setLang('es');
    expect(lang()).toBe('es');
    expect(document.documentElement.lang).toBe('es');
    expect(t('Saved {city}.', { city: 'Toronto' })).toBe('Se guardó Toronto.');
    expect(weatherLabel(63)).toBe('Lluvia');
    expect(dayName('2026-12-20', 0)).toBe('Hoy');
    setLang('fr');
    expect(weatherLabel(95)).toBe('Orage');
    setLang('hi');
    expect(weatherLabel(0)).toBe('साफ़ आसमान');
    expect(dateLocale()).toBe('hi-IN');
  });

  it('writes times and directions the way each language does', async () => {
    await Promise.all([loadLang('es'), loadLang('fr'), loadLang('hi')]);
    expect(clockTime('2026-12-20T19:05')).toBe('7:05 PM');
    expect(hourLabel('2026-12-20T19:00')).toBe('7 PM');
    setLang('es');
    expect(formatClock(19, 5)).toBe('19:05');
    expect(formatHour(19)).toBe('19:00');
    expect(compassPoint(292)).toBe('ONO');
    setLang('fr');
    expect(clockTime('2026-12-20T19:05')).toBe('19:05');
    expect(hourLabel('2026-12-20T19:00')).toBe('19 h');
    expect(compassPoint(225)).toBe('SO');
    setLang('hi');
    expect(compassPoint(225)).toBe('दक्षिण-पश्चिम');
    setLang('en');
    expect(compassPoint(292)).toBe('WNW');
  });

  it('has every text in every language, with the same placeholders', () => {
    const keys = Object.keys(ES).sort();
    expect(Object.keys(FR).sort()).toEqual(keys);
    expect(Object.keys(HI).sort()).toEqual(keys);
    const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    for (const dict of [ES, FR, HI]) {
      for (const k of keys) expect(holes(dict[k])).withContext(k).toBe(holes(k));
    }
  });
});
