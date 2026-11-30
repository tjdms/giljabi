// 발표용 데모 영상 자동 녹화 (Playwright)
// 실행: 개발 서버를 켠 상태에서  npm run record:demo   (주소 바꾸기: DEMO_URL=http://localhost:5173, 첫 지도 화면 확인 스크린샷: DEMO_CHECK_SHOT=파일.png)
// - 크롬(설치된 Chrome)을 playwright-core로 띄워 390×844(deviceScaleFactor 2) 화면을 같은 크기로 녹화 (창은 화면 밖에 뜸)
// - 결과: analysis/demo/demo_날짜.webm (+ ffmpeg가 PATH에 있으면 .mp4), 장면별 시작 시간 scenes_날짜.txt
// - 누르는 곳에 동그란 터치 표시를 녹화용으로만 주입 (앱 코드에는 없음). 마우스 커서는 숨김
// - 전화(tel:)·문자(sms:) 버튼은 누르지 않음. 위치는 데모용 고정 좌표(대연역 근처)를 줌 — 실제 위치 아님
import { chromium } from 'playwright-core'
import { spawnSync } from 'node:child_process'
import { mkdirSync, renameSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'analysis', 'demo')
const URL = process.env.DEMO_URL ?? 'http://localhost:5173'
const SIZE = { width: 390, height: 844 }
const FROM = '경성대 정문'
const TO = '대연역'
const DEMO_LOCATION = { latitude: 35.1352, longitude: 129.0921 }   // SOS 화면의 가까운 지구대·비상벨 표시용 (대연역 근처)

// ── 녹화용 터치 표시 + 커서 숨김 (페이지마다 주입) ─────────────────
const TOUCH_SCRIPT = `
  addEventListener('DOMContentLoaded', () => {
    const st = document.createElement('style')
    st.textContent = '*{cursor:none!important}' +
      '.__tap{position:fixed;z-index:2147483647;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;' +
      'background:rgba(255,255,255,.35);border:2px solid rgba(255,255,255,.9);pointer-events:none;' +
      'animation:__tap .55s ease-out forwards}' +
      '@keyframes __tap{from{transform:scale(.4);opacity:1}to{transform:scale(1.25);opacity:0}}'
    document.head.appendChild(st)
  })
  addEventListener('pointerdown', (e) => {
    const d = document.createElement('div')
    d.className = '__tap'
    d.style.left = e.clientX + 'px'
    d.style.top = e.clientY + 'px'
    document.documentElement.appendChild(d)
    setTimeout(() => d.remove(), 600)
  }, true)
`

