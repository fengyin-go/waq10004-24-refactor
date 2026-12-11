import './styles/global.css'

// 重构后，动物观测（/wildlife）与栖息地评估（/habitat）共用一套原登记号回执口径，
// 并由轻量核对台入口承载；其余地址继续走完整的 Vue Router 工作台。
const SHARED_DESK_PATHS = new Set(['/wildlife', '/habitat'])

function currentPath(): string {
  const path = window.location.pathname
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path
}

if (SHARED_DESK_PATHS.has(currentPath())) {
  void import('@/entry/shared-desk-entry')
} else {
  void import('@/entry/app-entry').then((module) => module.mountApp())
}
