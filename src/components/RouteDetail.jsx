import { useEffect, useMemo, useState } from 'react'
import { loadFacilities } from '../data.js'
import { safetyColor, NO_DATA_COLOR } from '../colors.js'
import { NEAR_M, countNear, makeFacilityIndex } from '../lib/facilityNear.js'
import { routeSections } from '../lib/routeSections.js'

const fmtM = (m) => (m >= 1000 ? `${(m / 1000).toFixed(2)}km` : `${Math.round(m)}m`)
const NEAR_TYPES = [['cctv', 'CCTV'], ['bell', '비상벨'], ['store', '편의점']]

// S6 안심 경로 상세: 요약 + 지나가는 구간 목록 (경로 비교 화면 위에 덮어 띄움)
export default function RouteDetail({ route, onBack, onShowShort, onStart }) {
  const [facilities, setFacilities] = useState(null)
  const [facError, setFacError] = useState(false)

  useEffect(() => {
    loadFacilities().then(setFacilities).catch(() => setFacError(true))
  }, [])

  const index = useMemo(() => (facilities ? makeFacilityIndex(facilities, NEAR_TYPES.map(([t]) => t)) : null), [facilities])
  const sections = useMemo(() => {
    const s = routeSections(route.path)
    return index ? s.map((x) => ({ ...x, near: countNear(index, x.features) })) : s
  }, [route, index])
  // "가장 안전" 배지: 점수가 있는 구간 중 평균 점수가 가장 높은 줄 하나 (같으면 앞쪽)
  const safest = sections.reduce((best, s, i) => (s.score !== null && (best === -1 || s.score > sections[best].score) ? i : best), -1)

  return (
    <div className="detail-screen" role="dialog" aria-modal="true" aria-labelledby="route-detail-title">
      <header className="detail-head">
        <button className="back" onClick={onBack} aria-label="경로 비교로 돌아가기">←</button>
        <p id="route-detail-title" className="dialog-title">안심 경로</p>
      </header>

      <div className="stat-row">
        <div><b>{Math.max(1, Math.round(route.minutes))}분</b><span>도보</span></div>
        <div><b>{fmtM(route.length)}</b><span>거리</span></div>
        <div><b>{route.score === null ? '정보 없음' : `${Math.round(route.score)}점`}</b><span>평균 안전점수</span></div>
      </div>
      {route.noDataLength >= 1 && (
        <p className="muted">공공데이터 미포함 구간 {fmtM(route.noDataLength)}({Math.round(route.noDataRatio * 100)}%)은 평균 점수에서 뺐어요</p>
      )}

      <p className="sheet-sub">지나가는 구간</p>
      <p className="muted">주변 {NEAR_M}m 안 시설 수{facError ? ' — 시설 정보를 불러오지 못했어요' : ''}</p>
      <ol className="section-list">
        {sections.map((s, i) => (
          <li key={i} className={`section-item ${s.noData ? 'nodata' : ''}`}>
            <span className="section-no">{i + 1}</span>
            <span className="score-badge small" style={{ background: s.noData ? NO_DATA_COLOR : safetyColor(s.score / 100) }}>
              {s.noData ? '-' : Math.round(s.score)}
            </span>
            <span className="section-text">
              <span className="section-name">
                {s.label}{s.named ? '' : ' (이름 없음)'}
                {i === safest && <span className="badge badge-safe">가장 안전</span>}
              </span>
              <span className="muted">
                {fmtM(s.length)} · {s.noData ? '공공데이터 미포함' : `평균 ${Math.round(s.score)}점`}
              </span>
              <span className="muted">
                {s.near
                  ? NEAR_TYPES.map(([t, label]) => `${label} ${s.near[t]}`).join(' · ')
                  : facError ? '시설 정보 없음' : '시설 세는 중…'}
              </span>
            </span>
          </li>
        ))}
      </ol>

      <div className="detail-actions">
        <button className="chip" onClick={onShowShort}>최단 경로 보기</button>
        <button className="nav-start-main" onClick={() => onStart('gps')}>같이 걷기 시작</button>
        <button className="chip" onClick={() => onStart('demo')}>데모</button>
      </div>
    </div>
  )
}
