import { useState } from 'react'
import SafetyMap from './components/SafetyMap.jsx'
import RouteCompare from './components/RouteCompare.jsx'
import Sos from './components/Sos.jsx'
import Intro from './components/Intro.jsx'
import Blindspots from './components/Blindspots.jsx'

// ?capture=1: 슬라이드 캡처용으로 하단 탭·SOS 숨김
const CAPTURE = new URLSearchParams(window.location.search).get('capture') === '1'

const TABS = [
  { id: 'map', label: '안전도 지도', icon: '◎' },
  { id: 'route', label: '경로', icon: '↗' },
  { id: 'blind', label: '사각지대', icon: '◐' },
]

export default function App() {
  // ?tab=route 로 바로 열기 (시연·공유용)
  const [tab, setTab] = useState(() => {
    const t = new URLSearchParams(window.location.search).get('tab')
    return TABS.some((x) => x.id === t) ? t : 'map'
  })

  return (
    <div className={`app ${CAPTURE ? 'capture' : ''}`}>
      <main className="screen">
        {tab === 'map' && <SafetyMap onSearch={() => setTab('route')} />}
        {tab === 'route' && <RouteCompare onHome={() => setTab('map')} />}
        {tab === 'blind' && <Blindspots />}
      </main>
      <nav className="tabbar">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={`tab ${tab === t.id ? 'active' : ''}`}
            onClick={() => setTab(t.id)}
            aria-current={tab === t.id ? 'page' : undefined}
          >
            <span className="tab-icon" aria-hidden>{t.icon}</span>
            {t.label}
          </button>
        ))}
      </nav>
      <Sos />
      <Intro />
    </div>
  )
}
