import type { I18n } from '../i18n/I18n';
import { el } from './dom';
import { NO_VALUE_COLOR, type TemperatureScale } from './palette';

const SWATCH_CLASS = 'map-legend__swatch';
const STALE_SWATCH_CLASS = 'map-legend__swatch map-legend__swatch--stale';
const NO_VALUE_SWATCH_CLASS = 'map-legend__swatch map-legend__swatch--no-value';

/**
 * Content of the map legend: one row per temperature class (warmest first), then "neaktuální
 * (poslední hodnota)" with the stale style (a dashed outline around the temperature colours, as a
 * stale marker keeps its colour) and "bez hodnoty" with the grey, dashed no-value style.
 */
export class MapLegend {
  /**
   * @param i18n - Translations.
   * @param scale - Temperature colour scale of the markers.
   */
  constructor(
    private readonly i18n: I18n,
    private readonly scale: TemperatureScale,
  ) {}

  /** Title of the legend, with the unit. */
  title(): string {
    return `${this.i18n.t('legendTitle')} (°C)`;
  }

  /** Legend rows as `<li>` elements. */
  rows(): HTMLLIElement[] {
    const classRows = [...this.scale.classes].reverse().map((cls) => {
      const swatch = el('span', { class: SWATCH_CLASS });
      swatch.style.background = cls.color;
      return el('li', {}, [swatch, this.classLabel(cls.lowerC, cls.upperC)]);
    });
    const staleSwatch = el('span', { class: STALE_SWATCH_CLASS });
    staleSwatch.style.background = this.staleSwatchBackground();
    const noValueSwatch = el('span', { class: NO_VALUE_SWATCH_CLASS });
    noValueSwatch.style.background = NO_VALUE_COLOR;
    return [
      ...classRows,
      el('li', {}, [staleSwatch, this.i18n.t('legendStale')]),
      el('li', {}, [noValueSwatch, this.i18n.t('noValue')]),
    ];
  }

  /** All temperature colours side by side: a stale marker may have any of them. */
  private staleSwatchBackground(): string {
    return `linear-gradient(to right, ${this.scale.classes.map((cls) => cls.color).join(', ')})`;
  }

  private classLabel(lowerC: number | null, upperC: number | null): string {
    if (lowerC === null) {
      return `< ${upperC ?? ''}`;
    }
    return upperC === null ? `≥ ${lowerC}` : `${lowerC} – ${upperC}`;
  }
}
