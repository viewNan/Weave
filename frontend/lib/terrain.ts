import * as THREE from 'three';
import { outlines, surfacePoint, type Landmass, type Point } from './world.ts';

function unitPoint([x, y]: Point, scale: number) { return new THREE.Vector3(x * scale, y * scale, 1).normalize(); }

// Solid angles measure actual spherical area, rather than flat map area.
export function sphericalArea(outline: Point[], scale: number) {
  const vertices = outline.map(p => unitPoint(p, scale));
  const triangles = THREE.ShapeUtils.triangulateShape(outline.map(p => new THREE.Vector2(...p)), []);
  return triangles.reduce((area, [i, j, k]) => {
    const a = vertices[i], b = vertices[j], c = vertices[k];
    return area + 2 * Math.atan2(Math.abs(a.dot(new THREE.Vector3().crossVectors(b, c))), 1 + a.dot(b) + b.dot(c) + c.dot(a));
  }, 0);
}

export function landScale(piece: Landmass) {
  let low = 0, high = 4;
  for (let i = 0; i < 30; i++) {
    const mid = (low + high) / 2;
    if (sphericalArea(outlines[piece.shapeType], mid) < piece.surfaceShare * 4 * Math.PI) low = mid; else high = mid;
  }
  return (low + high) / 2;
}

export function orientation(piece: Landmass) {
  return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...surfacePoint(piece.latitude, piece.longitude)).normalize())
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), piece.rotation));
}

export function coastDistance(point: Point, shape: Point[]) {
  const p = new THREE.Vector2(...point);
  return Math.min(...shape.map((a, i) => {
    const start = new THREE.Vector2(...a), edge = new THREE.Vector2(...shape[(i + 1) % shape.length]).sub(start);
    const t = THREE.MathUtils.clamp(p.clone().sub(start).dot(edge) / edge.lengthSq(), 0, 1);
    return p.distanceTo(start.addScaledVector(edge, t));
  }));
}

export function isInOutline([x, y]: Point, shape: Point[]) {
  let inside = false;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    if ((shape[i][1] > y) !== (shape[j][1] > y) && x < (shape[j][0] - shape[i][0]) * (y - shape[i][1]) / (shape[j][1] - shape[i][1]) + shape[i][0]) inside = !inside;
  }
  return inside;
}
