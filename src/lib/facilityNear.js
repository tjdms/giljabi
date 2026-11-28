// 구간(선) 주변 반경 안 시설 세기 (public/data/facilities.geojson 기준, 지어내지 않음)
// 시설 지점이 선까지 radiusM 안이면 셈. 같은 지점은 여러 구간에 걸쳐도 한 번만 셈
// 좌표: GeoJSON [경도, 위도]. 분석 범위가 좁아서(약 3km) 평면 근사로 거리 계산
const K = Math.PI / 180
const R = 6371000
const CELL = 0.001   // 격자 칸 (도). 약 90~110m라 반경 50m면 이웃 칸까지만 보면 됨

export const NEAR_M = 50

export function makeFacilityIndex(facilities, types) {
  const pts = facilities.features
    .filter((f) => types.includes(f.properties.type))
    .map((f) => ({ id: f.properties.id, type: f.properties.type, lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }))
  const lat0 = pts.length ? pts.reduce((a, p) => a + p.lat, 0) / pts.length : 35
  const kx = K * R * Math.cos(lat0 * K)
  const ky = K * R
  const grid = new Map()
  for (const p of pts) {
    p.x = p.lng * kx
    p.y = p.lat * ky
    const k = `${Math.floor(p.lng / CELL)},${Math.floor(p.lat / CELL)}`
    if (!grid.has(k)) grid.set(k, [])
    grid.get(k).push(p)
  }
  return { types, grid, kx, ky }
}

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax
  const dy = by - ay
  const L = dx * dx + dy * dy
  const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

// features: 선 GeoJSON feature 배열 → { 종류: 개수 } (index.types 전부 0부터)
export function countNear(index, features, radiusM = NEAR_M) {
  const hit = new Map()
  const pad = radiusM / (K * R) * 1.5   // 도 단위 여유 (경도 쪽 cos 보정 포함)
  for (const f of features) {
    const c = f.geometry.coordinates
    for (let i = 1; i < c.length; i++) {
      const [ax, ay] = [c[i - 1][0] * index.kx, c[i - 1][1] * index.ky]
      const [bx, by] = [c[i][0] * index.kx, c[i][1] * index.ky]
      const x0 = Math.floor((Math.min(c[i - 1][0], c[i][0]) - pad) / CELL)
      const x1 = Math.floor((Math.max(c[i - 1][0], c[i][0]) + pad) / CELL)
      const y0 = Math.floor((Math.min(c[i - 1][1], c[i][1]) - pad) / CELL)
      const y1 = Math.floor((Math.max(c[i - 1][1], c[i][1]) + pad) / CELL)
      for (let gx = x0; gx <= x1; gx++) for (let gy = y0; gy <= y1; gy++) {
        for (const p of index.grid.get(`${gx},${gy}`) ?? []) {
          if (!hit.has(p.id) && segDist(p.x, p.y, ax, ay, bx, by) <= radiusM) hit.set(p.id, p.type)
        }
      }
    }
  }
  const out = Object.fromEntries(index.types.map((t) => [t, 0]))
  for (const t of hit.values()) out[t]++
  return out
}
