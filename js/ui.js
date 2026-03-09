/**
 * ui.js — Main controller wiring all Smart City modules together
 */
import { XMLParser } from './xml-parser.js';
import { Calculator } from './calculator.js';
import { Scene3D } from './scene3d.js';

const SAMPLES = [
  { label: '🏙️ Barcelona (Ciutat)', file: 'data/city_barcelona.xml' },
  { label: '🏙️ València (Ciutat)', file: 'data/city_valencia.xml' },
  { label: '🚴 Ruta Litoral (Ciclista)', file: 'data/route_cycling.xml' },
  { label: '🚨 Ruta Emergència (Ambulància)', file: 'data/route_emergency.xml' },
  { label: '🚇 Metro Barcelona (Infraestructura)', file: 'data/infrastructure_metro.xml' },
];

const MODES = {
  tourism:     { label: 'Turisme',         icon: '🗺️',  accent: '#FF6B35' },
  mobility:    { label: 'Mobilitat',        icon: '🚆',  accent: '#00D4FF' },
  urbanism:    { label: 'Urbanisme',        icon: '🏗️',  accent: '#A855F7' },
  emergencies: { label: 'Emergències',      icon: '🚨',  accent: '#FF4444' },
  videogame:   { label: 'Videojoc',         icon: '🎮',  accent: '#44FF88' },
  art:         { label: 'Art de Dades',     icon: '🎨',  accent: '#FFD700' },
};

class SmartCityApp {
  constructor() {
    this.parser = new XMLParser();
    this.currentData = null;
    this.comparisonData = null;
    this.currentMode = 'mobility';
    this.simRunning = false;
    this._sceneReady = false;

    // Try to init 3D scene — if THREE.js is unavailable, degrade gracefully
    try {
      if (window.THREE) {
        this.scene = new Scene3D('scene-canvas');
        this._sceneReady = true;
      } else {
        console.warn('Three.js not loaded — 3D scene disabled');
        this._showSceneFallback();
      }
    } catch (e) {
      console.error('Scene3D init error:', e);
      this._showSceneFallback();
    }

    this._buildSampleButtons();
    this._buildModeButtons();
    this._wireEvents();
    this._setMode('mobility');

    // Progress callback from 3D scene
    if (this._sceneReady) {
      this.scene.onProgressUpdate((t) => {
        const pct = Math.round(t * 100);
        const el = document.getElementById('sim-progress');
        if (el) el.style.width = pct + '%';
        const dist = this.currentData?.type === 'route'
          ? (this.currentData.stats.distance_km * t).toFixed(2)
          : '0';
        const distEl = document.getElementById('sim-distance');
        if (distEl) distEl.textContent = dist + ' km';
      });
    }
  }

  _showSceneFallback() {
    const canvas = document.getElementById('scene-canvas');
    if (canvas) {
      canvas.style.display = 'none';
      const wrap = canvas.parentElement;
      const msg = document.createElement('div');
      msg.style.cssText = 'display:flex;align-items:center;justify-content:center;height:100%;color:#8888aa;flex-direction:column;gap:12px;';
      msg.innerHTML = '<div style="font-size:48px;opacity:0.3">🏙️</div><p style="font-size:13px">Carregant Three.js... actualitza la pàgina si no apareix el visor 3D.</p>';
      wrap.appendChild(msg);
    }
  }

  _buildSampleButtons() {
    const container = document.getElementById('sample-list');
    SAMPLES.forEach((s, i) => {
      const btn = document.createElement('button');
      btn.className = 'sample-btn';
      btn.textContent = s.label;
      btn.dataset.index = i;
      btn.addEventListener('click', () => this._loadSampleA(i));
      container.appendChild(btn);
    });

    const container2 = document.getElementById('compare-sample-list');
    SAMPLES.forEach((s, i) => {
      const btn = document.createElement('button');
      btn.className = 'sample-btn small';
      btn.textContent = s.label;
      btn.dataset.index = i;
      btn.addEventListener('click', () => this._loadSampleB(i));
      container2.appendChild(btn);
    });
  }

  _buildModeButtons() {
    const container = document.getElementById('mode-buttons');
    Object.entries(MODES).forEach(([key, m]) => {
      const btn = document.createElement('button');
      btn.className = 'mode-btn';
      btn.dataset.mode = key;
      btn.innerHTML = `<span class="mode-icon">${m.icon}</span><span>${m.label}</span>`;
      btn.addEventListener('click', () => this._setMode(key));
      container.appendChild(btn);
    });
  }

