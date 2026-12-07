import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import type { SensorCatalog, SensorInfo } from '../app/SensorCatalog';
import type { I18n } from '../i18n/I18n';
import { CLUSTER_ICON_SIZE_PX, ClusterIcon } from './ClusterIcon';
import { el } from './dom';
import { MapLegend } from './MapLegend';
import { MARKER_OUTLINE, MARKER_RADIUS_PX, readingOf, SensorMarkerLook } from './MarkerLook';
import type { TemperatureScale } from './palette';

/** Free tile layers (no API key); attribution as required by the providers. */
const OSM_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const TOPO_URL = 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png';
const TOPO_ATTRIBUTION = `${OSM_ATTRIBUTION}, SRTM | style &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)`;
/** Highest zoom the providers serve (OpenTopoMap stops at 17). */
const OSM_MAX_ZOOM = 19;
const TOPO_MAX_ZOOM = 17;
/** Zoom used when the sensors are too close together to fit meaningfully. */
const MAX_FIT_ZOOM = 16;
const FIT_PADDING_PX = 40;
/** Extra gap kept between two markers or cluster badges on screen, px. */
const CLUSTER_MARGIN_PX = 8;
/**
 * `maxClusterRadius` of `leaflet.markercluster`, px: markers closer than this on screen merge into
 * a cluster badge. It is the larger of a marker's and a badge's diameter plus
 * {@link CLUSTER_MARGIN_PX} (34 + 8 = 42 px), so neither markers nor badges overlap. A radius of
 * one marker diameter (28 px, the first choice) left badges overlapping, because a badge (34 px)
 * is larger than a marker: with 200 synthetic sensors the desktop overview showed 26 badges, many
 * of them touching, against 16 at 44 px and 8 at 60 px (docs/web.md, "Clustering"). Change this
 * constant to cluster more or less aggressively.
 */
export const CLUSTER_RADIUS_PX = Math.max(2 * MARKER_RADIUS_PX, CLUSTER_ICON_SIZE_PX) + CLUSTER_MARGIN_PX;

/** Receives clicks on sensor markers; `compare` is true for ctrl/cmd-click. */
export type SensorClickHandler = (sensorId: string, compare: boolean) => void;

/**
 * Leaflet map of the sensors: circle markers coloured by the last valid temperature, stale or
 * not (a stale one has a dashed outline; grey and dashed only without any value, see
 * {@link SensorMarkerLook}), a legend, tooltips and click selection. Markers that
 * would overlap are merged into clusters (`leaflet.markercluster`); a click on a cluster, or
 * Enter on a focused one, zooms in (or spreads the markers at the highest zoom).
 */
export class MapView {
  private readonly map: L.Map;
  private readonly markers = new Map<string, L.CircleMarker>();
  private readonly sensorIds = new Map<L.Layer, string>();
  private readonly clusters: L.MarkerClusterGroup;
  private readonly clusterIcon: ClusterIcon;
  private readonly markerLook: SensorMarkerLook;
  private readonly mapLegend: MapLegend;
  private selectedIds: readonly string[] = [];
  private readonly legend: L.Control;
  private readonly legendBody: HTMLDetailsElement;
  private readonly legendSummary = el('summary', { class: 'map-legend__title' });
  private readonly legendList = el('ul');

  /**
   * @param root - Element the map fills.
   * @param catalog - Sensors to show.
   * @param i18n - Translations and formatting.
   * @param scale - Temperature colour scale.
   * @param timeZone - Display time zone for tooltip times.
   * @param legendCollapsed - Start with the legend collapsed (phones).
   * @param onClick - Called when a marker is clicked or activated with Enter/Space.
   */
  constructor(
    root: HTMLElement,
    private readonly catalog: SensorCatalog,
    private readonly i18n: I18n,
    scale: TemperatureScale,
    timeZone: string,
    legendCollapsed: boolean,
    private readonly onClick: SensorClickHandler,
  ) {
    this.markerLook = new SensorMarkerLook(i18n, scale, timeZone);
    this.mapLegend = new MapLegend(i18n, scale);
    this.legendBody = el('details', { class: 'map-legend', open: !legendCollapsed }, [this.legendSummary, this.legendList]);
    L.DomEvent.disableClickPropagation(this.legendBody);
    this.map = L.map(root, { zoomControl: true });
    const osm = L.tileLayer(OSM_URL, { attribution: OSM_ATTRIBUTION, maxZoom: OSM_MAX_ZOOM });
    const topo = L.tileLayer(TOPO_URL, { attribution: TOPO_ATTRIBUTION, maxZoom: TOPO_MAX_ZOOM });
    osm.addTo(this.map);
    L.control.layers({ OpenStreetMap: osm, OpenTopoMap: topo }, {}, { position: 'topright' }).addTo(this.map);
    this.clusterIcon = new ClusterIcon(i18n, scale);
    this.clusters = L.markerClusterGroup({
      maxClusterRadius: CLUSTER_RADIUS_PX,
      showCoverageOnHover: false,
      iconCreateFunction: (cluster) => this.createClusterIcon(cluster),
    });
    for (const sensor of catalog.sensors) {
      const marker = L.circleMarker([sensor.lat, sensor.lon], this.style(sensor, false));
      marker.on('click', (event: L.LeafletMouseEvent) => {
        onClick(sensor.id, event.originalEvent.ctrlKey || event.originalEvent.metaKey);
      });
      // Leaflet creates a new SVG element each time a marker enters the map (clusters split).
      marker.on('add', () => {
        this.decorate(sensor, marker);
      });
      this.markers.set(sensor.id, marker);
      this.sensorIds.set(marker, sensor.id);
      this.clusters.addLayer(marker);
    }
    this.clusters.addTo(this.map);
    this.legend = new L.Control({ position: 'bottomleft' });
    this.legend.onAdd = () => this.legendBody;
    this.legend.addTo(this.map);
    this.fitToSensors();
    new ResizeObserver(() => {
      this.map.invalidateSize();
    }).observe(root);
  }

