// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { cs } from '../../src/i18n/cs';
import { de } from '../../src/i18n/de';
import { en } from '../../src/i18n/en';
import { I18n } from '../../src/i18n/I18n';
import { MapLegend } from '../../src/ui/MapLegend';
import { TemperatureScale } from '../../src/ui/palette';

const i18n = new I18n({ cs, de, en }, 'cs');
const legend = new MapLegend(i18n, new TemperatureScale());

describe('MapLegend', () => {
  it('lists the 9 temperature classes warmest first, then stale and no value', () => {
    const rows = legend.rows();
    expect(legend.title()).toBe('Poslední teplota (°C)');
    expect(rows.map((row) => row.textContent)).toEqual([
      '≥ 30',
      '25 – 30',
      '20 – 25',
      '15 – 20',
      '10 – 15',
      '5 – 10',
      '0 – 5',
      '-5 – 0',
      '< -5',
      'neaktuální (poslední hodnota)',
      'bez hodnoty',
    ]);
    const swatch = (index: number): HTMLElement | null => rows[index]?.querySelector('span') ?? null;
    // Warmest class #8c2d04, coldest #08519c.
    expect(swatch(0)?.style.background).toBe('rgb(140, 45, 4)');
    expect(swatch(8)?.style.background).toBe('rgb(8, 81, 156)');
    expect(swatch(0)?.className).toBe('map-legend__swatch');
  });

  it('shows the stale style over the temperature colours and the no-value style in grey', () => {
    const rows = legend.rows();
    const stale = rows[9]?.querySelector('span');
    const noValue = rows[10]?.querySelector('span');
    expect(stale?.className).toBe('map-legend__swatch map-legend__swatch--stale');
    expect(stale?.style.background).toContain('linear-gradient');
    expect(stale?.style.background).toContain('rgb(8, 81, 156)');
    expect(stale?.style.background).toContain('rgb(140, 45, 4)');
    expect(noValue?.className).toBe('map-legend__swatch map-legend__swatch--no-value');
    // NO_VALUE_COLOR #7d7b74.
    expect(noValue?.style.background).toBe('rgb(125, 123, 116)');
  });

  it('is translated', () => {
    i18n.setLanguage('en');
    const texts = legend.rows().map((row) => row.textContent);
    expect(texts.slice(-2)).toEqual(['stale (last value)', 'no value']);
    expect(legend.title()).toBe('Latest temperature (°C)');
    i18n.setLanguage('de');
    expect(legend.rows().map((row) => row.textContent).slice(-2)).toEqual(['veraltet (letzter Wert)', 'kein Wert']);
    i18n.setLanguage('cs');
  });
});
