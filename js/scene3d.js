/**
 * Scene3D — Three.js 3D scene manager for Smart City Viewer
 * Requires Three.js r160+ loaded globally via CDN
 */
export class Scene3D {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    this.objects = [];
    this.animating = false;
    this.routeProgress = 0;
    this.routePoints = [];
    this.traveller = null;
    this.trailLine = null;
    this.nightMode = false;
    this._init();
  }

  _init() {
    const THREE = window.THREE;

    // Renderer
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(window.devicePixelRatio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this._resize();

    // Scene
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x0a0a1a, 0.018);

    // Camera
    this.camera = new THREE.PerspectiveCamera(55, this.canvas.clientWidth / this.canvas.clientHeight, 0.1, 1000);
    this.camera.position.set(0, 28, 45);
    this.camera.lookAt(0, 0, 0);

    // Controls (OrbitControls loaded globally)
    this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 120;
    this.controls.maxPolarAngle = Math.PI / 2.1;

    // Lights
    this._setupLights();

    // Ground
    this._buildGround();

    // Stars
    this._buildStars();

    // Resize observer
    new ResizeObserver(() => this._resize()).observe(this.canvas.parentElement);

    // Animate loop
    this._loop();
  }

  _setupLights() {
    const THREE = window.THREE;
    this.ambientLight = new THREE.AmbientLight(0x8888cc, this.nightMode ? 0.3 : 0.7);
    this.scene.add(this.ambientLight);

    this.sunLight = new THREE.DirectionalLight(0xffffff, this.nightMode ? 0.2 : 1.2);
    this.sunLight.position.set(30, 60, 30);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.far = 200;
    this.sunLight.shadow.camera.left = -60;
    this.sunLight.shadow.camera.right = 60;
    this.sunLight.shadow.camera.top = 60;
    this.sunLight.shadow.camera.bottom = -60;
    this.scene.add(this.sunLight);

    this.fillLight = new THREE.HemisphereLight(0x4466ff, 0x221122, 0.5);
    this.scene.add(this.fillLight);
  }

  _buildGround() {
    const THREE = window.THREE;
    const geo = new THREE.PlaneGeometry(200, 200, 40, 40);
    const mat = new THREE.MeshLambertMaterial({ color: 0x111122, wireframe: false });
    const ground = new THREE.Mesh(geo, mat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Grid
    const grid = new THREE.GridHelper(200, 40, 0x223366, 0x112244);
    grid.position.y = 0.05;
    this.scene.add(grid);
  }

  _buildStars() {
    const THREE = window.THREE;
    const geo = new THREE.BufferGeometry();
    const verts = [];
    for (let i = 0; i < 2000; i++) {
      verts.push((Math.random() - 0.5) * 400, Math.random() * 200 + 20, (Math.random() - 0.5) * 400);
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    const mat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.25, transparent: true, opacity: 0.6 });
    this.stars = new THREE.Points(geo, mat);
    this.scene.add(this.stars);
  }

  _resize() {
    const w = this.canvas.parentElement.clientWidth;
    const h = this.canvas.parentElement.clientHeight;
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.renderer.setSize(w, h, false);
    if (this.camera) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
  }

  _loop() {
    requestAnimationFrame(() => this._loop());
    this.controls.update();

    // Animate stars slowly
    if (this.stars) this.stars.rotation.y += 0.0001;

    // Animate traveller along route
    if (this.animating && this.routePoints.length > 1 && this.traveller) {
      this.routeProgress += 0.002 * this.simSpeed;
      if (this.routeProgress >= 1) this.routeProgress = 0;
      const pos = this._pointAlongPath(this.routePoints, this.routeProgress);
      this.traveller.position.copy(pos);
      this.traveller.position.y += 0.8;

      // Pulse glow
      const s = 1 + 0.3 * Math.sin(Date.now() * 0.006);
      this.traveller.scale.set(s, s, s);

      // Update distance display
      if (this._onProgressUpdate) {
        this._onProgressUpdate(this.routeProgress);
      }
    }

    this.renderer.render(this.scene, this.camera);
  }

  _pointAlongPath(points, t) {
    const THREE = window.THREE;
    const total = points.length - 1;
    const raw = t * total;
    const idx = Math.floor(raw);
    const frac = raw - idx;
    const a = points[Math.min(idx, total)];
    const b = points[Math.min(idx + 1, total)];
    return new THREE.Vector3().lerpVectors(a, b, frac);
  }

  clearScene() {
    this.objects.forEach(o => this.scene.remove(o));
    this.objects = [];
    this.traveller = null;
    this.routePoints = [];
    this.animating = false;
    this.routeProgress = 0;
  }

  renderCity(city) {
    const THREE = window.THREE;
    this.clearScene();
    this.camera.position.set(0, 40, 60);
    this.controls.target.set(0, 0, 0);

    const count = city.districts.length;
    const cols = Math.ceil(Math.sqrt(count));
    const spacing = 9;

    city.districts.forEach((d, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = (col - cols / 2) * spacing;
      const z = (row - cols / 2) * spacing;

      // Building cluster: 3 buildings per district
      const heights = [
        Math.max(1.5, (d.population / 30000) * 1.6),
        Math.max(1, (d.population / 40000) * 1.2),
        Math.max(1, (d.population / 50000)),
      ];
      const offsets = [[-1.5, -1], [0, 1], [1.8, -0.5]];

      heights.forEach((h, bi) => {
        const geo = new THREE.BoxGeometry(2.2, h, 2.2);
        const color = new THREE.Color(d.color || '#4ECDC4');
        const mat = new THREE.MeshLambertMaterial({
          color,
          emissive: color.clone().multiplyScalar(0.15),
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(x + offsets[bi][0], h / 2, z + offsets[bi][1]);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData = { district: d, type: 'district' };
        this.scene.add(mesh);
        this.objects.push(mesh);
      });

      // Window lights
      const windowGeo = new THREE.BoxGeometry(2.25, heights[0], 2.25);
      const windowMat = new THREE.MeshLambertMaterial({
        color: 0xffdd88,
        emissive: 0xffdd88,
        emissiveIntensity: this.nightMode ? 0.05 : 0,
        transparent: true,
        opacity: 0.05,
      });
      const windows = new THREE.Mesh(windowGeo, windowMat);
      windows.position.set(x - 1.5, heights[0] / 2, z - 1);
      this.objects.push(windows);
      this.scene.add(windows);

      // Label plane (floating text simulation with small sphere)
      const labelGeo = new THREE.SphereGeometry(0.3, 8, 8);
      const labelMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.5 });
      const label = new THREE.Mesh(labelGeo, labelMat);
      label.position.set(x, heights[0] + 1.5, z);
      label.userData = { district: d, type: 'label' };
      this.scene.add(label);
      this.objects.push(label);
    });

    // POI markers
    if (city.pois) {
      city.pois.forEach((p, i) => {
        const angle = (i / city.pois.length) * Math.PI * 2;
        const r = 18;
        const geo = new THREE.ConeGeometry(0.6, 2, 6);
        const colors = { monument: 0xffaa00, museu: 0x00ffcc, parc: 0x44ff44, platja: 0x0088ff };
        const col = colors[p.type] || 0xff88ff;
        const mat = new THREE.MeshLambertMaterial({ color: col, emissive: col, emissiveIntensity: 0.3 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(Math.cos(angle) * r, 1, Math.sin(angle) * r);
        mesh.userData = { poi: p, type: 'poi' };
        this.scene.add(mesh);
        this.objects.push(mesh);
      });
    }
  }

  renderRoute(route) {
    const THREE = window.THREE;
    this.clearScene();
    this.camera.position.set(0, 30, 50);
    this.controls.target.set(0, 0, 0);

    if (!route.waypoints.length) return;

    // Normalise waypoints to scene coordinates
    const lats = route.waypoints.map(w => w.lat);
    const lngs = route.waypoints.map(w => w.lng);
    const alts = route.waypoints.map(w => w.alt);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
    const minAlt = Math.min(...alts), maxAlt = Math.max(...alts);
    const scale = 60;

    const toScene = (wp) => {
      const x = maxLat === minLat ? 0 : ((wp.lat - minLat) / (maxLat - minLat) - 0.5) * scale;
      const z = maxLng === minLng ? 0 : ((wp.lng - minLng) / (maxLng - minLng) - 0.5) * scale;
      const y = maxAlt === minAlt ? 0 : ((wp.alt - minAlt) / (maxAlt - minAlt)) * 8;
      return new THREE.Vector3(x, y, z);
    };

    this.routePoints = route.waypoints.map(toScene);

    // Route tube
    const curve = new THREE.CatmullRomCurve3(this.routePoints);
    const tubeGeo = new THREE.TubeGeometry(curve, 200, 0.25, 8, false);
    const isEmergency = route.type === 'emergencia';
    const tubeColor = isEmergency ? 0xff3333 : 0x00ffaa;
    const tubeMat = new THREE.MeshLambertMaterial({
      color: tubeColor,
      emissive: tubeColor,
      emissiveIntensity: 0.4,
    });
    const tube = new THREE.Mesh(tubeGeo, tubeMat);
    this.scene.add(tube);
    this.objects.push(tube);

    // Waypoint spheres
    route.waypoints.forEach((wp, i) => {
      const typeColors = { inici: 0x00ff88, fi: 0xff4444, parada: 0xffaa00, incident: 0xff0000, interseccio: 0xff8800 };
      const col = typeColors[wp.type] || 0x4488ff;
      const geo = new THREE.SphereGeometry(wp.type === 'inici' || wp.type === 'fi' ? 1.0 : 0.55, 12, 12);
      const mat = new THREE.MeshLambertMaterial({ color: col, emissive: col, emissiveIntensity: 0.5 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(this.routePoints[i]);
      mesh.userData = { waypoint: wp, type: 'waypoint' };
      this.scene.add(mesh);
      this.objects.push(mesh);

      // Alert marker
      const alert = route.alerts.find(a => a.wp_ref === wp.id);
      if (alert) {
        const alertGeo = new THREE.OctahedronGeometry(0.8);
        const alertMat = new THREE.MeshLambertMaterial({ color: 0xffff00, emissive: 0xffff00, emissiveIntensity: 0.6 });
        const alertMesh = new THREE.Mesh(alertGeo, alertMat);
        alertMesh.position.copy(this.routePoints[i]);
        alertMesh.position.y += 2;
        alertMesh.userData = { alert, type: 'alert' };
        this.scene.add(alertMesh);
        this.objects.push(alertMesh);
      }
    });

    // Traveller sphere
    const tGeo = new THREE.SphereGeometry(0.9, 16, 16);
    const tColor = isEmergency ? 0xff0000 : 0xffffff;
    const tMat = new THREE.MeshLambertMaterial({ color: tColor, emissive: tColor, emissiveIntensity: 0.8 });
    this.traveller = new THREE.Mesh(tGeo, tMat);
    this.traveller.position.copy(this.routePoints[0]);
    this.scene.add(this.traveller);
    this.objects.push(this.traveller);

    // Point light on traveller
    this.travellerLight = new THREE.PointLight(tColor, 1.5, 10);
    this.traveller.add(this.travellerLight);

    this.simSpeed = 1;
  }

  renderInfrastructure(infra) {
    const THREE = window.THREE;
    this.clearScene();
    this.camera.position.set(0, 45, 65);
    this.controls.target.set(0, 0, 0);

    // Base platform
    const platGeo = new THREE.CylinderGeometry(30, 30, 0.5, 64);
    const platMat = new THREE.MeshLambertMaterial({ color: 0x112233 });
    const plat = new THREE.Mesh(platGeo, platMat);
    plat.position.y = -0.25;
    this.scene.add(plat);
    this.objects.push(plat);

    // Metro lines — concentric rings
    infra.lines.forEach((line, li) => {
      const r = 10 + li * 8;
      const curve = new THREE.EllipseCurve(0, 0, r, r * 0.65, 0, Math.PI * 2, false, 0);
      const pts2d = curve.getPoints(80);
      const pts3d = pts2d.map(p => new THREE.Vector3(p.x, 0.5, p.y));
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts3d);
      const lineMat = new THREE.LineBasicMaterial({ color: line.color, linewidth: 2 });
      const lineObj = new THREE.Line(lineGeo, lineMat);
      this.scene.add(lineObj);
      this.objects.push(lineObj);

      // Station dots along ring
      line.stations_list.forEach((st, si) => {
        const angle = (si / Math.max(line.stations_list.length, 1)) * Math.PI * 2;
        const geo = new THREE.SphereGeometry(st.interchange ? 0.8 : 0.45, 8, 8);
        const col = new THREE.Color(line.color);
        const mat = new THREE.MeshLambertMaterial({ color: col, emissive: col, emissiveIntensity: 0.4 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(Math.cos(angle) * r, 0.5, Math.sin(angle) * r * 0.65);
        mesh.userData = { station: st, line, type: 'station' };
        this.scene.add(mesh);
        this.objects.push(mesh);
      });
    });

    // Infrastructure elements
    const elemColors = { hospital: 0xff4444, escola: 0x4488ff, parc: 0x44dd44 };
    infra.elements.forEach((el, i) => {
      const angle = (i / Math.max(infra.elements.length, 1)) * Math.PI * 2;
      const geo = new THREE.ConeGeometry(1, 3, 5);
      const col = elemColors[el.type] || 0xffffff;
      const mat = new THREE.MeshLambertMaterial({ color: col, emissive: col, emissiveIntensity: 0.3 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(Math.cos(angle) * 26, 1.5, Math.sin(angle) * 26);
      mesh.userData = { element: el, type: 'element' };
      this.scene.add(mesh);
      this.objects.push(mesh);
    });
  }

  startSimulation(speed = 1) {
    this.simSpeed = speed;
    this.animating = true;
    this.routeProgress = 0;
  }

  pauseSimulation() { this.animating = false; }
  resumeSimulation() { this.animating = true; }

  setSpeed(s) { this.simSpeed = s; }

  toggleNight() {
    this.nightMode = !this.nightMode;
    const THREE = window.THREE;
    this.scene.background = this.nightMode ? new THREE.Color(0x010310) : null;
    this.scene.fog.color.set(this.nightMode ? 0x010310 : 0x0a0a1a);
    this.ambientLight.intensity = this.nightMode ? 0.2 : 0.7;
    this.sunLight.intensity = this.nightMode ? 0.1 : 1.2;
  }

  onProgressUpdate(cb) { this._onProgressUpdate = cb; }

  /**
   * Highlight an object by userData key/value
   */
  highlight(key, value) {
    const THREE = window.THREE;
    this.objects.forEach(o => {
      if (o.material) {
        const match = o.userData[key] && (
          (typeof o.userData[key] === 'object' && o.userData[key].name === value) ||
          o.userData[key] === value
        );
        o.material.emissiveIntensity = match ? 0.9 : (o.material._baseEmissive ?? 0.15);
      }
    });
  }
}
