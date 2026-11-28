// 도로 종류(OSM highway) 한글 이름 — 길 이름(name)이 없을 때 대신 보여 줌
const LABELS = {
  trunk: '간선도로', trunk_link: '간선도로',
  primary: '큰길', primary_link: '큰길', secondary: '큰길', secondary_link: '큰길',
  tertiary: '도로', tertiary_link: '도로',
  residential: '골목', living_street: '생활도로', unclassified: '이면도로', service: '건물·주차장 진입로',
  footway: '보도', pedestrian: '보행자 거리', path: '산책로', steps: '계단', track: '산길', cycleway: '자전거길', corridor: '통로',
}

// 큰길 옆에 짝지어진 보도(paired_highway)는 "인도"
export function roadLabel(p) {
  if (p.highway === 'footway' && p.paired_highway) return '인도'
  return LABELS[p.highway] ?? '길'
}
