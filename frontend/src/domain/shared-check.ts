// 动物观测（wildlife）与栖息地评估（habitat）共用的核对口径：
// 一套「原登记号（登记编号）+ 确认回执」规则。
// 两个模块点击「确认记录」都走 issueConfirmReceipt 落同一份回执台账；
// 同号下一轮修订只有两种合规办理方式：当班发实际修订受理回执，或发下班复核交接（生成可领取待办）。
import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'
import {
  appendReceipt,
  loadHandoverTasks,
  loadReceipts,
  newTaskId,
  nextReceiptNo,
  nowTexts,
  saveHandoverTasks,
  upsertHandoverTask,
  type ConfirmReceipt,
  type HandoverTask,
} from '@/data/receipt-store'

export const SHARED_CHECK_KEYS = ['wildlife', 'habitat'] as const
export type SharedCheckKey = (typeof SHARED_CHECK_KEYS)[number]

export interface SharedModuleDescriptor {
  key: SharedCheckKey
  name: string
  entity: string
}

export const SHARED_MODULES: Record<SharedCheckKey, SharedModuleDescriptor> = {
  wildlife: { key: 'wildlife', name: '动物观测', entity: '动物观测' },
  habitat: { key: 'habitat', name: '栖息地评估', entity: '栖息地评估' },
}

export function isSharedCheckKey(key: string): key is SharedCheckKey {
  return (SHARED_CHECK_KEYS as readonly string[]).includes(key)
}

/** 原登记号：始终取业务记录原有的「登记编号」字段，兼容旧台账数据。 */
export function registrationNoOf(row: EntryRow): string {
  const no = String(row['登记编号'] ?? '').trim()
  if (no) return no
  // 旧数据若缺登记编号，用模块+行号补一个稳定原号，保证回执仍可核对。
  return `AUTO-${String(row.moduleKey ?? 'REC')}-${Number(row.id) || 0}`
}

/** 结论摘要：把原记录的关键核对字段压成一句不可改写的结论快照。 */
export function conclusionFor(key: string, row: EntryRow): string {
  if (key === 'habitat') {
    return [
      `评估区域：${row['评估区域'] ?? '—'}`,
      `栖息地类型：${row['栖息地类型'] ?? '—'}`,
      `质量等级：${row['质量等级'] ?? '—'}`,
    ].join('；')
  }
  return [
    `物种名称：${row['物种名称'] ?? '—'}`,
    `个体数量：${row['个体数量'] ?? '—'}`,
    `活动类型：${row['活动类型'] ?? '—'}`,
  ].join('；')
}

interface BuildReceiptInput {
  kind: ConfirmReceipt['kind']
  registrationNo: string
  moduleKey: string
  action: string
  status: string
  conclusion: string
  operator?: string
  shift?: string
  rowId?: number
  fields?: Record<string, string | number | boolean>
  revisionRound?: number
  reviewed?: boolean
  content?: string
  taskId?: string
}

function buildReceipt(input: BuildReceiptInput): ConfirmReceipt {
  const receipts = loadReceipts()
  const meta = isSharedCheckKey(input.moduleKey)
    ? SHARED_MODULES[input.moduleKey]
    : { key: input.moduleKey as SharedCheckKey, name: input.moduleKey, entity: input.moduleKey }
  const { iso, text } = nowTexts()
  const seq = receipts.length + 1
  return {
    receiptNo: nextReceiptNo(receipts),
    registrationNo: input.registrationNo,
    adoptedNo: input.registrationNo,
    moduleKey: input.moduleKey,
    moduleName: meta.name,
    entity: meta.entity,
    action: input.action,
    kind: input.kind,
    status: input.status,
    conclusion: input.conclusion,
    operator: input.operator?.trim() || '现场经办人',
    shift: input.shift?.trim() || '当班',
    rowId: input.rowId ?? 0,
    fields: input.fields ?? {},
    revisionRound: input.revisionRound,
    reviewed: input.reviewed,
    content: input.content,
    taskId: input.taskId,
    createdAt: iso,
    createdAtText: text,
    seq,
  }
}

