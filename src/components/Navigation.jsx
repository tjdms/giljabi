import { useEffect, useMemo, useRef, useState } from 'react'
import { compareRoutes } from '../lib/route.js'
import { NAV_OPTIONS, distanceM, lineLengthM, offsetFromRoute, pointAlongM, progressOn, routeLine } from '../lib/nav.js'
import { formatPhone, loadGuardianPhone, mapLink, smsHref } from '../lib/guardian.js'
import { GuardianForm } from './Sos.jsx'
import { loadFacilities } from '../data.js'
import { countNear, makeFacilityIndex } from '../lib/facilityNear.js'
import { isNoDataArea } from '../lib/areas.js'
import { roadLabel } from '../lib/roads.js'
import { createBuddy, updateBuddy } from '../lib/buddy.js'

// 가는 방향: 지금 위치에서 경로를 LOOK_M 앞까지 봤을 때 동서로 TURN_M 넘게 움직이면 그쪽을 봄
// 남북으로만 갈 때는 바꾸지 않아서 좌우가 깜빡이지 않음. 자리는 그대로(점 오른쪽), 그림만 좌우 반전
const LOOK_M = 20
const TURN_M = 5

// 포즈 바꾸는 기준
const INTRO_MS = 3000        // 안내 시작 처음: 길동이 안내하기
const SEARCH_SHOW_MS = 2500  // 경로 이탈·다시 찾은 뒤 길 찾기·주의 포즈를 보여 주는 시간
const CHEER_M = 50           // 남은 거리 이하: 반디 응원
const RUN_SPEED = 5          // 데모 이 배속 이상: 길동이 달리기

const SAFE_COLOR = '#6EC6FF'
const DEMO_TICK_MS = 200
const fmtM = (m) => (m >= 1000 ? `${(m / 1000).toFixed(2)}km` : `${Math.round(m)}m`)

// 실시간 안내. mode: 'gps'(실제 위치) 또는 'demo'(경로를 따라 일정 속도로 움직임, 발표 시연용)
// 지도는 경로 비교 화면의 지도를 같이 씀. GL 지도를 하나 더 만들면 두 번째 지도에
// 커스텀 스타일이 안 먹고 밝은 기본 스타일로 뜨는 경우가 있어서 (스타일 요청이 한 지도에서만 나감)
// ?speed=10 으로 데모 배속 정하기 (캡처용)
const PARAM_SPEED = Number(new URLSearchParams(window.location.search).get('speed'))

