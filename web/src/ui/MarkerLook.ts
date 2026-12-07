import type { SensorInfo } from '../app/SensorCatalog';
import type { LatestSample } from '../contract';
import type { I18n } from '../i18n/I18n';
import { NO_VALUE_COLOR, type TemperatureScale } from './palette';

/** Radius of a sensor marker on the map, px. */
export const MARKER_RADIUS_PX = 10;
/** Radius of a selected sensor marker, px. */
export const SELECTED_MARKER_RADIUS_PX = 13;
/** Outline of every marker (dark, so it reads on map tiles and on every fill). */
export const MARKER_OUTLINE = '#0b0b0b';
const CURRENT_OUTLINE_WIDTH_PX = 1.5;
/** A stale or value-less marker has a thicker outline, so its dashes stay visible. */
const DASHED_OUTLINE_WIDTH_PX = 2;
const SELECTED_OUTLINE_WIDTH_PX = 3;
/** SVG `stroke-dasharray` of a stale or value-less marker outline, px. */
export const DASHED_OUTLINE = '4 3';
const VALUE_DECIMALS = 1;

/**
 * How current a sensor's last valid temperature is: `current`, `stale` (older than the staleness
 * threshold, still shown in colour) or `none` (no valid temperature at all, shown grey).
 */
export type Freshness = 'current' | 'stale' | 'none';

/** The last valid temperature of one sensor (`latest.json`) and whether it is stale. */
export interface TemperatureReading {
  /** Last valid temperature, °C; `null` when the sensor has none. */
  readonly tempC: number | null;
  readonly stale: boolean;
}

/** Reading of a `latest.json` sample; a missing sample is a reading without a value. */
export function readingOf(latest: LatestSample | null): TemperatureReading {
  return latest === null ? { tempC: null, stale: false } : { tempC: latest.temp_c, stale: latest.stale };
}

/** Freshness of a reading; a reading without a value is `none` whatever its `stale` flag. */
export function freshnessOf(reading: TemperatureReading): Freshness {
  if (reading.tempC === null) {
    return 'none';
  }
  return reading.stale ? 'stale' : 'current';
}

/** Leaflet-independent paint of a circle marker. */
export interface MarkerPaint {
  readonly radiusPx: number;
  readonly fillColor: string;
  readonly outlineWidthPx: number;
  /** SVG dash pattern of the outline; `undefined` for a solid outline. */
  readonly dashArray: string | undefined;
}

/**
 * Look of one sensor marker on the map (owner request of 2026-12-07, WP-3.9).
 *
 * The fill is the temperature-scale colour of the sensor's **last valid temperature**, stale or
 * not. A stale reading keeps its colour and gets a thicker dashed outline; only a sensor without
 * any valid temperature is grey (dashed as well). Colour is never the only cue: the tooltip and
 * the accessible name say "neaktuální, naposledy <local date and time>" for a stale reading.
 */
export class SensorMarkerLook {
  /**
   * @param i18n - Translations and number/date formatting.
   * @param scale - Temperature colour scale.
   * @param timeZone - Display time zone (IANA name) of the sample times.
   */
  constructor(
    private readonly i18n: I18n,
    private readonly scale: TemperatureScale,
    private readonly timeZone: string,
  ) {}

  /** Radius, fill and outline of the sensor's marker. */
  paint(sensor: SensorInfo, selected: boolean): MarkerPaint {
    const reading = readingOf(sensor.latest);
    const freshness = freshnessOf(reading);
    const dashed = freshness !== 'current';
    let outlineWidthPx = dashed ? DASHED_OUTLINE_WIDTH_PX : CURRENT_OUTLINE_WIDTH_PX;
    if (selected) {
      outlineWidthPx = SELECTED_OUTLINE_WIDTH_PX;
    }
    return {
      radiusPx: selected ? SELECTED_MARKER_RADIUS_PX : MARKER_RADIUS_PX,
      fillColor: reading.tempC === null ? NO_VALUE_COLOR : this.scale.colorFor(reading.tempC),
      outlineWidthPx,
      dashArray: dashed ? DASHED_OUTLINE : undefined,
    };
  }

  /**
   * Tooltip lines below the label: the value and its local time, prefixed "neaktuální, naposledy"
   * when stale; just "bez hodnoty" when there is no valid temperature.
   */
  detailLines(sensor: SensorInfo): readonly string[] {
    const time = this.timeText(sensor.latest);
    const value = this.valueText(sensor.latest);
    return time === null ? [value] : [value, time];
  }

  /** Accessible name of the marker, e.g. "Sensor A: 12,3 °C, neaktuální, naposledy 5. 12. 2026 14:00". */
  accessibleName(sensor: SensorInfo): string {
    return `${sensor.label}: ${this.detailLines(sensor).join(', ')}`;
  }

  private valueText(latest: LatestSample | null): string {
    return latest?.temp_c === null || latest === null
      ? this.i18n.t('noValue')
      : `${this.i18n.formatNumber(latest.temp_c, VALUE_DECIMALS)} °C`;
  }

  private timeText(latest: LatestSample | null): string | null {
    if (latest?.temp_c === null || latest === null) {
      return null;
    }
    const time = this.i18n.formatDateTime(latest.t, this.timeZone);
    return latest.stale ? this.i18n.t('staleSince', { time }) : time;
  }
}