/**
 * 动物观测 / 栖息地评估点击「确认记录」后调用：
 * 保留原行状态流转与输出字段，额外在共用回执台账落一条原确认回执。
 */
export function issueConfirmReceipt(key: string, row: EntryRow, action = '确认记录', operator?: string): ConfirmReceipt {
  const registrationNo = registrationNoOf(row)
  const receipt = buildReceipt({
    kind: 'original-confirm',
    registrationNo,
    moduleKey: key,
    action,
    status: '已确认',
    conclusion: conclusionFor(key, row),
    operator: operator ?? String(row['负责人'] ?? '现场经办人'),
    shift: '当班',
    rowId: Number(row.id) || 0,
    fields: { ...row },
  })
  return appendReceipt(receipt)
}

export function findReceiptsByRegistrationNo(registrationNo: string): ConfirmReceipt[] {
  const no = registrationNo.trim()
  if (!no) return []
  return loadReceipts()
    .filter((item) => item.registrationNo === no || item.adoptedNo === no)
    .sort((a, b) => a.seq - b.seq)
}

export function findTasksByRegistrationNo(registrationNo: string): HandoverTask[] {
  const no = registrationNo.trim()
  if (!no) return []
  return loadHandoverTasks()
    .filter((task) => task.registrationNo === no)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

/** 早先办成的原评估/原观测结论：取同号最早一条原确认回执，后续修订不改写它。 */
export function findOriginalReceipt(registrationNo: string, moduleKey?: string): ConfirmReceipt | null {
  const list = findReceiptsByRegistrationNo(registrationNo).filter((item) => item.kind === 'original-confirm')
  const scoped = moduleKey ? list.filter((item) => item.moduleKey === moduleKey) : list
  return scoped[0] ?? list[0] ?? null
}

export function findLatestAcceptance(registrationNo: string): ConfirmReceipt | null {
  const accepts = findReceiptsByRegistrationNo(registrationNo).filter((item) => item.kind === 'revision-accept')
  return accepts.length ? accepts[accepts.length - 1] : null
}

export function findOpenTask(registrationNo: string): HandoverTask | null {
  return (
    findTasksByRegistrationNo(registrationNo).find((task) => task.status === '待领取') ?? null
  )
}

export function nextRevisionRound(registrationNo: string): number {
  // 原评估/原观测算作第 1 轮；第一笔同号修订为第 2 轮，之后按已有修订轮次递增。
  const rounds = findReceiptsByRegistrationNo(registrationNo)
    .map((item) => item.revisionRound ?? 0)
    .filter((round) => round > 0)
  return rounds.length ? Math.max(...rounds) + 1 : 2
}

export interface RegistrationLookup {
  registrationNo: string
  receipts: ConfirmReceipt[]
  tasks: HandoverTask[]
  original: ConfirmReceipt | null
  acceptance: ConfirmReceipt | null
  openTask: HandoverTask | null
}

export function lookupRegistration(registrationNo: string): RegistrationLookup {
  const no = registrationNo.trim()
  // 兼容旧台账中已办确认但尚无回执的记录：核对时按原登记号并入统一回执。
  backfillOriginalReceipt(no)
  const receipts = findReceiptsByRegistrationNo(no)
  const tasks = findTasksByRegistrationNo(no)
  return {
    registrationNo: no,
    receipts,
    tasks,
    original: receipts.find((item) => item.kind === 'original-confirm') ?? null,
    acceptance: (() => {
      const accepts = receipts.filter((item) => item.kind === 'revision-accept')
      return accepts.length ? accepts[accepts.length - 1] : null
    })(),
    openTask: tasks.find((task) => task.status === '待领取') ?? null,
  }
}

function requireOriginalAssessment(registrationNo: string): ConfirmReceipt {
  const original = findOriginalReceipt(registrationNo) ?? backfillOriginalReceipt(registrationNo)
  if (!original) {
    throw new Error(`原登记号 ${registrationNo} 尚无已经办成的动物观测/栖息地评估确认，不能办理同号修订`)
  }
  return original
}

/** 在动物观测/栖息地评估旧台账里找同号且已确认的记录（兼容迁移前的已办状态）。 */
export function findConfirmedEntryByNo(registrationNo: string): { key: SharedCheckKey; row: EntryRow } | null {
  const no = registrationNo.trim()
  for (const key of SHARED_CHECK_KEYS) {
    const row = listRows(key).find(
      (item) => String(item['登记编号'] ?? '').trim() === no && String(item.status) === '已确认',
    )
    if (row) return { key, row }
  }
  return null
}

/**
 * 旧台账里已经「确认记录」但还没有共用回执的记录，按原登记号补登一条原确认回执，
 * 让既有已办状态直接并入统一回执口径；已有回执时不重复补登。
 */
export function backfillOriginalReceipt(registrationNo: string): ConfirmReceipt | null {
  const existing = findOriginalReceipt(registrationNo)
  if (existing) return existing
  const hit = findConfirmedEntryByNo(registrationNo)
  if (!hit) return null
  return issueConfirmReceipt(hit.key, hit.row, '确认记录', String(hit.row['负责人'] ?? '现场经办人'))
}

export interface RevisionRequest {
  registrationNo: string
  content: string
  reviewNote?: string
  operator?: string
  shift?: string
  round?: number
  moduleKey?: SharedCheckKey
}

/**
 * 路径一：当班直接受理同号、经独立审核的下一轮修订，发「实际修订受理回执」。
 * 已受理过同轮修订时幂等返回原回执；受理后同号不再产生可被下一班领取的复核待办。
 */
export function acceptRevisionInShift(request: RevisionRequest): ConfirmReceipt {
  const no = request.registrationNo.trim()
  if (!no) throw new Error('请填写原登记号')
  const content = request.content.trim()
  if (!content) throw new Error('请填写修订内容（含独立审核意见）')
  requireOriginalAssessment(no)

  // 同一笔已授权的同号修订只受理一次：重复提交（含双击）幂等返回原受理回执。
  const existingAccept = findLatestAcceptance(no)
  if (existingAccept && request.round === undefined) return existingAccept

  const round = request.round ?? nextRevisionRound(no)

  const receipt = buildReceipt({
    kind: 'revision-accept',
    registrationNo: no,
    moduleKey: request.moduleKey ?? findOriginalReceipt(no)?.moduleKey ?? 'wildlife',
    action: '当班受理修订',
    status: `第 ${round} 轮修订已由当班受理（实际修订受理回执）`,
    conclusion: content,
    operator: request.operator || '当班经办人',
    shift: request.shift || '当班',
    revisionRound: round,
    reviewed: true,
    content,
  })
  appendReceipt(receipt)

  // 当班已受理：关闭此前可能挂着的同号待领取交接，下一班不能再从同号取得复核待办。
  const tasks = loadHandoverTasks()
  let changed = false
  for (const task of tasks) {
    if (task.registrationNo === no && task.status === '待领取') {
      task.status = '已取消'
      changed = true
    }
  }
  if (changed) saveHandoverTasks(tasks)
  return receipt
}

export interface HandoverResult {
  receipt: ConfirmReceipt
  task: HandoverTask
}

/**
 * 路径二：把同号修订移交给下一班复核——发「下班复核交接」回执，并生成按原登记号可领取的复核待办。
 */
export function handoverRevisionToNextShift(request: RevisionRequest): HandoverResult {
  const no = request.registrationNo.trim()
  if (!no) throw new Error('请填写原登记号')
  const content = request.content.trim()
  if (!content) throw new Error('请填写修订内容（含独立审核意见）')
  requireOriginalAssessment(no)
  if (findLatestAcceptance(no)) {
    throw new Error(`原登记号 ${no} 的修订已由当班受理，不能再移交下班复核`)
  }
  const existingTask = findOpenTask(no)
  if (existingTask) {
    const receipt = findReceiptsByRegistrationNo(no).find((item) => item.taskId === existingTask.taskId)
    if (receipt) return { receipt, task: existingTask }
  }

  const round = request.round ?? nextRevisionRound(no)
  const task: HandoverTask = {
    taskId: newTaskId(),
    registrationNo: no,
    receiptNo: '',
    moduleKey: request.moduleKey ?? findOriginalReceipt(no)?.moduleKey ?? 'habitat',
    moduleName: SHARED_MODULES[request.moduleKey ?? 'habitat'].name,
    revisionSummary: content,
    reviewNote: request.reviewNote?.trim() || '已经独立审核',
    round,
    status: '待领取',
    fromShift: request.shift || '当班',
    claimer: '',
    claimedAt: null,
    returnContent: '',
    returnedAt: null,
    createdAt: nowTexts().iso,
    createdAtText: nowTexts().text,
  }
  upsertHandoverTask(task)

  const receipt = buildReceipt({
    kind: 'handover',
    registrationNo: no,
    moduleKey: task.moduleKey,
    action: '移交下班复核',
    status: `第 ${round} 轮修订已交接下一班复核（待领取）`,
    conclusion: content,
    operator: request.operator || '当班经办人',
    shift: task.fromShift,
    revisionRound: round,
    reviewed: true,
    content,
    taskId: task.taskId,
  })
  appendReceipt(receipt)
  task.receiptNo = receipt.receiptNo
  upsertHandoverTask(task)
  return { receipt, task }
}

/** 下一班评估员凭原登记号实际领取复核待办。当班已受理时明确拒绝。 */
export function claimHandoverByRegistrationNo(registrationNo: string, claimer = '下一班评估员'): HandoverTask {
  const no = registrationNo.trim()
  if (!no) throw new Error('请填写原登记号')
  if (findLatestAcceptance(no)) {
    throw new Error(`原登记号 ${no} 的修订已由当班受理，下一班不能再从同号取得复核待办`)
  }
  const task = findOpenTask(no)
  if (!task) {
    const claimed = findTasksByRegistrationNo(no).find((item) => item.status === '已领取' || item.status === '已回交')
    if (claimed) throw new Error(`原登记号 ${no} 的复核待办已被领取，可直接回交内容后续办`)
    throw new Error(`原登记号 ${no} 没有可领取的下班复核待办`)
  }
  task.status = '已领取'
  task.claimer = claimer.trim() || '下一班评估员'
  task.claimedAt = nowTexts().iso
  upsertHandoverTask(task)
  return task
}

export interface ReturnResult {
  task: HandoverTask
  receipt: ConfirmReceipt
}

/** 下一班领取后回交复核内容，生成续办回执，链路继续。 */
export function returnHandoverContent(
  registrationNoOrTaskId: string,
  content: string,
  operator = '下一班评估员',
): ReturnResult {
  const key = registrationNoOrTaskId.trim()
  const text = content.trim()
  if (!text) throw new Error('请填写回交内容')
  const tasks = loadHandoverTasks()
  const task =
    tasks.find((item) => item.taskId === key) ??
    tasks
      .filter((item) => item.registrationNo === key && item.status === '已领取')
      .sort((a, b) => b.claimedAt?.localeCompare(a.claimedAt ?? '') ?? 0)[0] ??
    tasks.find((item) => item.registrationNo === key && item.status === '待领取')

  if (!task) throw new Error(`没有找到原登记号 ${key} 的复核任务`)
  if (task.status === '待领取') {
    // 允许「领取并回交」一步完成，但仍记录领取人与时间。
    task.status = '已领取'
    task.claimer = operator.trim() || '下一班评估员'
    task.claimedAt = nowTexts().iso
  }
  if (task.status === '已回交') {
    const existing = findReceiptsByRegistrationNo(task.registrationNo).find((item) => item.taskId === task.taskId && item.kind === 'handover-return')
    if (existing) return { task, receipt: existing }
  }
  task.status = '已回交'
  task.returnContent = text
  task.returnedAt = nowTexts().iso
  if (!task.claimer) task.claimer = operator.trim() || '下一班评估员'
  upsertHandoverTask(task)

  const receipt = buildReceipt({
    kind: 'handover-return',
    registrationNo: task.registrationNo,
    moduleKey: task.moduleKey,
    action: '回交续办',
    status: '下一班已回交复核内容，转入后续办理',
    conclusion: text,
    operator: task.claimer || operator,
    shift: '下班',
    revisionRound: task.round,
    content: text,
    taskId: task.taskId,
  })
  appendReceipt(receipt)
  return { task, receipt }
}