  _wireEvents() {
    // File upload
    const fileInput = document.getElementById('file-input');
    const dropZone = document.getElementById('drop-zone');

    document.getElementById('upload-btn').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', e => {
      if (e.target.files[0]) this._loadFile(e.target.files[0], 'A');
    });

    dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
    dropZone.addEventListener('drop', e => {
      e.preventDefault();
      dropZone.classList.remove('drag-over');
      const f = e.dataTransfer.files[0];
      if (f) this._loadFile(f, 'A');
    });

    // Filter
    document.getElementById('filter-input').addEventListener('input', e => this._applyFilter(e.target.value));

    // Type filter
    document.getElementById('type-filter').addEventListener('change', e => this._applyTypeFilter(e.target.value));

    // Simulation controls
    document.getElementById('sim-btn').addEventListener('click', () => this._toggleSim());
    document.getElementById('sim-speed').addEventListener('input', e => {
      const s = parseFloat(e.target.value);
      if (this._sceneReady) this.scene.setSpeed(s);
      document.getElementById('speed-label').textContent = s.toFixed(1) + '×';
    });

    // Night toggle
    document.getElementById('night-btn').addEventListener('click', () => {
      if (this._sceneReady) this.scene.toggleNight();
      document.getElementById('night-btn').classList.toggle('active');
    });

    // Panel tabs
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const panel = btn.dataset.panel;
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById('panel-' + panel).classList.add('active');
      });
    });

    // Compare btn
    document.getElementById('compare-btn').addEventListener('click', () => this._showComparison());
  }

  async _loadSampleA(idx) {
    this._setLoading(true);
    try {
      const resp = await fetch(SAMPLES[idx].file);
      const text = await resp.text();
      const result = this.parser.parseText(text);
      this._setData(result, 'A');
    } catch (e) {
      this._showError('Error carregant mostra: ' + e.message);
    }
    this._setLoading(false);
  }

  async _loadSampleB(idx) {
    this._setLoading(true);
    try {
      const resp = await fetch(SAMPLES[idx].file);
      const text = await resp.text();
      const result = this.parser.parseText(text);
      this._setData(result, 'B');
    } catch (e) {
      this._showError('Error carregant mostra: ' + e.message);
    }
    this._setLoading(false);
  }

  async _loadFile(file, slot) {
    this._setLoading(true);
    try {
      const result = await this.parser.parseFile(file);
      this._setData(result, slot);
    } catch (e) {
      this._showError('Error parsejant XML: ' + e.message);
    }
    this._setLoading(false);
  }

  _setData(result, slot) {
    // Compute stats for both A and B slots
    this._computeStatsFor(result);
    if (slot === 'A') {
      this.currentData = result;
      this._render3D();
      this._updateInfoPanel();
      this._updateKPIs();
      this._updateFilterOptions();
    } else {
      this.comparisonData = result;
      this._updateComparison();
    }
    this._showToast(`✅ ${result.data.name || result.data.nom || 'Dades'} carregat correctament`);
  }

  _computeStats() {
    if (!this.currentData) return;
    this._computeStatsFor(this.currentData);
  }

  _computeStatsFor(result) {
    const { type, data } = result;
    if (type === 'city') result.stats = Calculator.cityStats(data);
    else if (type === 'route') result.stats = Calculator.routeStats(data);
    else if (type === 'infrastructure') result.stats = Calculator.infraStats(data);
  }

  _render3D() {
    if (!this._sceneReady) return;
    const { type, data } = this.currentData;
    if (type === 'city') this.scene.renderCity(data);
    else if (type === 'route') this.scene.renderRoute(data);
    else if (type === 'infrastructure') this.scene.renderInfrastructure(data);
  }

  _updateKPIs() {
    const { type, stats, data } = this.currentData;
    const kpiContainer = document.getElementById('kpi-cards');
    kpiContainer.innerHTML = '';

    let kpis = [];
    if (type === 'city') {
      kpis = [
        { icon: '👥', label: 'Població', value: stats.population.toLocaleString('ca-ES'), unit: 'hab.' },
        { icon: '📐', label: 'Àrea', value: stats.area_km2.toFixed(1), unit: 'km²' },
        { icon: '🏘️', label: 'Densitat', value: stats.density.toLocaleString('ca-ES'), unit: 'hab/km²' },
        { icon: '🗺️', label: 'Districtes', value: stats.districts, unit: '' },
        { icon: '📍', label: 'POIs', value: stats.pois, unit: '' },
        { icon: '⭐', label: 'Turisme', value: stats.tourismScore, unit: '/100' },
        { icon: '👁️', label: 'Visitants', value: (stats.totalVisitors / 1e6).toFixed(1), unit: 'M/any' },
      ];
    } else if (type === 'route') {
      kpis = [
        { icon: '📏', label: 'Distància', value: stats.distance_km.toFixed(1), unit: 'km' },
        { icon: '⏱️', label: 'Durada', value: stats.duration_min, unit: 'min' },
        { icon: '⚡', label: 'Velocitat', value: stats.avg_speed, unit: 'km/h' },
        { icon: '💰', label: 'Cost', value: stats.cost_eur.toFixed(2), unit: '€' },
        { icon: '🔥', label: 'Calories', value: stats.calories, unit: 'kcal' },
        { icon: '⛰️', label: 'Desnivell+', value: stats.ascent_m, unit: 'm' },
        { icon: '⚠️', label: 'Alertes', value: stats.alerts, unit: '' },
      ];
    } else if (type === 'infrastructure') {
      kpis = [
        { icon: '🚉', label: 'Línies', value: stats.total_lines, unit: '' },
        { icon: '📍', label: 'Estacions', value: stats.total_stations, unit: '' },
        { icon: '📏', label: 'Km via', value: stats.km_via.toFixed(1), unit: 'km' },
        { icon: '🧍', label: 'Passatgers/dia', value: (stats.passengers_day / 1e6).toFixed(2), unit: 'M' },
        { icon: '🎫', label: 'Bitllet', value: stats.ticket_price.toFixed(2), unit: '€' },
        { icon: '🌿', label: 'CO₂ estalviat', value: (stats.co2_saved_t / 1000).toFixed(0), unit: 'kt/any' },
        { icon: '🏥', label: 'Elements', value: stats.elements, unit: '' },
      ];
    }

    kpis.forEach(k => {
      const card = document.createElement('div');
      card.className = 'kpi-card';
      card.innerHTML = `
        <div class="kpi-icon">${k.icon}</div>
        <div class="kpi-value">${k.value}<span class="kpi-unit">${k.unit}</span></div>
        <div class="kpi-label">${k.label}</div>
      `;
      kpiContainer.appendChild(card);
    });
  }

  _updateInfoPanel() {
    const { type, data } = this.currentData;
    const panel = document.getElementById('info-content');
    let html = '';

    if (type === 'city') {
      html = `<h3 class="info-title">🏙️ ${data.name}</h3>
        <p class="info-sub">${data.country} · ${data.year}</p>
        <div class="info-tags"><span class="tag">${data.language}</span></div>
        <div class="district-list">
          ${data.districts.map(d => `
            <div class="district-item" data-name="${d.name}" style="--dc:${d.color}">
              <div class="district-dot" style="background:${d.color}"></div>
              <div class="district-info">
                <strong>${d.name}</strong>
                <span>${d.population.toLocaleString('ca-ES')} hab · ${d.area_km2} km²</span>
              </div>
              <div class="district-density">${Calculator.density(d.population, d.area_km2).toLocaleString('ca-ES')} h/km²</div>
            </div>
          `).join('')}
        </div>
        <h4 class="info-subtitle">📍 Punts d'Interès</h4>
        <div class="poi-list">
          ${data.pois.map(p => `
            <div class="poi-item">
              <span class="poi-type ${p.type}">${this._poiIcon(p.type)}</span>
              <span class="poi-name">${p.name}</span>
              <span class="poi-visitors">${(p.visitors / 1e6).toFixed(1)}M vis/any</span>
              ${p.price_eur > 0 ? `<span class="poi-price">${p.price_eur}€</span>` : '<span class="poi-free">GRATIS</span>'}
            </div>
          `).join('')}
        </div>`;
    } else if (type === 'route') {
      html = `<h3 class="info-title">🗺️ ${data.name}</h3>
        <p class="info-sub">${data.type} · ${data.difficulty}</p>
        <div class="info-tags">
          <span class="tag">${data.vehicle || data.surface || 'Ruta'}</span>
          <span class="tag priority-${data.priority}">${data.priority}</span>
        </div>
        <h4 class="info-subtitle">📍 Waypoints</h4>
        <div class="waypoint-list">
          ${data.waypoints.map(w => {
            const alert = data.alerts.find(a => a.wp_ref === w.id);
            return `<div class="waypoint-item wp-${w.type}">
              <span class="wp-marker">${this._wpIcon(w.type)}</span>
              <span class="wp-name">${w.name}</span>
              <span class="wp-alt">${w.alt}m</span>
              ${alert ? `<span class="alert-badge severity-${alert.severity}" title="${alert.description}">⚠️</span>` : ''}
            </div>`;
          }).join('')}
        </div>
        ${data.segments.length ? `<h4 class="info-subtitle">🛣️ Segments</h4>
        <div class="segment-list">
          ${data.segments.map(s => `
            <div class="segment-item">
              <span class="seg-from">${s.from}→${s.to}</span>
              <span class="seg-dist">${s.distance_km} km</span>
              <span class="seg-surface">${s.surface}</span>
              <span class="seg-slope ${s.slope_pct > 0 ? 'up' : s.slope_pct < 0 ? 'down' : ''}">${s.slope_pct > 0 ? '↑' : s.slope_pct < 0 ? '↓' : '→'}${Math.abs(s.slope_pct)}%</span>
            </div>
          `).join('')}
        </div>` : ''}`;
    } else if (type === 'infrastructure') {
      html = `<h3 class="info-title">🚇 ${data.name}</h3>
        <p class="info-sub">${data.type} · ${data.year}</p>
        <h4 class="info-subtitle">🚉 Línies de Metro</h4>
        <div class="line-list">
          ${data.lines.map(l => `
            <div class="line-item" style="border-left: 4px solid ${l.color}">
              <div class="line-badge" style="background:${l.color}">${l.id}</div>
              <div class="line-info">
                <strong>${l.name}</strong>
                <span>${l.stations} estacions · ${l.length_km} km · cada ${l.interval_min} min</span>
              </div>
              <div class="line-access ${l.accessibility}">${l.accessibility}</div>
            </div>
          `).join('')}
        </div>
        <h4 class="info-subtitle">🏥 Elements Urbans</h4>
        <div class="elem-list">
          ${data.elements.map(el => `
            <div class="elem-item">
              <span class="elem-icon">${this._elemIcon(el.type)}</span>
              <span class="elem-name">${el.name}</span>
              <span class="elem-type tag">${el.type}</span>
            </div>
          `).join('')}
        </div>`;
    }

    panel.innerHTML = html;

    // District click → highlight
    panel.querySelectorAll('.district-item').forEach(item => {
      item.addEventListener('click', () => {
        panel.querySelectorAll('.district-item').forEach(d => d.classList.remove('selected'));
        item.classList.add('selected');
        if (this._sceneReady) this.scene.highlight('district', { name: item.dataset.name });
      });
    });
  }

  _applyFilter(query) {
    const q = query.toLowerCase().trim();
    document.querySelectorAll('.district-item, .poi-item, .waypoint-item, .line-item, .elem-item').forEach(item => {
      const text = item.textContent.toLowerCase();
      item.style.display = !q || text.includes(q) ? '' : 'none';
    });
  }

  _applyTypeFilter(type) {
    if (!type) { this._applyFilter(document.getElementById('filter-input').value); return; }
    document.querySelectorAll('.poi-item').forEach(item => {
      const cls = Array.from(item.querySelector('.poi-type')?.classList || []).find(c => c !== 'poi-type');
      item.style.display = !type || cls === type ? '' : 'none';
    });
  }

  _updateFilterOptions() {
    const sel = document.getElementById('type-filter');
    sel.innerHTML = '<option value="">Tots els tipus</option>';
    if (this.currentData?.type === 'city') {
      const types = [...new Set(this.currentData.data.pois.map(p => p.type))];
      types.forEach(t => {
        const opt = document.createElement('option');
        opt.value = t; opt.textContent = t;
        sel.appendChild(opt);
      });
    }
  }

  _showComparison() {
    if (!this.currentData || !this.comparisonData) {
      this._showToast('⚠️ Selecciona dues mostres per comparar', 'warn');
      return;
    }
    const panel = document.getElementById('panel-compare');
    const a = this.currentData;
    const b = this.comparisonData;

    const renderCard = (d) => {
      const s = d.stats;
      let rows = '';
      if (d.type === 'city') {
        rows = [
          ['Població', s.population?.toLocaleString('ca-ES'), 'hab.'],
          ['Àrea', s.area_km2?.toFixed(1), 'km²'],
          ['Densitat', s.density?.toLocaleString('ca-ES'), 'h/km²'],
          ['Districtes', s.districts, ''],
          ['POIs', s.pois, ''],
          ['Turisme', s.tourismScore, '/100'],
          ['Visitants', (s.totalVisitors / 1e6)?.toFixed(1), 'M/any'],
        ].map(([l, v, u]) => `<div class="comp-row"><span>${l}</span><strong>${v}<small>${u}</small></strong></div>`).join('');
      } else if (d.type === 'route') {
        rows = [
          ['Distància', s.distance_km?.toFixed(1), 'km'],
          ['Durada', s.duration_min, 'min'],
          ['Velocitat', s.avg_speed, 'km/h'],
          ['Cost', s.cost_eur?.toFixed(2), '€'],
          ['Calories', s.calories, 'kcal'],
          ['Desnivell+', s.ascent_m, 'm'],
        ].map(([l, v, u]) => `<div class="comp-row"><span>${l}</span><strong>${v}<small>${u}</small></strong></div>`).join('');
      } else {
        rows = [
          ['Línies', s.total_lines, ''],
          ['Estacions', s.total_stations, ''],
          ['Km via', s.km_via?.toFixed(1), 'km'],
          ['Pass./dia', (s.passengers_day / 1e6)?.toFixed(2), 'M'],
          ['Bitllet', s.ticket_price?.toFixed(2), '€'],
          ['CO₂ estalviat', (s.co2_saved_t / 1000)?.toFixed(0), 'kt'],
        ].map(([l, v, u]) => `<div class="comp-row"><span>${l}</span><strong>${v}<small>${u}</small></strong></div>`).join('');
      }
      return `<div class="comp-card">
        <h4>${d.data.name || d.data.nom}</h4>
        <div class="comp-type-badge ${d.type}">${d.type}</div>
        ${rows}
      </div>`;
    };

    panel.innerHTML = `
      <div class="comp-header">
        <h3>⚖️ Comparativa</h3>
      </div>
      <div class="comp-grid">
        ${renderCard(a)}
        <div class="comp-vs">VS</div>
        ${renderCard(b)}
      </div>`;

    // Switch to compare tab
    document.querySelector('[data-panel="compare"]')?.click();
  }

  _updateComparison() {
    if (this.currentData) this._showComparison();
  }

  _toggleSim() {
    if (!this.currentData || this.currentData.type !== 'route') {
      this._showToast('⚠️ Carrega una ruta per simular', 'warn');
      return;
    }
    if (!this._sceneReady) {
      this._showToast('⚠️ El visor 3D no ha carregat. Actualitza la pàgina.', 'warn');
      return;
    }
    const btn = document.getElementById('sim-btn');
    if (!this.simRunning) {
      this.scene.startSimulation(parseFloat(document.getElementById('sim-speed').value));
      this.simRunning = true;
      btn.textContent = '⏸ Pausa';
      btn.classList.add('active');
    } else {
      if (this.scene.animating) {
        this.scene.pauseSimulation();
        btn.textContent = '▶ Reprèn';
      } else {
        this.scene.resumeSimulation();
        btn.textContent = '⏸ Pausa';
      }
    }
  }

  _setMode(mode) {
    this.currentMode = mode;
    const m = MODES[mode];
    document.documentElement.style.setProperty('--accent', m.accent);
    document.querySelectorAll('.mode-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.mode === mode);
    });
    document.getElementById('mode-label').textContent = `${m.icon} ${m.label}`;

    // Show/hide contextual panels
    document.getElementById('sim-panel').style.display =
      (mode === 'mobility' || mode === 'emergencies') ? '' : 'none';
  }

  _setLoading(on) {
    document.getElementById('loading-overlay').classList.toggle('visible', on);
  }

  _showToast(msg, type = 'success') {
    const t = document.createElement('div');
    t.className = `toast toast-${type}`;
    t.textContent = msg;
    document.getElementById('toast-container').appendChild(t);
    setTimeout(() => t.classList.add('show'), 10);
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 400); }, 3000);
  }

  _showError(msg) { this._showToast('❌ ' + msg, 'error'); }

  _poiIcon(type) {
    return { monument: '🏛️', museu: '🖼️', parc: '🌳', platja: '🏖️' }[type] || '📍';
  }
  _wpIcon(type) {
    return { inici: '🟢', fi: '🔴', parada: '🟡', incident: '🔴', interseccio: '🟠', fita: '⚪' }[type] || '⚪';
  }
  _elemIcon(type) {
    return { hospital: '🏥', escola: '🎓', parc: '🌳' }[type] || '📍';
  }
}

// Boot
window.addEventListener('DOMContentLoaded', () => {
  window._app = new SmartCityApp();
});