// ── 도우미 ─────────────────────────────────────────────────
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const human = () => sleep(800 + Math.random() * 700)   // 클릭 전후 0.8~1.5초
const fmt = (ms) => {
  const s = ms / 1000
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`
}

async function main() {
  // 개발 서버 확인
  try { await fetch(URL) } catch { throw new Error(`${URL} 에 접속할 수 없어요. 먼저 npm run dev 를 켜 주세요`) }

  mkdirSync(OUT, { recursive: true })
  // 네이버 지도(gl: true, 어두운 커스텀 스타일)는 WebGL로 그려짐. 소프트웨어 렌더링(swiftshader)을 쓰거나
  // 타일이 다 그려지기 전에 넘어가면 밝은 기본 지도·빈 지도로 녹화됨 (첫 녹화에서 확인)
  // → 실제 크롬 창(화면 밖 왼쪽, 개발자 도구 안 열림) + GPU 사용 옵션. DEMO_HEADLESS=1 이면 헤드리스
  const headless = process.env.DEMO_HEADLESS === '1'
  const browser = await chromium.launch({
    channel: 'chrome',
    headless,
    args: [
      '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11',   // GPU(WebGL) 쓰기
      ...(headless ? [] : ['--window-position=-2400,0', `--window-size=${SIZE.width},${SIZE.height + 120}`]),
    ],
  })
  const context = await browser.newContext({
    viewport: SIZE,
    screen: SIZE,
    deviceScaleFactor: 2,
    isMobile: false,   // true면 스크롤바 등 모바일 흉내가 녹화 크기와 어긋날 수 있어 끔 (화면 크기만 폰과 같게)
    locale: 'ko-KR',
    geolocation: DEMO_LOCATION,
    permissions: ['geolocation'],
    recordVideo: { dir: OUT, size: SIZE },
  })
  await context.addInitScript(TOUCH_SCRIPT)
  const page = await context.newPage()
  const t0 = Date.now()
  const scenes = []
  const scene = (name) => { scenes.push({ name, t: Date.now() - t0 }); console.log(`[${fmt(Date.now() - t0)}] ${name}`) }

  // 화면의 요소 가운데를 손가락처럼 누름 (터치 표시가 보이게 마우스로 눌러 pointer 이벤트 발생)
  const tap = async (locator, { before = true, after = true } = {}) => {
    await locator.waitFor({ state: 'visible', timeout: 30000 })
    const box = await locator.boundingBox()
    if (before) await human()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await sleep(90)
    await page.mouse.up()
    if (after) await human()
  }
  const button = (text, scope = page) => scope.locator('button', { hasText: text }).first()

  // 지도 타일이 다 그려질 때까지 기다리기: 네이버 지도 인스턴스가 앱 밖에 없어서 tilesloaded 이벤트 대신
  // 네이버 지도 요청(타일·스타일)이 QUIET_MS 동안 새로 없고 진행 중인 것도 없으면 다 그려진 것으로 봄 (최대 MAX_MS)
  const MAP_HOST = /naver\.(com|net)|pstatic\.net|ntruss\.com/
  const inflight = new Set()
  let lastMapNet = Date.now()
  page.on('request', (r) => { if (MAP_HOST.test(r.url())) { inflight.add(r); lastMapNet = Date.now() } })
  const done = (r) => { if (inflight.delete(r)) lastMapNet = Date.now() }
  page.on('requestfinished', done)
  page.on('requestfailed', done)
  const mapSettled = async (QUIET_MS = 1200, MAX_MS = 15000) => {
    const start = Date.now()
    await sleep(300)
    while (Date.now() - start < MAX_MS) {
      if (inflight.size === 0 && Date.now() - lastMapNet >= QUIET_MS) return
      await sleep(150)
    }
    console.warn(`  지도 타일 대기 ${MAX_MS / 1000}초 초과 — 계속 진행`)
  }

  // 0) 첫 화면부터 나오게 localStorage 비우기
  await page.goto(URL)
  await page.evaluate(() => localStorage.clear())
  await page.goto(URL)

  // 1) 첫 화면 → 위치 정보 이용 안내 체크 → 시작하기
  scene('1 첫 화면')
  await page.locator('.intro').waitFor()
  await sleep(2500)
  await tap(page.locator('.intro-consent'))   // 체크박스·글자 어디를 눌러도 체크됨
  await sleep(1000)                           // 체크되고 시작하기가 노랗게 켜지는 장면이 보이게
  await tap(page.locator('.intro-start'))

  // 2) 안전도 지도: CCTV 칩 켜고 끄기, 구간 하나 눌러 점수 시트 → 닫기
  scene('2 안전도 지도')
  await page.locator('.map-top').waitFor()
  await page.waitForFunction(() => !document.querySelector('.loading'), null, { timeout: 30000 })
  await mapSettled()
  await sleep(1000)
  if (process.env.DEMO_CHECK_SHOT) await page.screenshot({ path: process.env.DEMO_CHECK_SHOT })   // 다크 지도 확인용
  const cctv = button('CCTV', page.locator('.map-top .chips'))
  await tap(cctv)
  await tap(cctv)
  const hit = await findSegmentPoint(page)
  if (hit) {
    await human()
    await page.mouse.move(hit.x, hit.y)
    await page.mouse.down(); await sleep(90); await page.mouse.up()
    const sheet = page.locator('section.sheet[aria-label="구간 정보"]')
    await sheet.waitFor({ timeout: 5000 }).catch(() => console.warn('  구간 시트가 안 열렸어요 (지도 위치 확인 필요)'))
    await sleep(2500)
    if (await sheet.isVisible()) await tap(page.locator('.sheet-close'))
  } else {
    console.warn('  화면 가운데 근처에서 구간을 못 찾아 시트 장면을 건너뜀')
  }

  // 3) 경로 탭 → 빠른 선택으로 출발·도착
  scene('3 경로 탭 · 출발/도착 고르기')
  await tap(button('경로', page.locator('.tabbar')))
  await tap(button(FROM, page.locator('.od-actions')))
  await tap(button(TO, page.locator('.od-actions')), { after: false })
  await mapSettled()

  // 4) 비교 화면 잠깐 → 안심 경로 카드 → 상세 목록 천천히 스크롤
  scene('4 경로 비교')
  await page.locator('.route-card.recommended').waitFor()
  await sleep(3000)
  scene('4-2 안심 경로 상세')
  await tap(page.locator('.route-card.recommended'))
  const list = page.locator('.section-list')
  await list.waitFor()
  await sleep(1500)
  const lb = await list.boundingBox()
  await page.mouse.move(lb.x + lb.width / 2, lb.y + lb.height / 2)
  for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, 70); await sleep(450) }
  await sleep(1200)

  // 5) 데모(기본 5배속)로 같이 걷기 → 마스코트 말풍선이 나올 때까지
  scene('5 같이 걷기 (데모 5배속)')
  await tap(button('데모', page.locator('.detail-actions')))
  await page.locator('.me-buddy').waitFor({ timeout: 15000 })
  await mapSettled(800, 8000)   // 안내 시작하면 확대(17)되며 새 타일을 받음
  await page.locator('.bubble:not([hidden])').waitFor({ timeout: 180000 })
  scene('5-2 말풍선')
  await sleep(4000)

  // 6) 경로 이탈 흉내 → 다시 경로 찾을 때까지
  scene('6 경로 이탈 흉내')
  await tap(button('경로 이탈 흉내'), { after: false })
  await page.locator('.nav-notice').waitFor({ timeout: 15000 })
  scene('6-2 다시 찾음')
  await sleep(4000)

  // 7) 도착 화면 3초
  await page.locator('.arrived-screen').waitFor({ timeout: 600000 })
  scene('7 도착')
  await sleep(3000)

  // 8) SOS → 확인 → 긴급 연락 화면 3초 → 닫기 (전화·문자 버튼은 안 누름)
  scene('8 SOS')
  await tap(page.locator('.sos-fab'))
  await tap(page.locator('.sos-confirm'))
  const noPhone = button('번호 없이 계속')
  if (await noPhone.isVisible().catch(() => false)) await tap(noPhone)   // 보호자 번호가 없으면 번호 없이 계속
  await page.locator('.sos-screen').waitFor()
  await sleep(3000)
  await tap(button('닫기', page.locator('.sos-head')))

  // 9) 사각지대 탭 → 1위 → 보강 제안 3초
  scene('9 사각지대')
  await tap(button('사각지대', page.locator('.tabbar')), { after: false })
  await page.locator('.blind-item').first().waitFor({ timeout: 30000 })
  await mapSettled()
  await sleep(800)
  await tap(page.locator('.blind-item').first())
  await page.locator('.blind-detail').waitFor()
  await mapSettled(800, 8000)   // 고른 곳으로 지도가 옮겨 감
  scene('9-2 보강 제안')
  await page.locator('.proposal').scrollIntoViewIfNeeded()
  await sleep(3000)
  scene('끝')

  // 저장
  const video = page.video()
  await context.close()
  await browser.close()
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')
  const webm = join(OUT, `demo_${stamp}.webm`)
  renameSync(await video.path(), webm)
  const lines = scenes.map((s) => `${fmt(s.t)}  ${s.name}`)
  writeFileSync(join(OUT, `scenes_${stamp}.txt`), lines.join('\n') + '\n', 'utf8')

  let mp4 = null
  if (spawnSync('ffmpeg', ['-version']).status === 0) {
    mp4 = webm.replace(/\.webm$/, '.mp4')
    const r = spawnSync('ffmpeg', ['-y', '-i', webm, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart', mp4], { stdio: 'ignore' })
    if (r.status !== 0 || !existsSync(mp4)) { console.warn('mp4 변환 실패 — webm은 그대로 있어요'); mp4 = null }
  } else {
    console.log('ffmpeg가 PATH에 없어서 mp4 변환은 건너뜀 (webm만 저장)')
  }
  console.log('\n장면별 시작 시간\n' + lines.join('\n'))
  console.log(`\n영상: ${webm}${mp4 ? `\nmp4: ${mp4}` : ''}`)
}

// 안전도 지도에서 구간이 그려진 점 찾기: 구간 캔버스(2D)의 픽셀을 읽어 화면 가운데에 가까운 색칠된 점
async function findSegmentPoint(page) {
  return page.evaluate(() => {
    const cx = innerWidth / 2
    const cy = innerHeight * 0.48
    for (const c of document.querySelectorAll('.map canvas')) {
      const ctx = c.getContext('2d')   // 네이버 GL 지도 캔버스는 webgl이라 null
      if (!ctx || !c.width) continue
      const r = c.getBoundingClientRect()
      const sx = c.width / r.width
      const sy = c.height / r.height
      let best = null
      for (let y = innerHeight * 0.3; y < innerHeight * 0.66; y += 4) {
        for (let x = 40; x < innerWidth - 80; x += 4) {   // 오른쪽 SOS 버튼 자리는 피함
          const px = Math.round((x - r.left) * sx)
          const py = Math.round((y - r.top) * sy)
          if (px < 0 || py < 0 || px >= c.width || py >= c.height) continue
          if (ctx.getImageData(px, py, 1, 1).data[3] < 200) continue
          const d = Math.hypot(x - cx, y - cy)
          if (!best || d < best.d) best = { x, y, d }
        }
      }
      if (best) return best
    }
    return null
  })
}

main().catch((e) => { console.error(e); process.exit(1) })
