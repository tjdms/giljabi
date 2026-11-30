// 떠 있는 버튼(SOS)을 끌어서 옮기기. 놓으면 가까운 왼쪽/오른쪽 가장자리에 붙고, 위치는 localStorage에 저장
// - MOVE_PX 넘게 움직여야 "옮기기"로 봄 (그 뒤 click은 막아서 SOS 창이 안 열림). 짧게 누르면 그냥 click
// - pointer 이벤트 + setPointerCapture: 마우스·터치 둘 다, 끄는 동안 이벤트가 버튼에만 와서 지도가 안 움직임
//   (버튼 CSS touch-action: none 으로 페이지 스크롤도 막음)
// - 위·아래 한계: 화면(.app) 위쪽 안, 하단 탭 위. 화면 크기가 바뀌면 다시 안으로 맞춤
import { useCallback, useEffect, useRef, useState } from 'react'

const MARGIN = 12
const MOVE_PX = 8

const read = (key) => {
  try {
    const v = JSON.parse(localStorage.getItem(key))
    return v && (v.side === 'left' || v.side === 'right') && Number.isFinite(v.top) ? v : null
  } catch { return null }
}
const write = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)) } catch { /* 저장 못 해도 이번 화면에서는 옮겨짐 */ } }

export function useDraggableFab(ref, storageKey) {
  const [saved, setSaved] = useState(() => read(storageKey))   // { side, top } — 놓은 자리
  const [live, setLive] = useState(null)                         // { left, top } — 끄는 중
  const drag = useRef(null)
  const justDragged = useRef(false)

  // 버튼이 움직일 수 있는 범위 (.app 기준 px)
  const area = useCallback(() => {
    const btn = ref.current
    const app = btn?.offsetParent
    if (!btn || !app) return null
    const a = app.getBoundingClientRect()
    const tab = app.querySelector('.tabbar')
    const tabTop = tab && tab.offsetParent ? tab.getBoundingClientRect().top - a.top : a.height
    return { a, w: a.width, maxTop: Math.max(MARGIN, tabTop - btn.offsetHeight - MARGIN), maxLeft: a.width - btn.offsetWidth - MARGIN }
  }, [ref])
  const clampTop = (t, ar) => Math.min(Math.max(t, MARGIN), ar.maxTop)

  // 화면 크기가 바뀌면 저장된 자리를 화면 안으로
  useEffect(() => {
    const fit = () => {
      const ar = area()
      if (!ar) return
      setSaved((p) => (p && clampTop(p.top, ar) !== p.top ? { ...p, top: clampTop(p.top, ar) } : p))
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [area])

  const onPointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return
    const ar = area()
    if (!ar) return
    const r = ref.current.getBoundingClientRect()
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, left: r.left - ar.a.left, top: r.top - ar.a.top, moved: false }
    ref.current.setPointerCapture?.(e.pointerId)
  }
  const onPointerMove = (e) => {
    const d = drag.current
    if (!d || e.pointerId !== d.id) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (!d.moved && Math.hypot(dx, dy) <= MOVE_PX) return
    d.moved = true
    e.preventDefault()
    const ar = area()
    setLive({ left: Math.min(Math.max(d.left + dx, MARGIN), ar.maxLeft), top: clampTop(d.top + dy, ar) })
  }
  const end = (e, cancelled) => {
    const d = drag.current
    if (!d || e.pointerId !== d.id) return
    drag.current = null
    ref.current.releasePointerCapture?.(e.pointerId)
    if (!d.moved) return
    justDragged.current = true   // 이어서 오는 click은 SOS 열기가 아님
    const ar = area()
    if (!cancelled && live && ar) {
      const next = { side: live.left + ref.current.offsetWidth / 2 < ar.w / 2 ? 'left' : 'right', top: Math.round(live.top) }
      setSaved(next)
      write(storageKey, next)
    }
    setLive(null)
  }
  const onClickCapture = (e) => {
    if (!justDragged.current) return
    justDragged.current = false
    e.preventDefault()
    e.stopPropagation()
  }

  const style = live
    ? { left: live.left, right: 'auto', top: live.top }
    : saved
      ? { top: saved.top, [saved.side]: MARGIN, [saved.side === 'left' ? 'right' : 'left']: 'auto' }
      : undefined
  const className = live ? 'dragging' : saved ? 'custom' : ''

  return {
    style,
    className,
    handlers: { onPointerDown, onPointerMove, onPointerUp: (e) => end(e, false), onPointerCancel: (e) => end(e, true), onClickCapture },
  }
}
