import { createApp } from 'vue'

import App from '@/App.vue'
import router from '@/router'

/** 全量工作台入口：运营概览与全部 17 个模块仍走 vue-router 原地址与原页面。 */
export function mountApp(): void {
  const host = document.querySelector('#app')
  if (!host) throw new Error('缺少 #app 挂载节点')
  createApp(App).use(router).mount(host)
}
