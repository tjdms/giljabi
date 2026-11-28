import { useEffect, useMemo, useRef, useState } from 'react'
import { loadEdges } from '../data.js'
import { edgeColor, safetyColor } from '../colors.js'
import { PLACES } from '../places.js'
import { HIGHWAY_LABELS, buildBlindspots } from '../lib/blindspot.js'
import { createSegmentLayer } from '../lib/segmentLayer.js'
import { useNaverMap } from '../lib/useNaverMap.js'
import { fitBoundsAll } from '../lib/naver.js'

const CENTER = [35.1375, 129.0995]
const PAGE = 30

const fmtM = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)}km` : `${Math.round(m)}m`)

// ?pick=순위 로 그 장소를 골라서 열기, &capture=1 이면 목록 없이 지도 전체 + 요약 (정책 제안 슬라이드 캡처용)
const params = new URLSearchParams(window.location.search)
const PICK = Number(params.get('pick')) || null
const CAPTURE = params.get('capture') === '1'
const FILTERS = [['all', '전체'], ['light', '조명 부족'], ['cctv', 'CCTV 부족']]
const PARAM_FILTER = FILTERS.some(([k]) => k === params.get('filter')) ? params.get('filter') : 'all'   // ?filter=light (캡처용)

// "부족: 조명 · CCTV" (목록 중앙값보다 낮은 것). 값이 없으면 정보 없음
export function lackText(g) {
  if (g.lacks.light === null || g.lacks.cctv === null) return '부족: 정보 없음'
  const parts = [g.lacks.light && '조명', g.lacks.cctv && 'CCTV'].filter(Boolean)
  return `부족: ${parts.length ? parts.join(' · ') : '없음'}`
}

// 사각지대 탭: 골목·이면도로 중 위험 노출량이 큰 곳 목록 + 지도에서 위치 보기
export default function Blindspots() {
  const elRef = useRef(null)
  const layerRef = useRef(null)
  const { maps, map, error: mapError } = useNaverMap(elRef, { center: CENTER })
  const [edges, setEdges] = useState(null)
  const [error, setError] = useState(null)
  const [shown, setShown] = useState(PAGE)
  const [selected, setSelected] = useState(null)
  const [filter, setFilter] = useState(PARAM_FILTER)

  useEffect(() => {
    loadEdges().then(setEdges).catch((err) => setError(err.message))
  }, [])

  const data = useMemo(() => (edges ? buildBlindspots(edges, PLACES) : null), [edges])
  const groups = data?.groups ?? []
  // 순위는 전체 목록 기준 그대로, 필터는 보이는 줄만 거름
  const ranked = useMemo(() => groups.map((g, i) => ({ g, rank: i + 1 })), [groups])
  const filtered = filter === 'all' ? ranked : ranked.filter(({ g }) => g.lacks[filter] === true)

  useEffect(() => {
    if (PICK && groups[PICK - 1]) setSelected(groups[PICK - 1])
  }, [groups])

  // 지도: 전체 안전도 + 고른 곳 강조
  useEffect(() => {
    if (!maps || !map || !edges) return
    const layer = createSegmentLayer(maps, {
      features: edges.features,
      color: (f) => edgeColor(f.properties),
      weight: 2,
      opacity: 0.6,
    })
    layer.setMap(map)
    layerRef.current = layer
    return () => { layer.setMap(null); layerRef.current = null }
  }, [maps, map, edges])

  useEffect(() => {
    layerRef.current?.setSelected(selected?.features ?? null)
    if (!maps || !map || !selected) return
    const pts = selected.features.flatMap((f) => f.geometry.coordinates)
    const lats = pts.map((p) => p[1])
    const lngs = pts.map((p) => p[0])
    const pad = CAPTURE ? { top: 140, right: 60, bottom: 200, left: 60 } : { top: 50, right: 50, bottom: 50, left: 50 }
    fitBoundsAll(maps, map, [Math.min(...lats), Math.min(...lngs), Math.max(...lats), Math.max(...lngs)], pad)
  }, [maps, map, selected])

  const shownError = mapError || error
  const rank = selected ? groups.indexOf(selected) + 1 : null
  const stats = (g) => `위험 노출량 ${Math.round(g.exposure)} · 길이 ${fmtM(g.length)} · 평균 ${Math.round(g.score)}점 · 최대 통과 ${g.usageMax}회`

  if (CAPTURE) {
    return (
      <div className="map-screen">
        <div className="map">
          <div ref={elRef} className="map-canvas" />
        </div>
        {selected && (
          <section className="sheet capture-card" aria-label="사각지대 요약">
            <p className="muted">사각지대 {rank}위 · 골목·이면도로</p>
            <p className="dialog-title">{selected.label}</p>
            <p className="muted">{stats(selected)}</p>
            {selected.near && <p className="muted">{selected.near.label}에서 {fmtM(selected.near.d)}</p>}
          </section>
        )}
      </div>
    )
  }

  return (
    <div className="blind-screen">
      <div className="blind-map">
        <div className="map">
          <div ref={elRef} className="map-canvas" />
        </div>
        {!selected && edges && <p className="blind-map-hint">목록에서 길을 누르면 지도에서 보여 드려요</p>}
      </div>

      <section className="blind-list" aria-label="사각지대 목록">
        {!selected && <header className="blind-head">
          <h1 className="brand">사각지대</h1>
          <p className="muted">
            골목·이면도로 중 위험 노출량이 큰 순서 · 위험 노출량 = Σ (1 − 안전도) × 통과 횟수 × 길이 ÷ 100
            {data && ` · ${groups.length.toLocaleString()}곳 (구간 ${data.segments.toLocaleString()}개)`}
          </p>
          <p className="muted">
            통과 횟수: 무작위 출발·도착 1,000쌍의 최단 경로가 지나간 횟수.
            {data && ` 큰길과 큰길 옆 인도 ${data.streetlightSkipped.toLocaleString()}구간은 가로등 데이터가 없어(가로등 미반영) 뺐어요.`}
            {' '}아파트 단지·캠퍼스·학교 안, 남구 밖(데이터 없음), 산책로·계단, 한 번도 안 지나간 길도 뺐어요. "○○ 부근"은 이름 없는 길에 가장 가까운 도로 이름을 붙인 거예요
          </p>
        </header>}

        {selected && data && <BlindDetail g={selected} rank={rank} data={data} stats={stats} onBack={() => setSelected(null)} />}

        {!selected && data && (
          <div className="blind-summary">
            <div><span className="muted">목록에 오른 곳</span><b>{groups.length.toLocaleString()}곳</b></div>
            <div className="chips" role="group" aria-label="필터">
              {FILTERS.map(([k, label]) => (
                <button key={k} className={`chip ${filter === k ? 'on' : ''}`} onClick={() => { setFilter(k); setShown(PAGE) }} aria-pressed={filter === k}>
                  {label}{k === 'all' ? '' : ` ${ranked.filter(({ g }) => g.lacks[k] === true).length}`}
                </button>
              ))}
            </div>
            <p className="muted">부족 = 묶음 평균 조명(light_n)·CCTV(cctv_n) 지수가 목록 전체 중앙값보다 낮음</p>
          </div>
        )}

        {shownError && <p className="form-error" role="alert">{shownError}</p>}
        {!edges && !shownError && <p className="muted">불러오는 중…</p>}

        {!selected && <ol className="blind-items">
          {filtered.slice(0, shown).map(({ g, rank }) => {
            const on = selected?.key === g.key
            return (
              <li key={g.key}>
                <button className={`blind-item ${on ? 'on' : ''}`} onClick={() => setSelected(on ? null : g)} aria-pressed={on}>
                  <span className="blind-rank">{rank}</span>
                  <span className="score-badge small" style={{ background: safetyColor(g.score / 100) }}>{Math.round(g.score)}</span>
                  <span className="blind-text">
                    <span className="blind-name">{g.label}</span>
                    <span className="muted">
                      위험 노출량 {Math.round(g.exposure)} · 길이 {fmtM(g.length)} · 최대 통과 {g.usageMax}회
                    </span>
                    <span className="blind-lack">{lackText(g)}</span>
                    <span className="muted">
                      {HIGHWAY_LABELS[g.highway] ?? '길'}{g.count > 1 ? ` 등 구간 ${g.count}개` : ''}
                      {g.near ? ` · ${g.near.label}에서 ${fmtM(g.near.d)}` : ''}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ol>}
        {!selected && shown < filtered.length && (
          <button className="chip blind-more" onClick={() => setShown((n) => n + PAGE)}>더 보기 ({filtered.length - shown}곳 남음)</button>
        )}
      </section>
    </div>
  )
}

const idx = (v) => (v === null ? '정보 없음' : Math.round(v * 100))

// S8 구간 상세 · 보강 제안: 분석 범위 일반 도로 평균과 비교, 부족한 시설 종류만 제안 (개수는 근거가 없어 안 씀)
function BlindDetail({ g, rank, data, stats, onBack }) {
  const rows = [['조명', 'lightN', 'light'], ['CCTV', 'cctvN', 'cctv']]
  const unknown = g.lacks.light === null || g.lacks.cctv === null
  const proposals = [g.lacks.light && '보안등 보강 검토', g.lacks.cctv && 'CCTV 보강 검토'].filter(Boolean)
  return (
    <section className="blind-detail" aria-label="구간 상세">
      <header className="detail-head">
        <button className="back" onClick={onBack} aria-label="목록으로">←</button>
        <p className="dialog-title">구간 상세</p>
      </header>
      <div className="score-row">
        <span className="score-badge" style={{ background: safetyColor(g.score / 100) }}>{Math.round(g.score)}</span>
        <div>
          <p className="score-title">{g.label}</p>
          <p className="muted">사각지대 {rank}위 · {stats(g)}</p>
        </div>
      </div>

      <p className="sheet-sub">분석 범위 평균과 비교</p>
      <table className="compare">
        <thead><tr><th /><th>이 길</th><th>목록 중앙값</th><th>일반 도로 평균</th></tr></thead>
        <tbody>
          {rows.map(([label, key, k]) => (
            <tr key={k} className={g.lacks[k] ? 'lack' : ''}>
              <th>{label} 지수</th>
              <td>{idx(g[key])}</td>
              <td>{idx(data.median[k])}</td>
              <td>{idx(data.baseline[k])}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">
        지수 = 점수 계산에 쓴 정규화 값(0~1) × 100, 길이 가중 평균. 일반 도로 = 공공데이터가 있는 구간 중 큰길·큰길 옆 인도(가로등 미반영)를 뺀 {data.baseline.segments.toLocaleString()}구간
      </p>

      <div className="proposal">
        <p className="sheet-sub">보강 제안</p>
        {unknown ? <p>정보 없음</p>
          : proposals.length ? proposals.map((t) => <p key={t} className="proposal-item">{t}</p>)
          : <p className="muted">조명·CCTV 모두 목록 중앙값 이상이에요</p>}
        <p className="muted">부족 기준: 목록 {data.groups.length}곳의 중앙값보다 낮음. 몇 개를 더 둘지는 현장 조사로 정해야 해요</p>
      </div>
    </section>
  )
}
