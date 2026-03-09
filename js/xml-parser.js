/**
 * XMLParser — parses City, Route, and Infrastructure XML schemas
 */
export class XMLParser {
  constructor() {
    this.parser = new DOMParser();
  }

  /** Load and parse an XML file from a File object */
  async parseFile(file) {
    const text = await file.text();
    return this.parseText(text);
  }

  /** Parse XML text directly */
  parseText(text) {
    const doc = this.parser.parseFromString(text, 'application/xml');
    const root = doc.documentElement;
    const tag = root.tagName.toLowerCase();

    if (tag === 'ciudad') return { type: 'city', data: this._parseCity(root) };
    if (tag === 'ruta') return { type: 'route', data: this._parseRoute(root) };
    if (tag === 'infraestructura') return { type: 'infrastructure', data: this._parseInfra(root) };

    throw new Error(`Unknown XML schema: <${tag}>`);
  }

  _text(parent, selector, fallback = '') {
    const el = parent.querySelector(selector);
    return el ? el.textContent.trim() : fallback;
  }

  _num(parent, selector, fallback = 0) {
    const v = parseFloat(this._text(parent, selector, String(fallback)));
    return isNaN(v) ? fallback : v;
  }

  _parseCity(root) {
    const meta = root.querySelector('metadades');
    const city = {
      id: root.getAttribute('id'),
      name: root.getAttribute('nombre'),
      country: root.getAttribute('pais'),
      year: root.getAttribute('any'),
      population: this._num(meta, 'poblacio_total'),
      area_km2: this._num(meta, 'area_km2'),
      altitude_m: this._num(meta, 'altitud_m'),
      lat: this._num(meta, 'latitud'),
      lng: this._num(meta, 'longitud'),
      language: this._text(meta, 'idioma'),
      districts: [],
      pois: [],
    };

    root.querySelectorAll('districte').forEach(d => {
      city.districts.push({
        id: d.getAttribute('id'),
        name: this._text(d, 'nom'),
        population: this._num(d, 'poblacio'),
        area_km2: this._num(d, 'area_km2'),
        zone: this._text(d, 'zona'),
        color: this._text(d, 'color', '#4ECDC4'),
      });
    });

    root.querySelectorAll('poi').forEach(p => {
      city.pois.push({
        id: p.getAttribute('id'),
        type: p.getAttribute('tipus'),
        name: this._text(p, 'nom'),
        lat: this._num(p, 'latitud'),
        lng: this._num(p, 'longitud'),
        visitors: this._num(p, 'visitants_any'),
        price_eur: this._num(p, 'preu_entrada_eur'),
      });
    });

    return city;
  }

  _parseRoute(root) {
    const meta = root.querySelector('metadades');
    const route = {
      id: root.getAttribute('id'),
      type: root.getAttribute('tipus'),
      name: root.getAttribute('nom'),
      distance_km: this._num(meta, 'distancia_km'),
      duration_min: this._num(meta, 'durada_min'),
      difficulty: this._text(meta, 'dificultat'),
      surface: this._text(meta, 'superfice'),
      ascent_m: this._num(meta, 'desnivell_positiu_m'),
      descent_m: this._num(meta, 'desnivell_negatiu_m'),
      avg_speed_kmh: this._num(meta, 'velocitat_mitja_kmh'),
      calories: this._num(meta, 'calories_estimades'),
      cost_eur: this._num(meta, 'cost_operatiu_eur') || this._num(meta, 'cost_bicicleta_eur'),
      vehicle: this._text(meta, 'vehicle', 'bicicleta'),
      priority: this._text(meta, 'prioritat', 'normal'),
      waypoints: [],
      segments: [],
      alerts: [],
    };

    root.querySelectorAll('wp').forEach(w => {
      route.waypoints.push({
        id: w.getAttribute('id'),
        order: parseInt(w.getAttribute('ordre'), 10),
        name: this._text(w, 'nom'),
        lat: this._num(w, 'latitud'),
        lng: this._num(w, 'longitud'),
        alt: this._num(w, 'altitud_m'),
        type: this._text(w, 'tipus'),
        siren: this._text(w, 'sirena') === 'true',
      });
    });

    root.querySelectorAll('segment').forEach(s => {
      route.segments.push({
        from: s.getAttribute('wp_inici'),
        to: s.getAttribute('wp_fi'),
        distance_km: this._num(s, 'distancia_km'),
        surface: this._text(s, 'superfice'),
        slope_pct: this._num(s, 'pendent_pct'),
      });
    });

    root.querySelectorAll('alerta').forEach(a => {
      route.alerts.push({
        wp_ref: a.getAttribute('wp_ref'),
        type: this._text(a, 'tipus'),
        description: this._text(a, 'descripcio'),
        severity: this._text(a, 'severitat'),
      });
    });

    return route;
  }

  _parseInfra(root) {
    const meta = root.querySelector('metadades');
    const infra = {
      id: root.getAttribute('id'),
      name: root.getAttribute('nom'),
      type: root.getAttribute('tipus'),
      year: root.getAttribute('any'),
      total_lines: this._num(meta, 'total_linies'),
      total_stations: this._num(meta, 'total_estacions'),
      km_via: this._num(meta, 'km_via'),
      passengers_day: this._num(meta, 'passatgers_dia'),
      passengers_year: this._num(meta, 'passatgers_any'),
      ticket_price: this._num(meta, 'cost_bitllet_senzill_eur'),
      co2_reduction_t: this._num(meta, 'reduccion_co2_t_any'),
      lines: [],
      elements: [],
    };

    root.querySelectorAll('linia').forEach(l => {
      const line = {
        id: l.getAttribute('id'),
        color: l.getAttribute('color'),
        name: this._text(l, 'nom'),
        stations: this._num(l, 'estacions'),
        length_km: this._num(l, 'longitud_km'),
        interval_min: this._num(l, 'interval_min'),
        accessibility: this._text(l, 'accessibilitat'),
        stations_list: [],
      };
      l.querySelectorAll('estacio').forEach(e => {
        line.stations_list.push({
          id: e.getAttribute('id'),
          name: this._text(e, 'nom'),
          lat: this._num(e, 'latitud'),
          lng: this._num(e, 'longitud'),
          interchange: this._text(e, 'intercanvi') === 'true',
          elevator: this._text(e, 'ascensor') === 'true',
          accessibility: this._text(e, 'accessibilitat'),
        });
      });
      infra.lines.push(line);
    });

    root.querySelectorAll('element').forEach(el => {
      infra.elements.push({
        id: el.getAttribute('id'),
        type: el.getAttribute('tipus'),
        name: this._text(el, 'nom'),
        lat: this._num(el, 'latitud'),
        lng: this._num(el, 'longitud'),
        extra: {
          llits: this._num(el, 'llits'),
          urgencies: this._text(el, 'urgencies') === 'true',
          alumnes: this._num(el, 'alumnes'),
          area_ha: this._num(el, 'area_ha'),
        },
      });
    });

    return infra;
  }
}
