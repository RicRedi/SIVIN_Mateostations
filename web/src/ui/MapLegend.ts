import type { I18n } from '../i18n/I18n';
import { el } from './dom';
import { NO_VALUE_COLOR, type TemperatureScale } from './palette';

const SWATCH_CLASS = 'map-legend__swatch';
const STALE_SWATCH_CLASS = 'map-legend__swatch map-legend__swatch--stale';
const NO_VALUE_SWATCH_CLASS = 'map-legend__swatch map-legend__swatch--no-value';

/**
 * Content of the map legend: one row per temperature class (warmest first), then "neaktuální
 * (poslední hodnota)" with the stale style (a dashed outline around a mid-scale class colour, as a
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
    staleSwatch.style.background = this.staleSwatchColor();
    const noValueSwatch = el('span', { class: NO_VALUE_SWATCH_CLASS });
    noValueSwatch.style.background = NO_VALUE_COLOR;
    return [
      ...classRows,
      el('li', {}, [staleSwatch, this.i18n.t('legendStale')]),
      el('li', {}, [noValueSwatch, this.i18n.t('noValue')]),
    ];
  }

  /**
   * One mid-scale class colour: the dashed outline is the cue, and a single colour keeps it
   * readable on a 12 px swatch (a strip of all nine colours was not).
   */
  private staleSwatchColor(): string {
    return this.scale.classes[Math.floor(this.scale.classes.length / 2)]?.color ?? NO_VALUE_COLOR;
  }

  private classLabel(lowerC: number | null, upperC: number | null): string {
    if (lowerC === null) {
      return `< ${upperC ?? ''}`;
    }
    return upperC === null ? `≥ ${lowerC}` : `${lowerC} – ${upperC}`;
  }
}
