// 보호자 번호: 이 기기의 localStorage에만 저장 (서버로 보내지 않음)
// 사생활 보호 모드 등에서 저장소를 못 쓰면 저장 안 된 것으로 처리

const KEY = 'giljabi.guardianPhone'
const SETUP_KEY = 'giljabi.setupDone'

const read = (k) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k, v) => {
  try {
    if (v === null) localStorage.removeItem(k)
    else localStorage.setItem(k, v)
    return true
  } catch { return false }
}

export const loadGuardianPhone = () => read(KEY)

// 숫자만 남김. 휴대폰(01x) 10~11자리만 받음. 저장 실패하면 false
export function saveGuardianPhone(input) {
  const digits = normalizePhone(input)
  if (!digits) return false
  write(SETUP_KEY, '1')
  return write(KEY, digits)
}

export const clearGuardianPhone = () => write(KEY, null)

export const normalizePhone = (input) => {
  const d = String(input ?? '').replace(/\D/g, '')
  return /^01[016789]\d{7,8}$/.test(d) ? d : null
}

export const formatPhone = (d) => (d?.length === 11 ? `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : d?.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : d)

// 처음 설정 화면을 이미 봤는지 (번호 저장 또는 "나중에")
export const isSetupDone = () => read(SETUP_KEY) === '1'
export const markSetupDone = () => write(SETUP_KEY, '1')

// 지도 링크: 받는 쪽 폰에 어떤 지도 앱이 있든 열리도록 구글 지도 검색 주소 사용
export const mapLink = ([lat, lng]) => `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`

// sms: 본문 붙이기 — "?&body=" 형식이 iOS·Android 둘 다 열림
export const smsHref = (phone, body) => `sms:${phone}?&body=${encodeURIComponent(body)}`

// 시작 화면의 위치 정보 이용 안내 확인: 확인한 날짜(YYYY-MM-DD, 이 기기 시간)를 저장
const CONSENT_KEY = 'giljabi.locationConsentAt'
export const markLocationConsent = () => {
  const d = new Date()
  const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  return write(CONSENT_KEY, ymd)
}
export const loadLocationConsent = () => read(CONSENT_KEY)
