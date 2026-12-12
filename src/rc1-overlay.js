import { segmentarCorredor, puntoGeodesico } from './rc1-geometry.js';

function rings(geometry) {
  if (!geometry) return [];
  if (geometry.type === 'GeometryCollection') return geometry.geometries.flatMap(rings);
  if (geometry.type === 'Polygon') return [geometry.coordinates];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates;
  return [];
}

function dentroAnillo(point, ring) {
  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    const projection = (x - xi) * (xj - xi) + (y - yi) * (yj - yi);
    const length2 = (xj - xi) ** 2 + (yj - yi) ** 2;
    if (length2 > 0) {
      const t = Math.max(0, Math.min(1, projection / length2));
      const dx = x - (xi + t * (xj - xi));
      const dy = y - (yi + t * (yj - yi));
      // Tolerancia lineal en grados (~0,1 mm), independiente de la longitud
      // de la arista. Una tolerancia de área daba falsos cruces en aristas cortas.
      if (dx * dx + dy * dy <= 1e-18) return true;
    }
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function puntoEnGeometria(point, geometry) {
  return rings(geometry).some(polygon => dentroAnillo(point, polygon[0]) &&
    !polygon.slice(1).some(hole => dentroAnillo(point, hole)));
}

function parametrosCorte(a, b, geometry) {
  const out = [];
  const rx = b[0] - a[0], ry = b[1] - a[1];
  for (const polygon of rings(geometry)) for (const ring of polygon) {
    for (let i = 1; i < ring.length; i++) {
      const c = ring[i - 1], d = ring[i];
      const sx = d[0] - c[0], sy = d[1] - c[1];
      const denominator = rx * sy - ry * sx;
      const qx = c[0] - a[0], qy = c[1] - a[1];
      if (Math.abs(denominator) < 1e-15) continue;
      const t = (qx * sy - qy * sx) / denominator;
      const u = (qx * ry - qy * rx) / denominator;
      if (t > 0 && t < 1 && u >= 0 && u <= 1) out.push(t);
    }
  }
  return out;
}

export function unidadesCorredor(inicio, fin, sigpacFeatures, mfeFeatures, maxM = 30) {
  const preliminary = segmentarCorredor(inicio, fin, [], maxM);
  // Densificar la geodésica para intersección estable con geometrías WGS84.
  const points = preliminary.segments.map(s => s.start_lonlat).concat([fin]);
  const chainages = preliminary.segments.map(s => s.chainage_start_m).concat([preliminary.distance_m]);
  const features = [...sigpacFeatures, ...mfeFeatures];
  const bounds = new Map(features.map(feature => {
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const polygon of rings(feature.geometry)) for (const ring of polygon) {
      for (const [lon, lat] of ring) {
        box[0] = Math.min(box[0], lon); box[1] = Math.min(box[1], lat);
        box[2] = Math.max(box[2], lon); box[3] = Math.max(box[3], lat);
      }
    }
    return [feature, box];
  }));
  const intersects = (feature, box) => {
    const b = bounds.get(feature);
    return b[0] <= box[2] + 1e-9 && b[2] >= box[0] - 1e-9 &&
      b[1] <= box[3] + 1e-9 && b[3] >= box[1] - 1e-9;
  };
  const cuts = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = [points[i].lon, points[i].lat], b = [points[i + 1].lon, points[i + 1].lat];
    const box = [Math.min(a[0], b[0]), Math.min(a[1], b[1]),
      Math.max(a[0], b[0]), Math.max(a[1], b[1])];
    for (const feature of features) {
      if (!intersects(feature, box)) continue;
      for (const t of parametrosCorte(a, b, feature.geometry)) {
        cuts.push(chainages[i] + t * (chainages[i + 1] - chainages[i]));
      }
    }
  }
  const corridor = segmentarCorredor(inicio, fin, cuts, maxM);
  const intervals = corridor.cuts_m.slice(0, -1).map((start, i) => {
    const end = corridor.cuts_m[i + 1];
    const mid = puntoGeodesico(inicio, fin, (start + end) / (2 * corridor.distance_m));
    const pt = [mid.lon, mid.lat];
    const covering = list => list.filter(f => intersects(f, [pt[0], pt[1], pt[0], pt[1]]) &&
      puntoEnGeometria(pt, f.geometry))
      .sort((a, b) => String(a.id ?? '').localeCompare(String(b.id ?? '')));
    return { from_m: start, to_m: end, sigpac: covering(sigpacFeatures), mfe: covering(mfeFeatures) };
  });
  return { ...corridor, intervals };
}