export default function Navigation({ maps, map, graph, route, dest, mode, onExit, onHome }) {
  const [current, setCurrent] = useState(route)   // 따라가는 안심 경로 (재탐색하면 바뀜)
  const line = useMemo(() => routeLine(current.coords), [current])
  const totalM = useMemo(() => lineLengthM(line), [line])
  const [pos, setPos] = useState(null)             // { latlng, accuracy }
  const [status, setStatus] = useState('nav')      // 'nav' | 'arrived'
  const [notice, setNotice] = useState(null)
  const [gpsError, setGpsError] = useState(null)
  const [speed, setSpeed] = useState(NAV_OPTIONS.demoSpeeds.includes(PARAM_SPEED) ? PARAM_SPEED : 5)
  const [paused, setPaused] = useState(false)
  const [follow, setFollow] = useState(true)
  const [reroutes, setReroutes] = useState(0)
  const demoAlong = useRef(0)
  const offCount = useRef(0)
  const startedAt = useRef(Date.now())
  const walked = useRef({ m: 0, last: null })
  const arrivedAt = useRef(null)
  const [phone, setPhone] = useState(() => loadGuardianPhone())
  const [phoneForm, setPhoneForm] = useState(false)
  const [intro, setIntro] = useState(true)             // 안내 시작 처음 INTRO_MS
  const [searchFlash, setSearchFlash] = useState(null) // 경로 이탈로 다시 찾은 시각

  useEffect(() => {
    const id = setTimeout(() => setIntro(false), INTRO_MS)
    return () => clearTimeout(id)
  }, [])
  useEffect(() => {
    if (!searchFlash) return
    const id = setTimeout(() => setSearchFlash(null), SEARCH_SHOW_MS)
    return () => clearTimeout(id)
  }, [searchFlash])

  const prog = useMemo(() => (pos ? progressOn(line, pos.latlng, totalM) : null), [pos, line, totalM])

  const [facing, setFacing] = useState('right')
  useEffect(() => {
    if (!prog) return
    const here = prog.snapped
    const ahead = pointAlongM(line, Math.min(totalM, prog.alongM + LOOK_M))
    const eastM = (ahead[1] - here[1]) * 111320 * Math.cos((here[0] * Math.PI) / 180)
    if (eastM > TURN_M) setFacing('right')
    else if (eastM < -TURN_M) setFacing('left')
  }, [prog, line, totalM])

  // 지금 구간: 경로 위 진행 거리로 경로의 몇 번째 구간인지 찾음
  const [facIndex, setFacIndex] = useState(null)
  useEffect(() => {
    loadFacilities().then((f) => setFacIndex(makeFacilityIndex(f, ['cctv', 'bell']))).catch(() => setFacIndex(null))
  }, [])
  const segInfo = useMemo(() => {
    const cum = [0]
    for (const f of current.path) cum.push(cum.at(-1) + f.properties.length)
    return { cum, near: new Map() }   // near: 구간 번호 → 시설 수 (필요할 때 세고 저장)
  }, [current])
  const segIdx = useMemo(() => {
    if (!prog || !current.path.length) return null
    const { cum } = segInfo
    const m = (prog.alongM / (totalM || 1)) * cum.at(-1)   // turf 길이와 구간 length 합이 조금 달라서 비율로 맞춤
    const i = cum.findIndex((c) => c >= m) - 1
    return Math.min(Math.max(i, 0), current.path.length - 1)
  }, [prog, segInfo, current, totalM])
  const seg = useMemo(() => {
    if (segIdx === null) return null
    const f = current.path[segIdx]
    const p = f.properties
    if (facIndex && !segInfo.near.has(segIdx)) segInfo.near.set(segIdx, countNear(facIndex, [f]))
    return {
      label: p.name ?? roadLabel(p),
      score: isNoDataArea(p) ? null : p.safety * 100,
      near: segInfo.near.get(segIdx) ?? null,
    }
  }, [segIdx, current, segInfo, facIndex])

  // 데모: 새 경로가 생기면 그 시작점부터 다시 걸음
  useEffect(() => { demoAlong.current = 0 }, [line])

  // 데모: 경로를 따라 일정 속도로 위치 이동
  useEffect(() => {
    if (mode !== 'demo' || status !== 'nav' || paused) return
    const id = setInterval(() => {
      demoAlong.current = Math.min(totalM, demoAlong.current + NAV_OPTIONS.walkMps * speed * (DEMO_TICK_MS / 1000))
      setPos({ latlng: pointAlongM(line, demoAlong.current), accuracy: 0 })
    }, DEMO_TICK_MS)
    return () => clearInterval(id)
  }, [mode, status, paused, speed, line, totalM])

  // GPS: 실제 위치 추적 + 화면 꺼짐 막기
  useEffect(() => {
    if (mode !== 'gps' || status !== 'nav') return
    if (!navigator.geolocation) { setGpsError('이 브라우저는 위치를 지원하지 않아요'); return }
    const id = navigator.geolocation.watchPosition(
      (p) => { setGpsError(null); setPos({ latlng: [p.coords.latitude, p.coords.longitude], accuracy: p.coords.accuracy }) },
      (err) => setGpsError(err.code === 1 ? '위치 권한이 꺼져 있어요. 브라우저 설정에서 허용해 주세요' : '위치를 받지 못하고 있어요'),
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 },
    )
    let lock = null
    navigator.wakeLock?.request('screen').then((l) => { lock = l }).catch(() => {})
    return () => { navigator.geolocation.clearWatch(id); lock?.release().catch(() => {}) }
  }, [mode, status])

  // 위치가 바뀔 때마다: 걸은 거리, 도착, 경로 이탈 → 재탐색
  useEffect(() => {
    if (!pos || !prog || status !== 'nav') return
    const w = walked.current
    if (w.last) w.m += distanceM(w.last, pos.latlng)
    w.last = pos.latlng

    const near = (p) => distanceM(pos.latlng, p) <= NAV_OPTIONS.arriveM
    if (near(current.coords.at(-1)) || near(dest)) {
      arrivedAt.current = Date.now()
      setPhone(loadGuardianPhone())   // 안내 중에 SOS에서 번호를 넣었을 수 있음
      setStatus('arrived')
      navigator.vibrate?.(300)
      return
    }
    const reliable = mode === 'demo' || (pos.accuracy ?? 0) <= NAV_OPTIONS.maxAccuracyM
    if (!reliable || prog.offM <= NAV_OPTIONS.offRouteM) { offCount.current = 0; return }
    offCount.current += 1
    if (offCount.current < (mode === 'demo' ? 1 : NAV_OPTIONS.offRouteFixes)) return
    offCount.current = 0
    navigator.vibrate?.([200, 100, 200])
    const r = compareRoutes(graph, pos.latlng, dest)
    setSearchFlash(Date.now())
    if (r.safe) {
      setCurrent(r.safe)
      setReroutes((n) => n + 1)
      setNotice(`경로에서 ${Math.round(prog.offM)}m 벗어나서 새 안심 경로를 찾았어요`)
    } else {
      setNotice('경로를 벗어났어요. 새 경로를 찾지 못했어요')
    }
    // 위치가 바뀔 때만 판정 (경로가 바뀐 직후 같은 위치로 다시 판정하지 않게)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos])

  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => setNotice(null), 4000)
    return () => clearTimeout(id)
  }, [notice])

  // 지도: 경로 + 도착 표시
  useEffect(() => {
    if (!maps || !map) return
    const overlays = [
      new maps.Polyline({
        map,
        path: current.coords.map(([lat, lng]) => new maps.LatLng(lat, lng)),
        strokeColor: SAFE_COLOR,
        strokeWeight: 8,
        strokeOpacity: 0.95,
        strokeLineCap: 'round',
        clickable: false,
      }),
      new maps.Marker({
        map,
        position: new maps.LatLng(...current.coords.at(-1)),
        clickable: false,
        icon: { content: '<div class="pin pin-end">도착</div>', anchor: new maps.Point(20, 24) },
      }),
    ]
    return () => { for (const o of overlays) o.setMap(null) }
  }, [maps, map, current])

  // 지도: 내 위치 표시 + 따라가기 (지도를 끌면 따라가기 멈춤)
  const meRef = useRef(null)
  const buddyRef = useRef(null)
  useEffect(() => {
    if (!maps || !map) return
    map.setZoom(17)
    map.setCenter(new maps.LatLng(...route.coords[0]))
    buddyRef.current = createBuddy()
    meRef.current = new maps.Marker({
      map,
      position: new maps.LatLng(...route.coords[0]),
      clickable: false,
      zIndex: 200,
      icon: { content: buddyRef.current, anchor: new maps.Point(11, 11) },
    })
    const l = maps.Event.addListener(map, 'dragstart', () => setFollow(false))
    return () => { maps.Event.removeListener(l); meRef.current?.setMap(null) }
  }, [maps, map, route])

  useEffect(() => {
    if (!maps || !map || !pos) return
    const ll = new maps.LatLng(...pos.latlng)
    meRef.current?.setPosition(ll)
    if (follow) map.setCenter(ll)
  }, [maps, map, pos, follow])

  // 말풍선: 지금 구간 50m 안에 실제로 있는 CCTV·비상벨만 보고 정함
  const bubble = !seg?.near ? null
    : seg.near.cctv && seg.near.bell ? '여긴 CCTV·비상벨이 있어요'
    : seg.near.cctv ? '여긴 CCTV가 있어요'
    : seg.near.bell ? '여긴 비상벨이 있어요'
    : null
  const remainingM = prog ? prog.remainingM : totalM

  // 상황별 포즈 (우선순위 위에서부터)
  const walking = status === 'nav' && !(mode === 'demo' && paused)
  const searching = Boolean(searchFlash) || Boolean(prog && prog.offM > NAV_OPTIONS.offRouteM)
  const gilPose = searching ? 'search'
    : intro ? 'guide'
    : mode === 'demo' && speed >= RUN_SPEED && walking ? 'run'
    : 'walk'
  const bandiPose = searching ? 'alert'
    : intro ? 'fly'
    : prog && remainingM <= CHEER_M ? 'cheer'
    : bubble ? 'guide'
    : 'fly'
  useEffect(() => {
    if (!buddyRef.current) return
    updateBuddy(buddyRef.current, { facing, walking, gil: gilPose, bandi: bandiPose, bubble: status === 'nav' ? bubble : null })
  }, [maps, map, route, facing, walking, gilPose, bandiPose, bubble, status])

  const jumpOff = () => setPos({ latlng: offsetFromRoute(line, demoAlong.current, 45), accuracy: 0 })
  const doneRatio = totalM ? 1 - remainingM / totalM : 0
  const elapsedMin = Math.max(1, Math.round(((arrivedAt.current ?? Date.now()) - startedAt.current) / 60000))
  const arrivedMsg = `[바른길라잡이] 무사히 도착했어요.${pos ? ` 지금 위치: ${mapLink(pos.latlng)}` : ''}`

  return (
    <div className="nav-overlay">

      <header className="nav-top">
        <div>
          <p className="nav-title">안심 경로 안내 중</p>
          <p className="muted">{mode === 'demo' ? `데모 모드 · ${speed}배속` : `GPS${pos?.accuracy ? ` · 정확도 ±${Math.round(pos.accuracy)}m` : ''}`}</p>
        </div>
        <button className="chip" onClick={onExit}>안내 끝내기</button>
      </header>

      {notice && <div className="nav-notice" role="alert">{notice}</div>}
      {gpsError && <div className="toast" role="alert">{gpsError}</div>}

      {!follow && status === 'nav' && (
        <button className="chip on nav-follow" onClick={() => setFollow(true)}>내 위치로</button>
      )}

      {status === 'nav' ? (
        <section className="sheet nav-sheet" aria-label="안내 정보">
          <div className="nav-remaining">
            <span className="route-big">{fmtM(remainingM)}</span>
            <span className="muted">남음 · 도보 약 {Math.max(1, Math.round(remainingM / (NAV_OPTIONS.walkMps * 60)))}분</span>
          </div>
          <div className="nav-progress" aria-label={`${Math.round(doneRatio * 100)}% 진행`}>
            <div style={{ width: `${doneRatio * 100}%` }} />
          </div>
          {!pos && mode === 'gps' && !gpsError && <p className="muted">위치를 찾는 중이에요…</p>}
          {prog && prog.offM > 10 && <p className="muted">경로에서 {Math.round(prog.offM)}m 떨어져 있어요</p>}
          {seg && (
            <p className="nav-seg">
              지금 구간: {seg.label} · {seg.score === null ? '공공데이터 미포함' : `안전점수 ${Math.round(seg.score)}점`}
              {seg.near ? ` · CCTV ${seg.near.cctv} · 비상벨 ${seg.near.bell}` : ''}
            </p>
          )}
          {mode === 'demo' && (
            <div className="od-actions" role="group" aria-label="데모 조작">
              <button className="chip on" onClick={() => setPaused((p) => !p)}>{paused ? '다시 걷기' : '멈추기'}</button>
              {NAV_OPTIONS.demoSpeeds.map((s) => (
                <button key={s} className={`chip ${speed === s ? 'on' : ''}`} onClick={() => setSpeed(s)}>{s}배속</button>
              ))}
              <button className="chip" onClick={jumpOff}>경로 이탈 흉내</button>
            </div>
          )}
        </section>
      ) : (
        <section className="arrived-screen" aria-label="도착">
          {/* 피그마 S10 비율: 위 여백(약 14%) · 마스코트·제목·통계 · 가운데 여백 · 버튼(하단 탭 바로 위) */}
          <div className="arrived-gap-top" />
          <div className="arrived-main">
            <div className="arrive-mascot-circle">
              <img className="arrive-mascot" src={`${import.meta.env.BASE_URL}img/mascot-arrive.png`} alt="안전하게 도착해 기뻐하는 길동이와 반디" />
            </div>
            <p className="nav-arrived-title">무사히 도착했어요!</p>
            <div className="stat-row">
              <div><b>{fmtM(walked.current.m)}</b><span>걸은 거리</span></div>
              {/* 데모는 배속으로 움직여서 실제 걸린 시간이 아님 */}
              <div><b>{mode === 'gps' ? `${elapsedMin}분` : '정보 없음'}</b><span>걸린 시간{mode === 'demo' ? ' (데모)' : ''}</span></div>
              <div><b>{current.score === null ? '정보 없음' : `${Math.round(current.score)}점`}</b><span>평균 안전점수</span></div>
            </div>
            {reroutes > 0 && <p className="muted">경로 다시 찾기 {reroutes}번 · 점수는 마지막 안심 경로 기준</p>}
          </div>
          <div className="arrived-gap-mid" />

          <div className="arrived-actions">
            {phone ? (
              <a className="nav-start-main arrived-sms" href={smsHref(phone, arrivedMsg)}>
                보호자에게 도착 알리기
                <span className="sos-sub">{formatPhone(phone)} · 문자 앱이 열려요</span>
              </a>
            ) : phoneForm ? (
              <GuardianForm onSaved={(p) => { setPhone(p); setPhoneForm(false) }} onLater={() => setPhoneForm(false)} laterLabel="취소" />
            ) : (
              <button className="chip on arrived-wide" onClick={() => setPhoneForm(true)}>보호자 번호 넣기</button>
            )}
            <button className="nav-start-main arrived-home" onClick={onHome}>홈으로</button>
            <button className="sos-link" onClick={onExit}>경로 화면으로</button>
          </div>
        </section>
      )}
    </div>
  )
}
