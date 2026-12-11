// /wildlife 与 /habitat 的轻量原生工作台：与 Vue 版 WorkbenchView 保持相同的
// 原地址、原字段、原 testid 与「确认记录」行为；确认动作经由 local-service 落原状态，
// 并由共用规则核心写同一条原登记号回执。
import {
  createEntry,
  downloadEntries,
  listEntries,
  moduleMeta,
  runAction as applyAction,
} from '@/api/local-service'
import type { EntryRow } from '@/data/types'
import { findReceiptsByRegistrationNo, type SharedCheckKey } from '@/domain/shared-check'
import { mountReceiptConsole, type ReceiptConsoleHandle } from './receipt-console'

const NAV_ITEMS: { key: string; label: string }[] = [
  { key: 'plot', label: '监测样地' },
  { key: 'quadrat', label: '植被样方' },
  { key: 'soil', label: '土壤剖面' },
  { key: 'watersample', label: '水样记录' },
  { key: 'airquality', label: '空气质量' },
  { key: 'wildlife', label: '动物观测' },
  { key: 'phenology', label: '物候记录' },
  { key: 'canopy', label: '冠层覆盖' },
  { key: 'litter', label: '凋落物' },
  { key: 'root', label: '根系采样' },
  { key: 'insect', label: '昆虫诱捕' },
  { key: 'bird', label: '鸟类调查' },
  { key: 'amphibian', label: '两栖调查' },
  { key: 'habitat', label: '栖息地评估' },
  { key: 'disturbance', label: '干扰记录' },
  { key: 'restoration', label: '恢复样地' },
  { key: 'carbon', label: '碳储量' },
  { key: 'summary', label: '年度汇总' },
]

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function mountSharedDesk(host: HTMLElement, key: SharedCheckKey): void {
  const meta = moduleMeta(key)
  const filterFields = meta.fields.slice(0, 3)
  let rows: EntryRow[] = []
  let total = 0
  let requestNumber = 0
  let consoleHandle: ReceiptConsoleHandle | null = null

  const navHtml = NAV_ITEMS.map(
    (item) =>
      `<a class="nav-item${item.key === key ? ' active' : ''}" href="/${item.key}">${esc(item.label)}</a>`,
  ).join('')

  host.innerHTML = `
  <div class="app-shell">
    <aside class="app-side">
      <h1 class="app-title">生态监测台</h1>
      <nav class="nav-list">
        <a class="nav-item" href="/">运营概览</a>
        ${navHtml}
        <a class="nav-item" href="/desk.html">查阅路线图册</a>
      </nav>
    </aside>
    <main class="app-main">
      <header class="app-head">
        <span class="head-desc">动物观测与栖息地评估共用原登记号确认回执口径 · 数据保存在本机浏览器</span>
      </header>
      <section class="page" data-module="${esc(meta.key)}">
        <header class="page-head">
          <div>
            <h2>${esc(meta.name)}</h2>
            <p class="page-desc">${esc(meta.desc)}</p>
          </div>
          <div class="page-actions">
            <button class="btn primary" data-testid="open-create" type="button">登记${esc(meta.entity)}</button>
            <button class="btn" data-testid="export" type="button">导出${esc(meta.name)}清单</button>
          </div>
        </header>

        <div class="receipt-banner" data-testid="receipt-banner" role="status" hidden>
          <strong data-testid="receipt-banner-no"></strong>
          <span data-testid="receipt-banner-text"></span>
          <button class="link" type="button" data-testid="receipt-banner-close">关闭</button>
        </div>

        <div class="stat-row" data-testid="stat-row">
          <article class="stat-card"><span class="stat-label">${esc(meta.metrics[0])}</span><strong class="stat-value" data-testid="stat-total">0</strong></article>
          <article class="stat-card"><span class="stat-label">${esc(meta.metrics[1])}</span><strong class="stat-value" data-testid="stat-pending">0</strong></article>
          <article class="stat-card"><span class="stat-label">${esc(meta.metrics[2])}</span><strong class="stat-value" data-testid="stat-confirmed">0</strong></article>
        </div>

        <p class="status-legend" data-testid="status-legend"></p>

        <form class="filter-bar" data-testid="filter-form">
          ${filterFields
            .map(
              (field) => `
            <label class="filter-item"><span>${esc(field)}</span>
              <input data-testid="filter-${esc(field)}" placeholder="按${esc(field)}检索" />
            </label>`,
            )
            .join('')}
          <button class="btn" data-testid="query" type="submit">查询</button>
          <button class="btn ghost" data-testid="reset" type="button">重置条件</button>
        </form>

        <div class="table-scroll"><table class="data-table">
          <thead>
            <tr>
              ${meta.fields.map((field) => `<th>${esc(field)}</th>`).join('')}
              <th>当前状态</th>
              <th>可执行动作</th>
            </tr>
          </thead>
          <tbody data-testid="rows-tbody"></tbody>
        </table></div>

        <div data-testid="shared-check-slot"></div>

        <div class="modal-backdrop" data-testid="create-modal" hidden>
          <form class="modal" data-testid="create-form">
            <h3>登记${esc(meta.entity)}</h3>
            ${meta.fields
              .map(
                (field) => `
            <label class="create-field"><span>${esc(field)}</span>
              <input data-testid="create-${esc(field)}" ${meta.fields.slice(0, 3).includes(field) ? 'required' : ''} />
            </label>`,
              )
              .join('')}
            <div class="page-actions">
              <button class="btn" type="button" data-testid="create-cancel">取消</button>
              <button class="btn primary" data-testid="submit-create" type="submit">确认登记</button>
            </div>
          </form>
        </div>

        <footer class="page-foot">
          <span data-testid="page-total">共 0 条${esc(meta.name)}记录 · 原地址 /${esc(meta.key)} 与原字段保持兼容</span>
          <span class="error-text" data-testid="page-error"></span>
        </footer>
      </section>
    </main>
  </div>`

  const $ = <T extends HTMLElement = HTMLElement>(testid: string): T => {
    const node = host.querySelector<T>(`[data-testid="${testid}"]`)
    if (!node) throw new Error(`工作台缺少节点 ${testid}`)
    return node
  }
  const rowsTbody = $<HTMLTableSectionElement>('rows-tbody')
  const legend = $<HTMLParagraphElement>('status-legend')
  const statTotal = $<HTMLElement>('stat-total')
  const statPending = $<HTMLElement>('stat-pending')
  const statConfirmed = $<HTMLElement>('stat-confirmed')
  const pageTotal = $<HTMLSpanElement>('page-total')
  const pageError = $<HTMLSpanElement>('page-error')
  const banner = $<HTMLDivElement>('receipt-banner')
  const bannerNo = $<HTMLElement>('receipt-banner-no')
  const bannerText = $<HTMLElement>('receipt-banner-text')
  const createModal = $<HTMLDivElement>('create-modal')
  const createForm = $<HTMLFormElement>('create-form')
  const submitCreate = $<HTMLButtonElement>('submit-create')

  function showError(message: string) {
    pageError.textContent = message
  }

  function currentFilters(): Record<string, string> {
    const filters: Record<string, string> = {}
    for (const field of filterFields) {
      filters[field] = $<HTMLInputElement>(`filter-${field}`).value
    }
    return filters
  }

  function renderRows() {
    const confirmedStatus = meta.statuses.includes('已确认') ? '已确认' : meta.statuses[meta.statuses.length - 1]
    statTotal.textContent = String(total)
    statPending.textContent = String(rows.filter((row) => row.status === meta.statuses[1]).length)
    statConfirmed.textContent = String(rows.filter((row) => String(row.status) === confirmedStatus).length)
    pageTotal.textContent = `共 ${total} 条${meta.name}记录 · 原地址 /${meta.key} 与原字段保持兼容`
    legend.innerHTML = meta.statuses
      .map((status) => `<span class="legend-item">${esc(status)}：${rows.filter((row) => String(row.status) === status).length}</span>`)
      .join('')

    if (!rows.length) {
      rowsTbody.innerHTML = `<tr><td colspan="${meta.fields.length + 2}" class="empty-state">暂无${esc(meta.name)}数据，可先登记${esc(meta.entity)}</td></tr>`
      return
    }
    rowsTbody.innerHTML = rows
      .map((row) => {
        const cells = meta.fields.map((field) => `<td>${esc(row[field] ?? '—')}</td>`).join('')
        const actions = meta.actions
          .map(
            (action) =>
              `<button class="link" type="button" data-testid="action-${Number(row.id)}-${esc(action)}">${esc(action)}</button>`,
          )
          .join('')
        return `<tr data-testid="row-${Number(row.id)}" data-status="${esc(String(row.status))}">${cells}<td>${esc(String(row.status))}</td><td class="row-actions">${actions}</td></tr>`
      })
      .join('')
  }

  async function reload() {
    const current = ++requestNumber
    showError('')
    try {
      const payload = await listEntries(meta.key, currentFilters())
      if (current !== requestNumber) return
      rows = payload.items
      total = payload.total
      renderRows()
    } catch (error) {
      if (current === requestNumber) showError(error instanceof Error ? error.message : '业务列表读取失败')
    }
  }

  function showBanner(receiptNo: string, registrationNo: string, status: string, moduleName: string) {
    bannerNo.textContent = `确认回执已生成：${receiptNo}`
    bannerText.textContent = `原登记号 ${registrationNo} · ${status}（${moduleName}）`
    banner.hidden = false
  }

  // 顶部操作
  $('open-create').addEventListener('click', () => {
    createForm.reset()
    for (const field of meta.fields) {
      $<HTMLInputElement>(`create-${field}`).value = ''
    }
    showError('')
    createModal.hidden = false
  })
  $('create-cancel').addEventListener('click', () => {
    createModal.hidden = true
  })
  $('receipt-banner-close').addEventListener('click', () => {
    banner.hidden = true
  })
  $('export').addEventListener('click', async () => {
    try {
      await downloadEntries(meta.key, currentFilters())
    } catch (error) {
      showError(error instanceof Error ? error.message : '导出失败')
    }
  })
  $('reset').addEventListener('click', () => {
    for (const field of filterFields) $<HTMLInputElement>(`filter-${field}`).value = ''
    void reload()
  })
  const filterForm = $<HTMLFormElement>('filter-form')
  filterForm.addEventListener('submit', (event) => {
    event.preventDefault()
    void reload()
  })

  // 新建登记
  createForm.addEventListener('submit', async (event) => {
    event.preventDefault()
    submitCreate.disabled = true
    try {
      const values: Record<string, string> = {}
      for (const field of meta.fields) {
        values[field] = $<HTMLInputElement>(`create-${field}`).value
      }
      const result = await createEntry(meta.key, values)
      if (!result.ok) throw new Error(result.message)
      createModal.hidden = true
      await reload()
    } catch (error) {
      showError(error instanceof Error ? error.message : '登记失败')
    } finally {
      submitCreate.disabled = false
    }
  })

  // 行内动作（事件委托，按 testid 解析行号与动作名）
  rowsTbody.addEventListener('click', async (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>('button[data-testid^="action-"]')
    if (!button) return
    const testid = button.getAttribute('data-testid') ?? ''
    const rest = testid.slice('action-'.length)
    const dash = rest.indexOf('-')
    const id = Number(rest.slice(0, dash))
    const action = rest.slice(dash + 1)
    const row = rows.find((item) => Number(item.id) === id)
    if (!row) return
    showError('')
    try {
      const result = await applyAction(meta.key, id, action)
      if (!result.ok) throw new Error(result.message)
      await reload()
      if (action === '确认记录') {
        const no = String(row['登记编号'] ?? '').trim()
        const receipts = no ? findReceiptsByRegistrationNo(no) : []
        const latest = receipts[receipts.length - 1]
        if (latest) {
          showBanner(latest.receiptNo, latest.registrationNo, latest.status, latest.moduleName)
          consoleHandle?.checkRegistration(latest.registrationNo)
        }
      }
    } catch (error) {
      showError(error instanceof Error ? error.message : '操作失败')
    }
  })

  consoleHandle = mountReceiptConsole($('shared-check-slot'), key)

  void reload()
}
