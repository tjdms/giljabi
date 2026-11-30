import { useState } from 'react'
import { formatPhone, isSetupDone, loadGuardianPhone, markSetupDone } from '../lib/guardian.js'
import { GuardianForm } from './Sos.jsx'

// ?intro=1 이면 이미 봤어도 다시 띄움 (캡처용)
const FORCE = new URLSearchParams(window.location.search).get('intro') === '1'

// S1 시작 화면 (처음 한 번): 슬로건, 마스코트 자리, 위치 권한 안내, 보호자 연락처 등록(선택), 시작하기
// "시작하기"를 누르면 localStorage에 표시해서 다음부터 안 띄움
export default function Intro() {
  const [open, setOpen] = useState(() => FORCE || !isSetupDone())
  const [phone, setPhone] = useState(() => loadGuardianPhone())
  const [form, setForm] = useState(false)
  if (!open) return null

  const start = () => { markSetupDone(); setOpen(false) }

  return (
    <div className="intro" role="dialog" aria-modal="true" aria-labelledby="intro-title">
      <div className="intro-hero">
        <img className="intro-mascot" src={`${import.meta.env.BASE_URL}img/mascot-start.png`} alt="안내 캐릭터 길동이와 반디" />
        <p id="intro-title" className="intro-slogan">가장 짧은 길보다,<br />더 안심되는 길</p>
        <p className="muted">바른길라잡이 · 부산 남구 대학가 밤길 안내</p>
      </div>

      <div className="intro-cards">
        <div className="intro-card">
          <p className="intro-card-title">위치 권한 안내</p>
          <p className="muted">실시간 안내와 "내 위치에서 출발"에 필요해요. 위치를 쓸 때 브라우저가 허용할지 물어봐요. 위치는 서버로 보내지 않아요.</p>
        </div>

        {phone && !form ? (
          <div className="intro-card">
            <p className="intro-card-title">보호자 연락처 등록됨</p>
            <p className="muted">{formatPhone(phone)} · 이 기기에만 저장돼요</p>
            <button className="sos-link intro-link" onClick={() => setForm(true)}>바꾸기</button>
          </div>
        ) : form ? (
          <div className="intro-card">
            <p className="intro-card-title">보호자 연락처 등록 (선택)</p>
            <p className="muted">SOS나 도착 알림 때 이 번호로 문자를 보낼 수 있어요. 문자는 직접 보내기 버튼을 눌러야 가요.</p>
            <GuardianForm initial={phone} onSaved={(p) => { setPhone(p); setForm(false) }} onLater={() => setForm(false)} laterLabel="취소" />
          </div>
        ) : (
          <button className="intro-card-button" onClick={() => setForm(true)}>보호자 연락처 등록 (선택)</button>
        )}
      </div>

      <button className="nav-start-main intro-start" onClick={start}>시작하기</button>
    </div>
  )
}