  /** Update tooltips, legend, selection highlight and the cluster badges. */
  render(selectedIds: readonly string[]): void {
    this.selectedIds = selectedIds;
    this.map.getContainer().setAttribute('aria-label', this.i18n.t('mapLabel'));
    for (const sensor of this.catalog.sensors) {
      const marker = this.markers.get(sensor.id);
      if (marker !== undefined) {
        const selected = selectedIds.includes(sensor.id);
        marker.setStyle(this.style(sensor, selected));
        marker.setRadius(this.markerLook.paint(sensor, selected).radiusPx);
        marker.bindTooltip(this.tooltip(sensor), { direction: 'top' });
        this.decorate(sensor, marker);
      }
    }
    this.clusters.refreshClusters();
    this.renderLegend();
  }

  /** Accessible name, pressed state and keyboard handling of a marker's element, if on the map. */
  private decorate(sensor: SensorInfo, marker: L.CircleMarker): void {
    const element = marker.getElement();
    if (element !== undefined) {
      this.makeKeyboardAccessible(element, sensor.id);
      element.setAttribute('aria-label', this.markerLook.accessibleName(sensor));
      element.setAttribute('aria-pressed', String(this.selectedIds.includes(sensor.id)));
    }
  }

  /**
   * Badge of a cluster: coloured by the mean last valid temperature of its members, highlighted
   * when it hides a selected sensor.
   */
  private createClusterIcon(cluster: L.MarkerCluster): L.DivIcon {
    const members = cluster
      .getAllChildMarkers()
      .map((marker) => this.catalog.get(this.sensorIds.get(marker) ?? ''))
      .filter((sensor): sensor is SensorInfo => sensor !== undefined);
    const selectedCount = members.filter((sensor) => this.selectedIds.includes(sensor.id)).length;
    const appearance = this.clusterIcon.appearance(
      members.map((sensor) => readingOf(sensor.latest)),
      selectedCount,
    );
    return L.divIcon({
      html: this.clusterIcon.content(members.length, appearance),
      className: appearance.className,
      iconSize: L.point(CLUSTER_ICON_SIZE_PX, CLUSTER_ICON_SIZE_PX),
    });
  }

  /**
   * Turn the marker's SVG path into a button: focusable, named, Enter/Space selects it and
   * Ctrl/⌘ + Enter/Space toggles it in the comparison (like a click). Leaflet creates the path
   * only once the map has a view, so this runs on render and only once per element.
   */
  private makeKeyboardAccessible(element: Element, sensorId: string): void {
    if (element.getAttribute('role') === 'button') {
      return;
    }
    element.setAttribute('role', 'button');
    element.setAttribute('tabindex', '0');
    element.addEventListener('keydown', (event: Event) => {
      if (!(event instanceof KeyboardEvent)) {
        return;
      }
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        this.onClick(sensorId, event.ctrlKey || event.metaKey);
      }
    });
  }

  /** Recompute the map size after its container changed. */
  invalidateSize(): void {
    this.map.invalidateSize();
  }

  /** Zoom and pan so that all sensors are visible. */
  fitToSensors(): void {
    const points = this.catalog.sensors.map((s): L.LatLngTuple => [s.lat, s.lon]);
    if (points.length > 0) {
      const legendHeightPx = this.legendBody.offsetHeight;
      this.map.fitBounds(L.latLngBounds(points), {
        paddingTopLeft: [FIT_PADDING_PX, FIT_PADDING_PX],
        paddingBottomRight: [FIT_PADDING_PX, FIT_PADDING_PX + legendHeightPx],
        maxZoom: MAX_FIT_ZOOM,
      });
    }
  }

  private style(sensor: SensorInfo, selected: boolean): L.CircleMarkerOptions {
    const paint = this.markerLook.paint(sensor, selected);
    return {
      radius: paint.radiusPx,
      fillColor: paint.fillColor,
      fillOpacity: 1,
      color: MARKER_OUTLINE,
      weight: paint.outlineWidthPx,
      dashArray: paint.dashArray,
    };
  }

  private tooltip(sensor: SensorInfo): HTMLElement {
    const lines = this.markerLook.detailLines(sensor).flatMap((line) => [el('br'), line]);
    return el('div', {}, [el('strong', {}, [sensor.label]), ...lines]);
  }

  private renderLegend(): void {
    this.legendSummary.textContent = this.mapLegend.title();
    this.legendList.replaceChildren(...this.mapLegend.rows());
  }
}
