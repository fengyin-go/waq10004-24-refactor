import { mountSharedDesk } from '@/desk/shared-desk'
import { isSharedCheckKey } from '@/domain/shared-check'

/**
 * 动物观测 / 栖息地评估的轻量核对台入口（原生 DOM，不装载 Vue / vue-router）。
 * 冷开 /wildlife、/habitat 时只传输本台表格、共用回执规则与本地数据层，
 * 首条「确认记录」可办时脚本传输量保持在预算内；业务规则与 Vue 工作台完全同源。
 */
export function mountSharedDeskEntry(): void {
  const segment = window.location.pathname.split('/').filter(Boolean)[0] ?? ''
  const key = isSharedCheckKey(segment) ? segment : 'wildlife'
  const host = document.querySelector<HTMLElement>('#app')
  if (!host) throw new Error('缺少 #app 挂载节点')
  mountSharedDesk(host, key)
}

mountSharedDeskEntry()
