// 안심 경로 상세의 "지나가는 구간": 경로를 순서대로 따라가며 같은 길 이름끼리 이어진 구간을 한 줄로 묶음
// 이름 없는 길은 도로 종류로 묶고, 공공데이터 미포함 구간은 따로 끊음 (점수 없이 회색)
import { isNoDataArea } from './areas.js'
import { roadLabel } from './roads.js'

export function routeSections(path) {
  const out = []
  for (const f of path) {
    const p = f.properties
    const noData = isNoDataArea(p)
    const label = p.name ?? roadLabel(p)
    const key = `${label}|${noData}`
    const last = out.at(-1)
    if (last && last.key === key) last.features.push(f)
    else out.push({ key, label, named: Boolean(p.name), noData, features: [f] })
  }
  return out.map((s) => {
    const length = s.features.reduce((a, f) => a + f.properties.length, 0)
    const score = s.noData || !length
      ? null
      : (s.features.reduce((a, f) => a + f.properties.safety * f.properties.length, 0) / length) * 100
    return { ...s, length, score }
  })
}
