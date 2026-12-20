import { alertServices, fromEccc, fromNws, inCanadaArea, inUsArea, sortAlerts } from './alerts';

describe('weather warnings', () => {
  it('knows which places each service covers', () => {
    expect(inUsArea(40.71, -74.01)).toBeTrue(); // New York
    expect(inCanadaArea(40.71, -74.01)).toBeFalse();
    expect(inCanadaArea(43.65, -79.38)).toBeTrue(); // Toronto: both, near the border
    expect(inUsArea(51.51, -0.13)).toBeFalse(); // London: neither
    expect(inCanadaArea(51.51, -0.13)).toBeFalse();
  });

  it('asks only the place’s own country’s service when its country is known', () => {
    expect(alertServices(43.65, -79.38, 'CA')).toEqual({ nws: false, eccc: true }); // Toronto
    expect(alertServices(42.33, -83.05, 'US')).toEqual({ nws: true, eccc: false }); // Detroit
    expect(alertServices(18.47, -66.11, 'PR')).toEqual({ nws: true, eccc: false }); // San Juan
    expect(alertServices(51.51, -0.13, 'GB')).toEqual({ nws: false, eccc: false });
    // Unknown country: both, near the border.
    expect(alertServices(43.65, -79.38)).toEqual({ nws: true, eccc: true });
  });

  it('reads US National Weather Service alerts, leaving out tests and cancellations', () => {
    const list = fromNws({
      features: [
        {
          properties: {
            event: 'Winter Weather Advisory',
            severity: 'Moderate',
            areaDesc: 'Western Capes',
            ends: '2026-12-20T18:00:00-09:00',
            description: 'Snow and blowing snow expected.',
            instruction: 'Slow down.',
            status: 'Actual',
            messageType: 'Update',
          },
        },
        { properties: { event: 'Test Message', status: 'Test' } },
        { properties: { event: 'Gale Warning', status: 'Actual', messageType: 'Cancel' } },
      ],
    });
    expect(list.length).toBe(1);
    expect(list[0]).toEqual({
      title: 'Winter Weather Advisory',
      severity: 'moderate',
      area: 'Western Capes',
      until: Date.parse('2026-12-21T03:00:00Z'),
      text: 'Snow and blowing snow expected.\n\nSlow down.',
      source: 'US National Weather Service',
    });
  });

  it('reads Environment Canada alerts once each, leaving out ended ones', () => {
    const one = {
      alert_name_en: 'snowfall warning',
      alert_type: 'warning',
      alert_text_en: 'Heavy snow continues.',
      feature_name_en: 'City of Toronto',
      status_en: 'continued',
      event_end_datetime: '2026-12-20T17:00:00.000Z',
      risk_colour_en: 'yellow',
    };
    const list = fromEccc({
      features: [
        { properties: one },
        { properties: { ...one, feature_name_en: 'Mississauga' } },
        { properties: { ...one, alert_name_en: 'wind warning', status_en: 'ended' } },
        { properties: { ...one, alert_name_en: 'special weather statement', alert_type: 'statement' } },
      ],
    });
    expect(list.map((a) => a.title)).toEqual(['Snowfall warning', 'Special weather statement']);
    expect(list[0].severity).toBe('severe');
    expect(list[1].severity).toBe('minor');
    expect(list[0].until).toBe(Date.parse('2026-12-20T17:00:00Z'));
  });

  it('puts the most serious first', () => {
    const base = { area: '', until: null, text: '', source: 'Environment Canada' as const };
    const sorted = sortAlerts([
      { ...base, title: 'b', severity: 'minor' },
      { ...base, title: 'a', severity: 'extreme' },
      { ...base, title: 'c', severity: 'moderate' },
    ]);
    expect(sorted.map((a) => a.title)).toEqual(['a', 'c', 'b']);
  });
});
