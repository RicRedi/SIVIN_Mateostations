// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { SensorInfo } from '../../src/app/SensorCatalog';
import type { LatestSample } from '../../src/contract';
import { cs } from '../../src/i18n/cs';
import { de } from '../../src/i18n/de';
import { en } from '../../src/i18n/en';
import { I18n } from '../../src/i18n/I18n';
import { freshnessOf, readingOf, SensorMarkerLook } from '../../src/ui/MarkerLook';
import { NO_VALUE_COLOR, TemperatureScale } from '../../src/ui/palette';
import { utc } from '../helpers';

/** 5 Dec 2026 13:00 UTC = 14:00 CET in Europe/Prague. */
const SAMPLE_T = utc(2026, 12, 5, 13, 0);

/** A SYNTHETIC sensor with the given latest sample. */
function sensor(latest: LatestSample | null): SensorInfo {
  return {
    id: '90000001',
    label: 'Čidlo A',
    lat: 48.8,
    lon: 16.6,
    elevation_m: null,
    placedSince: null,
    municipality: null,
    track: null,
    variety: null,
    status: 'active',
    latest,
    hasData: latest !== null,
  };
}

const sample = (tempC: number | null, stale: boolean): LatestSample => ({ t: SAMPLE_T, temp_c: tempC, rh_pct: 80, qc: 0, stale });

const i18n = new I18n({ cs, de, en }, 'cs');
const look = new SensorMarkerLook(i18n, new TemperatureScale(), 'Europe/Prague');

describe('readingOf / freshnessOf', () => {
  it('classifies a reading as current, stale or none', () => {
    expect(readingOf(null)).toEqual({ tempC: null, stale: false });
    expect(readingOf(sample(12.3, true))).toEqual({ tempC: 12.3, stale: true });
    expect(freshnessOf({ tempC: 12.3, stale: false })).toBe('current');
    expect(freshnessOf({ tempC: 12.3, stale: true })).toBe('stale');
    expect(freshnessOf({ tempC: null, stale: true })).toBe('none');
  });
});

describe('SensorMarkerLook.paint', () => {
  it('fills a current marker with its class colour and a solid outline', () => {
    // 12.3 °C → class [10, 15) → #fec44f.
    expect(look.paint(sensor(sample(12.3, false)), false)).toEqual({
      radiusPx: 10,
      fillColor: '#fec44f',
      outlineWidthPx: 1.5,
      dashArray: undefined,
    });
  });

  it('keeps the temperature colour of a stale marker and dashes its outline', () => {
    // 24.0 °C → class [20, 25) → #ec7014.
    expect(look.paint(sensor(sample(24, true)), false)).toEqual({
      radiusPx: 10,
      fillColor: '#ec7014',
      outlineWidthPx: 2,
      dashArray: '4 3',
    });
    expect(look.paint(sensor(sample(24, true)), true)).toEqual({
      radiusPx: 13,
      fillColor: '#ec7014',
      outlineWidthPx: 3,
      dashArray: '4 3',
    });
  });

  it('is grey and dashed only without any valid temperature', () => {
    const expected = { radiusPx: 10, fillColor: NO_VALUE_COLOR, outlineWidthPx: 2, dashArray: '4 3' };
    expect(look.paint(sensor(null), false)).toEqual(expected);
    expect(look.paint(sensor(sample(null, false)), false)).toEqual(expected);
  });
});

describe('SensorMarkerLook texts', () => {
  it('names a current marker with value and local time', () => {
    const current = sensor(sample(12.34, false));
    expect(look.detailLines(current)).toEqual(['12,3 °C', '5. 12. 2026 14:00']);
    expect(look.accessibleName(current)).toBe('Čidlo A: 12,3 °C, 5. 12. 2026 14:00');
  });

  it('says "neaktuální, naposledy <time>" for a stale marker', () => {
    const stale = sensor(sample(24, true));
    expect(look.detailLines(stale)).toEqual(['24,0 °C', 'neaktuální, naposledy 5. 12. 2026 14:00']);
    expect(look.accessibleName(stale)).toBe('Čidlo A: 24,0 °C, neaktuální, naposledy 5. 12. 2026 14:00');
  });

  it('says "bez hodnoty" without a value', () => {
    expect(look.accessibleName(sensor(null))).toBe('Čidlo A: bez hodnoty');
    // A sample without a temperature: no time and no "neaktuální, naposledy" suffix.
    expect(look.detailLines(sensor(sample(null, false)))).toEqual(['bez hodnoty']);
    expect(look.detailLines(sensor(sample(null, true)))).toEqual(['bez hodnoty']);
    expect(look.accessibleName(sensor(sample(null, true)))).toBe('Čidlo A: bez hodnoty');
  });

  it('is translated', () => {
    const stale = sensor(sample(24, true));
    const german = new SensorMarkerLook(new I18n({ cs, de, en }, 'de'), new TemperatureScale(), 'Europe/Prague');
    expect(german.accessibleName(stale)).toBe('Čidlo A: 24,0 °C, veraltet, zuletzt 05.12.2026, 14:00');
    const english = new SensorMarkerLook(new I18n({ cs, de, en }, 'en'), new TemperatureScale(), 'Europe/Prague');
    expect(english.accessibleName(stale)).toBe('Čidlo A: 24.0 °C, stale, last at 5 Dec 2026, 14:00');
    expect(english.accessibleName(sensor(null))).toBe('Čidlo A: no value');
  });
});
