// 轻量原生回执核对台：供 /wildlife、/habitat 的无 Vue 入口使用。
// 与 Vue 版 SharedCheckPanel 共用 @/domain/shared-check 同一套原登记号回执规则与台账。
import { loadHandoverTasks, type HandoverTask } from '@/data/receipt-store'
import {
  acceptRevisionInShift,
  claimHandoverByRegistrationNo,
  handoverRevisionToNextShift,
  lookupRegistration,
  returnHandoverContent,
  type RegistrationLookup,
  type SharedCheckKey,
} from '@/domain/shared-check'

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function kindTagClass(kind: string): string {
  if (kind === 'revision-accept') return 'tag-accept'
  if (kind === 'handover') return 'tag-handover'
  if (kind === 'handover-return') return 'tag-ok'
  return 'tag-original'
}

function taskStatusClass(status: string): string {
  if (status === '待领取') return 'tag-handover'
  if (status === '已领取') return 'tag-accept'
  if (status === '已回交') return 'tag-ok'
  return 'tag-muted'
}

export interface ReceiptConsoleHandle {
  checkRegistration: (no: string) => void
  refreshTasks: () => void
}

export function mountReceiptConsole(container: HTMLElement, moduleKey?: SharedCheckKey): ReceiptConsoleHandle {
  let lookup: RegistrationLookup | null = null
  let lookupNo = ''
  let claimer = '下一班评估员'

  container.innerHTML = `
  <section class="shared-check" data-testid="shared-check-panel" data-module="${esc(moduleKey ?? 'shared')}">
    <div class="check-card" data-testid="receipt-lookup-card">
      <h3>原登记号核对 · 确认回执</h3>
      <p class="check-hint">动物观测与栖息地评估共用一套原登记号回执：输入记录里的「登记编号」，可查早先办成的原结论与实际采用编号，以及同号修订的受理/交接记录。</p>
      <form class="check-form" data-testid="receipt-lookup-form">
        <input class="check-input" data-testid="receipt-lookup-input" placeholder="输入原登记号，如 WILD-0001 / HABI-0001" aria-label="原登记号" />
        <button class="btn primary" type="submit" data-testid="receipt-lookup-btn">核对回执</button>
      </form>
      <div data-testid="receipt-lookup-message-slot"></div>
      <div class="lookup-result" data-testid="receipt-result-slot"></div>
    </div>

    <div class="check-card" data-testid="revision-card">
      <h3>同号下一轮修订办理</h3>
      <p class="check-hint">旧评估已办成且现场已授权同号独立办一笔修订；修订已经独立审核。动物观测页面可办理后，经办人用同一原登记号提交，可选择当班发实际修订受理回执，或移交下班复核。</p>
      <div class="revision-grid">
        <label class="check-field"><span>原登记号</span>
          <input data-testid="revision-no-input" placeholder="与原评估/观测一致的登记编号" />
        </label>
        <label class="check-field"><span>经办人</span>
          <input data-testid="revision-operator-input" placeholder="当班经办人（可留空）" />
        </label>
        <label class="check-field check-field-wide"><span>修订内容（含独立审核意见）</span>
          <textarea rows="3" data-testid="revision-content-input" placeholder="填写经过独立审核的修订内容"></textarea>
        </label>
        <label class="check-check"><input type="checkbox" data-testid="revision-reviewed-check" checked /><span>该修订已经独立审核</span></label>
      </div>
      <div class="check-actions">
        <button class="btn primary" type="button" data-testid="revision-accept-btn">当班受理修订（发实际回执）</button>
        <button class="btn" type="button" data-testid="revision-handover-btn">移交下班复核（生成待办）</button>
      </div>
      <p class="check-message" data-testid="revision-message-slot"></p>
    </div>

    <div class="check-card" data-testid="handover-card">
      <h3>下班复核交接 · 待办领取与回交</h3>
      <p class="check-hint">下一班评估员凭原登记号领取复核待办，回交内容后继续办理；当前班已受理的同号修订不再产生可领取待办。</p>
      <form class="check-form" data-testid="handover-claim-form">
        <input class="check-input" data-testid="handover-claim-input" placeholder="下一班输入原登记号领任务" aria-label="领取复核待办的原登记号" />
        <input class="check-input claimer-input" data-testid="handover-claimer-input" value="${esc(claimer)}" aria-label="领取人" />
        <button class="btn primary" type="submit" data-testid="handover-claim-btn">领取复核待办</button>
      </form>
      <p class="check-message" data-testid="handover-claim-message-slot"></p>
      <table class="data-table" data-testid="handover-task-table">
        <thead><tr><th>任务号</th><th>原登记号</th><th>修订内容</th><th>轮次</th><th>状态</th><th>领取人</th><th>回交内容 / 操作</th></tr></thead>
        <tbody data-testid="handover-task-tbody"></tbody>
      </table>
    </div>
  </section>`

  const $ = <T extends HTMLElement = HTMLElement>(testid: string): T => {
    const node = container.querySelector<T>(`[data-testid="${testid}"]`)
    if (!node) throw new Error(`回执台缺少节点 ${testid}`)
    return node
  }
  const lookupInput = $<HTMLInputElement>('receipt-lookup-input')
  const lookupMessageSlot = $('receipt-lookup-message-slot')
  const resultSlot = $('receipt-result-slot')
  const revNo = $<HTMLInputElement>('revision-no-input')
  const revOperator = $<HTMLInputElement>('revision-operator-input')
  const revContent = $<HTMLTextAreaElement>('revision-content-input')
  const revReviewed = $<HTMLInputElement>('revision-reviewed-check')
  const revMessageSlot = $<HTMLParagraphElement>('revision-message-slot')
  const claimInput = $<HTMLInputElement>('handover-claim-input')
  const claimerInput = $<HTMLInputElement>('handover-claimer-input')
  const claimMessageSlot = $<HTMLParagraphElement>('handover-claim-message-slot')
  const taskTbody = $<HTMLTableSectionElement>('handover-task-tbody')

  function setMessage(slot: HTMLElement, ok: boolean, text: string, testid: string) {
    slot.className = `check-message ${ok ? 'ok-text' : 'error-text'}`
    slot.setAttribute('data-testid', testid)
    slot.textContent = text
  }

  function renderLookup() {
    if (!lookup) {
      resultSlot.innerHTML = ''
      return
    }
    const data = lookup
    if (!data.receipts.length) {
      resultSlot.innerHTML = `<div class="empty-state" data-testid="receipt-empty">未查到原登记号「${esc(data.registrationNo)}」的确认回执</div>`
      return
    }
    const originalBlock = data.original
      ? `<span class="tag tag-ok">${esc(data.original.moduleName)} · ${esc(data.original.status)}</span>${esc(data.original.conclusion)}<span class="receipt-no">回执 ${esc(data.original.receiptNo)}（${esc(data.original.createdAtText)}）</span>`
      : '<span>暂无原确认回执</span>'
    const acceptanceBlock = data.acceptance
      ? `<span class="tag tag-accept">第 ${esc(data.acceptance.revisionRound ?? '')} 轮修订已受理</span>回执 ${esc(data.acceptance.receiptNo)}`
      : ''
    const openTaskBlock = data.openTask
      ? `<span class="tag tag-handover">待领取</span>任务 ${esc(data.openTask.taskId)}`
      : ''
    const rows = data.receipts
      .map(
        (item) => `
        <tr data-testid="receipt-item-${esc(item.receiptNo)}">
          <td class="receipt-no">${esc(item.receiptNo)}</td>
          <td>${esc(item.moduleName)}</td>
          <td>${esc(item.action)}</td>
          <td><span class="tag ${kindTagClass(item.kind)}">${esc(item.status)}</span></td>
          <td class="conclusion-cell">${esc(item.conclusion)}</td>
          <td>${esc(item.operator)}／${esc(item.shift)}</td>
          <td class="nowrap">${esc(item.createdAtText)}</td>
        </tr>`,
      )
      .join('')
    resultSlot.innerHTML = `
      <div data-testid="receipt-result">
        <dl class="receipt-summary">
          <div><dt>原登记号</dt><dd data-testid="lookup-reg-no">${esc(data.registrationNo)}</dd></div>
          <div><dt>实际采用编号</dt><dd data-testid="lookup-adopted-no">${esc(data.receipts[0].adoptedNo)}</dd></div>
          <div><dt>早先办成的原结论</dt><dd data-testid="lookup-original-conclusion">${originalBlock}</dd></div>
          ${data.acceptance ? `<div><dt>当班受理</dt><dd data-testid="lookup-acceptance">${acceptanceBlock}</dd></div>` : ''}
          ${data.openTask ? `<div><dt>下班复核待办</dt><dd data-testid="lookup-open-task">${openTaskBlock}</dd></div>` : ''}
        </dl>
        <table class="data-table receipt-timeline-table" data-testid="receipt-timeline">
          <thead><tr><th>回执编号</th><th>来源台账</th><th>动作</th><th>状态</th><th>结论/内容</th><th>经办/班次</th><th>时间</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`
  }

  function doLookup(noOverride?: string) {
    const no = (noOverride ?? lookupInput.value).trim()
    lookupMessageSlot.innerHTML = ''
    lookupMessageSlot.removeAttribute('data-testid')
    if (!no) {
      lookup = null
      renderLookup()
      lookupMessageSlot.className = 'error-text'
      lookupMessageSlot.setAttribute('data-testid', 'receipt-lookup-error')
      lookupMessageSlot.textContent = '请输入原登记号'
      return
    }
    lookupNo = no
    lookupInput.value = no
    lookup = lookupRegistration(no)
    renderLookup()
  }

  function taskCell(task: HandoverTask): string {
    if (task.status === '待领取') {
      return `<button class="link" type="button" data-testid="handover-task-claim-${esc(task.taskId)}">领取任务</button>`
    }
    if (task.status === '已领取') {
      return `<textarea rows="2" class="return-input" data-testid="handover-return-input-${esc(task.taskId)}" placeholder="填写复核回交内容"></textarea>
        <button class="btn primary small" type="button" data-testid="handover-task-return-${esc(task.taskId)}">回交续办</button>`
    }
    if (task.status === '已回交') {
      return `<span class="ok-text" data-testid="task-return-content">${esc(task.returnContent)}</span>`
    }
    return '<span class="muted">已取消（当班已受理）</span>'
  }

  function renderTasks() {
    const tasks = loadHandoverTasks()
    if (!tasks.length) {
      taskTbody.innerHTML = `<tr><td colspan="7" class="empty-state">暂无下班复核交接任务</td></tr>`
      return
    }
    taskTbody.innerHTML = tasks
      .map(
        (task) => `
        <tr data-testid="handover-task-${esc(task.taskId)}" data-status="${esc(task.status)}">
          <td class="receipt-no">${esc(task.taskId)}</td>
          <td data-testid="task-reg-no">${esc(task.registrationNo)}</td>
          <td class="conclusion-cell">${esc(task.revisionSummary)}</td>
          <td>第 ${esc(task.round)} 轮</td>
          <td><span class="tag ${taskStatusClass(task.status)}">${esc(task.status)}</span></td>
          <td>${esc(task.claimer || '—')}</td>
          <td class="handover-return-cell">${taskCell(task)}</td>
        </tr>`,
      )
      .join('')
  }

  function refreshAll() {
    renderTasks()
    if (lookupNo) {
      lookup = lookupRegistration(lookupNo)
      renderLookup()
    }
  }

  container.querySelector<HTMLFormElement>('[data-testid="receipt-lookup-form"]')?.addEventListener('submit', (event) => {
    event.preventDefault()
    doLookup()
  })

  container.querySelector('[data-testid="revision-accept-btn"]')?.addEventListener('click', () => {
    revMessageSlot.textContent = ''
    try {
      if (!revReviewed.checked) throw new Error('修订需经过独立审核后才能当班受理')
      const receipt = acceptRevisionInShift({
        registrationNo: revNo.value,
        content: revContent.value,
        operator: revOperator.value,
        moduleKey,
      })
      setMessage(
        revMessageSlot,
        true,
        `已发实际修订受理回执 ${receipt.receiptNo}，原登记号 ${receipt.registrationNo} 的第 ${receipt.revisionRound} 轮修订当班受理完成`,
        'revision-message',
      )
      doLookup(receipt.registrationNo)
      renderTasks()
    } catch (error) {
      setMessage(revMessageSlot, false, error instanceof Error ? error.message : '修订受理失败', 'revision-message')
    }
  })

  container.querySelector('[data-testid="revision-handover-btn"]')?.addEventListener('click', () => {
    revMessageSlot.textContent = ''
    try {
      if (!revReviewed.checked) throw new Error('修订需经过独立审核后才能移交复核')
      const result = handoverRevisionToNextShift({
        registrationNo: revNo.value,
        content: revContent.value,
        operator: revOperator.value,
        moduleKey,
      })
      setMessage(
        revMessageSlot,
        true,
        `已发下班复核交接回执 ${result.receipt.receiptNo}，待办任务 ${result.task.taskId} 已按原登记号 ${result.task.registrationNo} 挂牌，下一班可凭号领取`,
        'revision-message',
      )
      claimInput.value = result.task.registrationNo
      doLookup(result.task.registrationNo)
      renderTasks()
    } catch (error) {
      setMessage(revMessageSlot, false, error instanceof Error ? error.message : '移交失败', 'revision-message')
    }
  })

  container.querySelector<HTMLFormElement>('[data-testid="handover-claim-form"]')?.addEventListener('submit', (event) => {
    event.preventDefault()
    claimer = claimerInput.value.trim() || '下一班评估员'
    claimMessageSlot.textContent = ''
    try {
      const task = claimHandoverByRegistrationNo(claimInput.value, claimer)
      setMessage(
        claimMessageSlot,
        true,
        `已领取任务 ${task.taskId}（原登记号 ${task.registrationNo}），请填写回交内容后续办`,
        'handover-claim-message',
      )
      renderTasks()
      doLookup(task.registrationNo)
    } catch (error) {
      setMessage(claimMessageSlot, false, error instanceof Error ? error.message : '领取失败', 'handover-claim-message')
      renderTasks()
    }
  })

  taskTbody.addEventListener('click', (event) => {
    const target = event.target as HTMLElement
    const claimBtn = target.closest<HTMLElement>('[data-testid^="handover-task-claim-"]')
    const returnBtn = target.closest<HTMLElement>('[data-testid^="handover-task-return-"]')
    if (claimBtn) {
      const taskId = claimBtn.getAttribute('data-testid')?.slice('handover-task-claim-'.length) ?? ''
      const tasks = loadHandoverTasks()
      const task = tasks.find((item) => item.taskId === taskId)
      if (!task) return
      try {
        claimer = claimerInput.value.trim() || '下一班评估员'
        const updated = claimHandoverByRegistrationNo(task.registrationNo, claimer)
        setMessage(claimMessageSlot, true, `已领取任务 ${updated.taskId}，请填写回交内容`, 'handover-claim-message')
        renderTasks()
      } catch (error) {
        setMessage(claimMessageSlot, false, error instanceof Error ? error.message : '领取失败', 'handover-claim-message')
        renderTasks()
      }
    } else if (returnBtn) {
      const taskId = returnBtn.getAttribute('data-testid')?.slice('handover-task-return-'.length) ?? ''
      const input = container.querySelector<HTMLTextAreaElement>(`[data-testid="handover-return-input-${taskId}"]`)
      try {
        const result = returnHandoverContent(taskId, input?.value ?? '', claimerInput.value.trim() || '下一班评估员')
        setMessage(
          claimMessageSlot,
          true,
          `回交完成，续办回执 ${result.receipt.receiptNo}`,
          'handover-claim-message',
        )
        renderTasks()
        doLookup(result.task.registrationNo)
      } catch (error) {
        setMessage(claimMessageSlot, false, error instanceof Error ? error.message : '回交失败', 'handover-claim-message')
      }
    }
  })

  renderTasks()

  return {
    checkRegistration(no: string) {
      doLookup(no)
    },
    refreshTasks: renderTasks,
  }
}
