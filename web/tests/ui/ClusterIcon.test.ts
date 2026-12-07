// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { cs } from '../../src/i18n/cs';
import { de } from '../../src/i18n/de';
import { en } from '../../src/i18n/en';
import { I18n } from '../../src/i18n/I18n';
import { ClusterIcon, clusterFreshness, inkFor, meanOfPresent, relativeLuminance } from '../../src/ui/ClusterIcon';
import type { TemperatureReading } from '../../src/ui/MarkerLook';
import { NO_VALUE_COLOR, TemperatureScale } from '../../src/ui/palette';

const icon = new ClusterIcon(new I18n({ cs, de, en }, 'cs'), new TemperatureScale());

/** Synthetic readings: a current one, a stale one and one without a value. */
const now = (tempC: number): TemperatureReading => ({ tempC, stale: false });
const old = (tempC: number): TemperatureReading => ({ tempC, stale: true });
const none: TemperatureReading = { tempC: null, stale: false };

describe('ClusterIcon', () => {
  it('colours a cluster by the mean last valid temperature, stale members included', () => {
    // (12 + 18) / 2 = 15 °C → class [15, 20) → #fe9929; the stale 18 °C counts, the empty one not.
    const look = icon.appearance([now(12), none, old(18)], 0);
    expect(look).toEqual({ className: 'sensor-cluster', freshness: 'current', background: '#fe9929', ink: '#0b0b0b' });
    // (−6 + −10) / 2 = −8 °C → class below −5 → #08519c, white text.
    expect(icon.appearance([now(-6), now(-10)], 1)).toEqual({
      className: 'sensor-cluster sensor-cluster--selected',
      freshness: 'current',
      background: '#08519c',
      ink: '#ffffff',
    });
    // −4 °C → #3182bd: dark text has the higher contrast (4.7 : 1 against 4.2 : 1).
    expect(icon.appearance([now(-4)], 0).ink).toBe('#0b0b0b');
  });

  it('keeps the colour and adds the stale class when no member is current', () => {
    // (20 + 24) / 2 = 22 °C → class [20, 25) → #ec7014; dark text 6.5 : 1 against white 3.0 : 1.
    expect(icon.appearance([old(20), old(24)], 0)).toEqual({
      className: 'sensor-cluster sensor-cluster--stale',
      freshness: 'stale',
      background: '#ec7014',
      ink: '#0b0b0b',
    });
    // A member without a value does not make the cluster current; the selection ring stays.
    expect(icon.appearance([old(20), none], 1)).toEqual({
      className: 'sensor-cluster sensor-cluster--stale sensor-cluster--selected',
      freshness: 'stale',
      background: '#ec7014',
      ink: '#0b0b0b',
    });
  });

  it('is grey with the no-value class only when no member has a value', () => {
    expect(icon.appearance([none, none], 0)).toEqual({
      className: 'sensor-cluster sensor-cluster--no-value',
      freshness: 'none',
      background: NO_VALUE_COLOR,
      ink: '#0b0b0b',
    });
  });

  it('shows the count, an accessible name and the colours', () => {
    const content = icon.content(5, icon.appearance([now(22)], 0));
    expect(content.querySelector('[aria-hidden]')?.textContent).toBe('5');
    expect(content.querySelector('.visually-hidden')?.textContent).toBe('Skupina čidel: 5 – přiblížit');
    expect(content.style.background).toBe('rgb(236, 112, 20)');
    expect(content.style.color).toBe('rgb(11, 11, 11)');
  });

  it('says in the accessible name when the cluster is stale or has no value', () => {
    const stale = icon.content(3, icon.appearance([old(22), old(21), none], 0));
    expect(stale.querySelector('.visually-hidden')?.textContent).toBe('Skupina čidel: 3, neaktuální – přiblížit');
    const empty = icon.content(2, icon.appearance([none, none], 0));
    expect(empty.querySelector('.visually-hidden')?.textContent).toBe('Skupina čidel: 2, bez hodnoty – přiblížit');
  });
});

describe('clusterFreshness', () => {
  it('takes the best freshness of the members', () => {
    expect(clusterFreshness([old(1), now(2), none])).toBe('current');
    expect(clusterFreshness([old(1), none])).toBe('stale');
    expect(clusterFreshness([none, { tempC: null, stale: true }])).toBe('none');
    expect(clusterFreshness([])).toBe('none');
  });
});

describe('colour helpers', () => {
  it('computes WCAG luminance and picks the better ink', () => {
    expect(relativeLuminance('#ffffff')).toBeCloseTo(1, 6);
    expect(relativeLuminance('#000000')).toBe(0);
    expect(inkFor('#fec44f')).toBe('#0b0b0b');
    expect(inkFor('#08519c')).toBe('#ffffff');
    expect(() => relativeLuminance('red')).toThrow('Not a #rrggbb colour: red');
  });

  it('averages present values only', () => {
    expect(meanOfPresent([1, null, 2])).toBe(1.5);
    expect(meanOfPresent([null])).toBeNull();
    expect(meanOfPresent([])).toBeNull();
  });
});
