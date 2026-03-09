/**
 * Calculator — pure calculation functions for smart-city metrics
 */
export const Calculator = {

  /**
   * Haversine distance between two lat/lng points (returns km)
   */
  haversine(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const dLat = this._rad(lat2 - lat1);
    const dLng = this._rad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(this._rad(lat1)) * Math.cos(this._rad(lat2)) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  },

  _rad(deg) { return deg * (Math.PI / 180); },

  /**
   * Compute total route distance from waypoints array
   */
  routeDistance(waypoints) {
    let total = 0;
    for (let i = 1; i < waypoints.length; i++) {
      const a = waypoints[i - 1];
      const b = waypoints[i];
      total += this.haversine(a.lat, a.lng, b.lat, b.lng);
    }
    return Math.round(total * 100) / 100;
  },

  /**
   * Estimated travel time in minutes given distance (km) and speed (km/h)
   */
  travelTime(distance_km, speed_kmh) {
    return Math.round((distance_km / speed_kmh) * 60);
  },

  /**
   * Estimated travel cost in EUR — cost_per_km can be configured by mode
   */
  travelCost(distance_km, mode = 'car') {
    const rates = { car: 0.18, taxi: 1.2, bus: 0.07, bike: 0, walking: 0, ambulancia: 6.5 };
    const rate = rates[mode] ?? 0.18;
    return Math.round(distance_km * rate * 100) / 100;
  },

  /**
   * Population density  (inhabitants / km²)
   */
  density(population, area_km2) {
    if (!area_km2) return 0;
    return Math.round(population / area_km2);
  },

  /**
   * Infrastructure coverage index (0–100) — elements per 10 km²
   */
  coverageIndex(elementCount, area_km2) {
    if (!area_km2) return 0;
    const score = (elementCount / area_km2) * 10;
    return Math.min(100, Math.round(score * 10) / 10);
  },

  /**
   * Tourism potential score: weighted visitors + poi diversity
   */
  tourismScore(pois) {
    if (!pois.length) return 0;
    const totalVisitors = pois.reduce((s, p) => s + p.visitors, 0);
    const typeSet = new Set(pois.map(p => p.type)).size;
    const avgVisitors = totalVisitors / pois.length;
    const diversity = typeSet / 5; // max 5 types
    return Math.min(100, Math.round((avgVisitors / 1000000) * 60 + diversity * 40));
  },

  /**
   * CO2 savings vs car: tonnes/year for a public-transport network
   */
  co2Savings(passengers_year, avg_trip_km = 8, car_co2_kg_km = 0.12, pt_co2_kg_km = 0.04) {
    const saved_kg = passengers_year * avg_trip_km * (car_co2_kg_km - pt_co2_kg_km);
    return Math.round(saved_kg / 1000); // tonnes
  },

  /**
   * Full stats object for a city
   */
  cityStats(city) {
    const totalPop = city.districts.reduce((s, d) => s + d.population, 0);
    const totalArea = city.districts.reduce((s, d) => s + d.area_km2, 0);
    return {
      population: totalPop || city.population,
      area_km2: totalArea || city.area_km2,
      density: this.density(totalPop || city.population, totalArea || city.area_km2),
      districts: city.districts.length,
      pois: city.pois.length,
      tourismScore: this.tourismScore(city.pois),
      totalVisitors: city.pois.reduce((s, p) => s + p.visitors, 0),
    };
  },

  /**
   * Full stats object for a route
   */
  routeStats(route) {
    const calculatedKm = this.routeDistance(route.waypoints);
    const dist = route.distance_km || calculatedKm;
    const speed = route.avg_speed_kmh || 15;
    return {
      distance_km: dist,
      calculated_km: calculatedKm,
      duration_min: route.duration_min || this.travelTime(dist, speed),
      avg_speed: speed,
      cost_eur: route.cost_eur || this.travelCost(dist, route.vehicle),
      calories: route.calories || Math.round(dist * 35),
      ascent_m: route.ascent_m,
      descent_m: route.descent_m,
      waypoints: route.waypoints.length,
      alerts: route.alerts.length,
    };
  },

  /**
   * Full stats for infrastructure
   */
  infraStats(infra) {
    return {
      total_lines: infra.total_lines || infra.lines.length,
      total_stations: infra.total_stations,
      km_via: infra.km_via,
      passengers_day: infra.passengers_day,
      passengers_year: infra.passengers_year,
      ticket_price: infra.ticket_price,
      co2_saved_t: infra.co2_reduction_t || this.co2Savings(infra.passengers_year),
      elements: infra.elements.length,
    };
  },
};
