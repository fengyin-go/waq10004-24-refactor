// 动物观测与栖息地评估共用的「原登记号 + 确认回执」台账。
// 两个模块、两个办理窗口都读写同一份回执台账：以原登记号（记录里的「登记编号」）为主键关联。
// 数据保存在浏览器 localStorage（eco-monitor:confirm-receipts / eco-monitor:revision-tasks），
// 每个页面每次操作都直接读最新存储，保证两个页面/标签页之间不使用过期缓存。

export type ReceiptKind =
  | 'original-confirm' // 原记录点击「确认记录」生成的原确认回执
  | 'revision-accept' // 当班受理同号下一轮修订，发实际修订受理回执
  | 'handover' // 移交下班复核，发下班复核交接回执并生成复核待办
  | 'handover-return' // 下一班领取并回交内容后的续办回执

export interface ConfirmReceipt {
  /** 回执编号（同一台账内唯一、递增可读） */
  receiptNo: string
  /** 原登记号：跨模块核对主键，取业务记录的「登记编号」 */
  registrationNo: string
  /** 实际采用编号：回执实际落账时采用的登记号，默认与原登记号一致 */
  adoptedNo: string
  moduleKey: string
  moduleName: string
  entity: string
  /** 触发回执的动作，如「确认记录」「当班受理修订」「移交下班复核」 */
  action: string
  kind: ReceiptKind
  /** 回执上的状态文案 */
  status: string
  /** 结论摘要：原评估结论 / 修订内容 / 回交内容的快照，生成后不改写 */
  conclusion: string
  operator: string
  shift: string
  rowId: number
  /** 原记录全部字段的兼容快照，动物观测原输出字段保持不变 */
  fields: Record<string, string | number | boolean>
  revisionRound?: number
  reviewed?: boolean
  content?: string
  taskId?: string
  createdAt: string
  createdAtText: string
  seq: number
}

export type HandoverTaskStatus = '待领取' | '已领取' | '已回交' | '已取消'

export interface HandoverTask {
  taskId: string
  /** 原登记号：下一班凭它领取任务 */
  registrationNo: string
  /** 交接回执编号 */
  receiptNo: string
  moduleKey: string
  moduleName: string
  /** 修订摘要 / 经过独立审核的修订内容 */
  revisionSummary: string
  reviewNote: string
  round: number
  status: HandoverTaskStatus
  fromShift: string
  claimer: string
  claimedAt: string | null
  returnContent: string
  returnedAt: string | null
  createdAt: string
  createdAtText: string
}

const RECEIPT_STORAGE_KEY = 'eco-monitor:confirm-receipts'
const TASK_STORAGE_KEY = 'eco-monitor:revision-tasks'

// Node（vitest node 环境）下没有 localStorage，用内存台账兜底。
let memoryReceipts: ConfirmReceipt[] | null = null
let memoryTasks: HandoverTask[] | null = null

function storage(): Storage | null {
  if (typeof window === 'undefined' || !window.localStorage) return null
  return window.localStorage
}

function readJson<T>(key: string, memory: T[] | null): T[] {
  const store = storage()
  if (!store) return memory ?? []
  const raw = store.getItem(key)
  if (!raw) return memory ?? []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as T[]) : []
  } catch {
    return []
  }
}

function writeJson<T>(key: string, value: T[], memorySetter: (next: T[]) => void): void {
  memorySetter(value)
  const store = storage()
  if (store) {
    store.setItem(key, JSON.stringify(value))
  }
}

export function loadReceipts(): ConfirmReceipt[] {
  return readJson<ConfirmReceipt>(RECEIPT_STORAGE_KEY, memoryReceipts)
}

export function saveReceipts(receipts: ConfirmReceipt[]): void {
  writeJson(RECEIPT_STORAGE_KEY, receipts, (next) => {
    memoryReceipts = next
  })
}

export function loadHandoverTasks(): HandoverTask[] {
  return readJson<HandoverTask>(TASK_STORAGE_KEY, memoryTasks)
}

export function saveHandoverTasks(tasks: HandoverTask[]): void {
  writeJson(TASK_STORAGE_KEY, tasks, (next) => {
    memoryTasks = next
  })
}

export function appendReceipt(receipt: ConfirmReceipt): ConfirmReceipt {
  const receipts = loadReceipts()
  receipts.push(receipt)
  saveReceipts(receipts)
  return receipt
}

export function upsertHandoverTask(task: HandoverTask): HandoverTask {
  const tasks = loadHandoverTasks()
  const index = tasks.findIndex((item) => item.taskId === task.taskId)
  if (index >= 0) tasks[index] = task
  else tasks.push(task)
  saveHandoverTasks(tasks)
  return task
}

export function resetReceiptLedger(): void {
  memoryReceipts = []
  memoryTasks = []
  const store = storage()
  if (store) {
    store.removeItem(RECEIPT_STORAGE_KEY)
    store.removeItem(TASK_STORAGE_KEY)
  }
}

export function nowTexts(): { iso: string; text: string; day: string } {
  const date = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  const iso = date.toISOString()
  const text = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  const day = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
  return { iso, text, day }
}

/** 生成可读回执编号：RC-YYYYMMDD-当日序号（序号按台账总条数递增，避免同秒冲突）。 */
export function nextReceiptNo(receipts: ConfirmReceipt[]): string {
  const { day } = nowTexts()
  const todayCount = receipts.filter((item) => item.receiptNo.includes(`RC-${day}-`)).length
  return `RC-${day}-${String(todayCount + 1).padStart(4, '0')}`
}

export function newTaskId(): string {
  const { iso } = nowTexts()
  const rand = Math.random().toString(36).slice(2, 8)
  return `RW-${iso.slice(0, 10).replace(/-/g, '')}-${rand}`.toUpperCase()
}
