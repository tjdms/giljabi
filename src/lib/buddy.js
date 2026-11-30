// S9 실시간 안내: 내 위치 점 + 같이 다니는 길동이·반디 (지도 마커 한 개 안에 넣어서 위치를 같이 따라감)
// 포즈 이미지: public/img/mascot/ (피그마 캐릭터 디자인 가이드 13:9 "활용 포즈 예시"에서 자름)
// 포즈를 모두 겹쳐 두고 지금 포즈만 보이게 해서, 바뀔 때 0.2초 페이드 (CSS .pose.on)
// 마커 HTML을 통째로 바꾸면 페이드·애니메이션이 끊겨서, 요소를 한 번 만들고 클래스만 바꿈
const IMG = (name) => `${import.meta.env.BASE_URL}img/mascot/${name}.png`

export const GIL_POSES = ['walk', 'run', 'search', 'guide']      // 걷기, 달리기, 길 찾기, 안내하기
export const BANDI_POSES = ['fly', 'guide', 'alert', 'cheer']    // 비행(기본), 안내(길 표시), 알림(주의), 응원

const poses = (who, list) => list.map((p) => `<img class="pose" data-pose="${p}" src="${IMG(`${who}-${p}`)}" alt="" />`).join('')

export function createBuddy() {
  const root = document.createElement('div')
  root.className = 'me-wrap'
  root.innerHTML = `<div class="me-dot"></div>
    <div class="me-buddy">
      <div class="bubble" hidden></div>
      <div class="me-face">
        <div class="bandi"><span class="bandi-glow"></span>${poses('bandi', BANDI_POSES)}</div>
        <div class="gil">${poses('gil', GIL_POSES)}</div>
      </div>
    </div>`
  return root
}

// facing: 'right' | 'left'(그림만 좌우 반전, 말풍선은 반전 밖), walking: 걷는 흔들림, bubble: 말풍선 글 또는 null
export function updateBuddy(root, { facing, walking, gil, bandi, bubble }) {
  const buddy = root.querySelector('.me-buddy')
  buddy.classList.toggle('flip', facing === 'left')
  buddy.classList.toggle('walking', walking)
  for (const img of root.querySelectorAll('.gil .pose')) img.classList.toggle('on', img.dataset.pose === gil)
  for (const img of root.querySelectorAll('.bandi .pose')) img.classList.toggle('on', img.dataset.pose === bandi)
  const b = root.querySelector('.bubble')
  b.hidden = !bubble
  if (bubble) b.textContent = bubble
}
