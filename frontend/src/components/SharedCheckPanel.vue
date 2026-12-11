<template>
  <section class="shared-check" data-testid="shared-check-panel" :data-module="moduleKey ?? 'shared'">
    <div class="check-card" data-testid="receipt-lookup-card">
      <h3>原登记号核对 · 确认回执</h3>
      <p class="check-hint">
        动物观测与栖息地评估共用一套原登记号回执：输入记录里的「登记编号」，可查早先办成的原结论与实际采用编号，以及同号修订的受理/交接记录。
      </p>
      <form class="check-form" @submit.prevent="doLookup">
        <input
          v-model="lookupNo"
          class="check-input"
          data-testid="receipt-lookup-input"
          placeholder="输入原登记号，如 WILD-0001 / HABI-0001"
          aria-label="原登记号"
        />
        <button class="btn primary" type="submit" data-testid="receipt-lookup-btn">核对回执</button>
      </form>

      <div v-if="lookupError" class="error-text" data-testid="receipt-lookup-error">{{ lookupError }}</div>

      <div v-if="lookup" class="lookup-result" data-testid="receipt-result">
        <div v-if="!lookup.receipts.length" class="empty-state" data-testid="receipt-empty">
          未查到原登记号「{{ lookup.registrationNo }}」的确认回执
        </div>
        <template v-else>
          <dl class="receipt-summary">
            <div><dt>原登记号</dt><dd data-testid="lookup-reg-no">{{ lookup.registrationNo }}</dd></div>
            <div><dt>实际采用编号</dt><dd data-testid="lookup-adopted-no">{{ lookup.receipts[0].adoptedNo }}</dd></div>
            <div>
              <dt>早先办成的原结论</dt>
              <dd data-testid="lookup-original-conclusion">
                <template v-if="lookup.original">
                  <span class="tag tag-ok">{{ lookup.original.moduleName }} · {{ lookup.original.status }}</span>
                  {{ lookup.original.conclusion }}
                  <span class="receipt-no">回执 {{ lookup.original.receiptNo }}（{{ lookup.original.createdAtText }}）</span>
                </template>
                <span v-else>暂无原确认回执</span>
              </dd>
            </div>
            <div v-if="lookup.acceptance">
              <dt>当班受理</dt>
              <dd data-testid="lookup-acceptance">
                <span class="tag tag-accept">第 {{ lookup.acceptance.revisionRound }} 轮修订已受理</span>
                回执 {{ lookup.acceptance.receiptNo }}
              </dd>
            </div>
            <div v-if="lookup.openTask">
              <dt>下班复核待办</dt>
              <dd data-testid="lookup-open-task">
                <span class="tag tag-handover">待领取</span>任务 {{ lookup.openTask.taskId }}
              </dd>
            </div>
          </dl>

          <table class="data-table receipt-timeline-table" data-testid="receipt-timeline">
            <thead>
              <tr><th>回执编号</th><th>来源台账</th><th>动作</th><th>状态</th><th>结论/内容</th><th>经办/班次</th><th>时间</th></tr>
            </thead>
            <tbody>
              <tr v-for="item in lookup.receipts" :key="item.receiptNo" :data-testid="`receipt-item-${item.receiptNo}`">
                <td class="receipt-no">{{ item.receiptNo }}</td>
                <td>{{ item.moduleName }}</td>
                <td>{{ item.action }}</td>
                <td><span class="tag" :class="kindTagClass(item.kind)">{{ item.status }}</span></td>
                <td class="conclusion-cell">{{ item.conclusion }}</td>
                <td>{{ item.operator }}／{{ item.shift }}</td>
                <td class="nowrap">{{ item.createdAtText }}</td>
              </tr>
            </tbody>
          </table>
        </template>
      </div>
    </div>

    <div class="check-card" data-testid="revision-card">
      <h3>同号下一轮修订办理</h3>
      <p class="check-hint">
        旧评估已办成且现场已授权同号独立办一笔修订；修订已经独立审核。动物观测页面可办理后，经办人用同一原登记号提交，可选择当班发实际修订受理回执，或移交下班复核。
      </p>
      <div class="revision-grid">
        <label class="check-field">
          <span>原登记号</span>
          <input v-model="revNo" data-testid="revision-no-input" placeholder="与原评估/观测一致的登记编号" />
        </label>
        <label class="check-field">
          <span>经办人</span>
          <input v-model="revOperator" data-testid="revision-operator-input" placeholder="当班经办人（可留空）" />
        </label>
        <label class="check-field check-field-wide">
          <span>修订内容（含独立审核意见）</span>
          <textarea v-model="revContent" rows="3" data-testid="revision-content-input" placeholder="填写经过独立审核的修订内容"></textarea>
        </label>
        <label class="check-check">
          <input v-model="revReviewed" type="checkbox" data-testid="revision-reviewed-check" />
          <span>该修订已经独立审核</span>
        </label>
      </div>
      <div class="check-actions">
        <button class="btn primary" type="button" data-testid="revision-accept-btn" :disabled="revBusy !== ''" @click="submitAccept">
          {{ revBusy === 'accept' ? '办理中…' : '当班受理修订（发实际回执）' }}
        </button>
        <button class="btn" type="button" data-testid="revision-handover-btn" :disabled="revBusy !== ''" @click="submitHandover">
          {{ revBusy === 'handover' ? '交接中…' : '移交下班复核（生成待办）' }}
        </button>
      </div>
      <p v-if="revMessage" class="check-message" :class="revMessage.ok ? 'ok-text' : 'error-text'" data-testid="revision-message">
        {{ revMessage.text }}
      </p>
    </div>

    <div class="check-card" data-testid="handover-card">
      <h3>下班复核交接 · 待办领取与回交</h3>
      <p class="check-hint">下一班评估员凭原登记号领取复核待办，回交内容后继续办理；当前班已受理的同号修订不再产生可领取待办。</p>
      <form class="check-form" @submit.prevent="claimByNo">
        <input v-model="claimNo" class="check-input" data-testid="handover-claim-input" placeholder="下一班输入原登记号领任务" aria-label="领取复核待办的原登记号" />
        <input v-model="claimerName" class="check-input claimer-input" data-testid="handover-claimer-input" placeholder="下一班评估员姓名" aria-label="领取人" />
        <button class="btn primary" type="submit" data-testid="handover-claim-btn">领取复核待办</button>
      </form>
      <p v-if="claimMessage" class="check-message" :class="claimMessage.ok ? 'ok-text' : 'error-text'" data-testid="handover-claim-message">{{ claimMessage.text }}</p>

      <table class="data-table" data-testid="handover-task-table">
        <thead>
          <tr><th>任务号</th><th>原登记号</th><th>修订内容</th><th>轮次</th><th>状态</th><th>领取人</th><th>回交内容 / 操作</th></tr>
        </thead>
        <tbody>
          <tr v-for="task in tasks" :key="task.taskId" :data-testid="`handover-task-${task.taskId}`" :data-status="task.status">
            <td class="receipt-no">{{ task.taskId }}</td>
            <td data-testid="task-reg-no">{{ task.registrationNo }}</td>
            <td class="conclusion-cell">{{ task.revisionSummary }}</td>
            <td>第 {{ task.round }} 轮</td>
            <td><span class="tag" :class="taskStatusClass(task.status)">{{ task.status }}</span></td>
            <td>{{ task.claimer || '—' }}</td>
            <td class="handover-return-cell">
              <template v-if="task.status === '待领取'">
                <button class="link" type="button" :data-testid="`handover-task-claim-${task.taskId}`" @click="claimTask(task)">领取任务</button>
              </template>
              <template v-else-if="task.status === '已领取'">
                <textarea
                  v-model="returnContents[task.taskId]"
                  rows="2"
                  class="return-input"
                  :data-testid="`handover-return-input-${task.taskId}`"
                  placeholder="填写复核回交内容"
                ></textarea>
                <button class="btn primary small" type="button" :data-testid="`handover-task-return-${task.taskId}`" @click="submitReturn(task)">回交续办</button>
              </template>
              <template v-else-if="task.status === '已回交'">
                <span class="ok-text" data-testid="task-return-content">{{ task.returnContent }}</span>
              </template>
              <template v-else>
                <span class="muted">已取消（当班已受理）</span>
              </template>
            </td>
          </tr>
          <tr v-if="!tasks.length">
            <td colspan="7" class="empty-state">暂无下班复核交接任务</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'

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

const props = defineProps<{ moduleKey?: string }>()

const lookupNo = ref('')
const lookup = ref<RegistrationLookup | null>(null)
const lookupError = ref('')

const revNo = ref('')
const revContent = ref('')
const revReviewNote = ref('')
const revReviewed = ref(true)
const revOperator = ref('')
const revBusy = ref<'' | 'accept' | 'handover'>('')
const revMessage = ref<{ ok: boolean; text: string } | null>(null)

const claimNo = ref('')
const claimerName = ref('下一班评估员')
const claimMessage = ref<{ ok: boolean; text: string } | null>(null)

const tasks = ref<HandoverTask[]>([])
const returnContents = reactive<Record<string, string>>({})

function refreshTasks() {
  tasks.value = loadHandoverTasks()
}

function doLookup() {
  lookupError.value = ''
  const no = lookupNo.value.trim()
  if (!no) {
    lookupError.value = '请输入原登记号'
    lookup.value = null
    return
  }
  lookup.value = lookupRegistration(no)
}

/** 供父组件在确认记录后按该行原登记号自动核对回执。 */
function checkRegistration(no: string) {
  lookupNo.value = no
  doLookup()
}

defineExpose({ checkRegistration, refreshTasks })

function currentModuleKey(): SharedCheckKey | undefined {
  return props.moduleKey === 'wildlife' || props.moduleKey === 'habitat' ? props.moduleKey : undefined
}

async function submitAccept() {
  revMessage.value = null
  if (!revReviewed.value) {
    revMessage.value = { ok: false, text: '修订需经过独立审核后才能当班受理' }
    return
  }
  revBusy.value = 'accept'
  try {
    const receipt = acceptRevisionInShift({
      registrationNo: revNo.value,
      content: revContent.value,
      reviewNote: revReviewNote.value,
      operator: revOperator.value,
      moduleKey: currentModuleKey(),
    })
    revMessage.value = { ok: true, text: `已发实际修订受理回执 ${receipt.receiptNo}，原登记号 ${receipt.registrationNo} 的第 ${receipt.revisionRound} 轮修订当班受理完成` }
    lookupNo.value = receipt.registrationNo
    doLookup()
    refreshTasks()
  } catch (error) {
    revMessage.value = { ok: false, text: error instanceof Error ? error.message : '修订受理失败' }
  } finally {
    revBusy.value = ''
  }
}

async function submitHandover() {
  revMessage.value = null
  if (!revReviewed.value) {
    revMessage.value = { ok: false, text: '修订需经过独立审核后才能移交复核' }
    return
  }
  revBusy.value = 'handover'
  try {
    const result = handoverRevisionToNextShift({
      registrationNo: revNo.value,
      content: revContent.value,
      reviewNote: revReviewNote.value,
      operator: revOperator.value,
      moduleKey: currentModuleKey(),
    })
    revMessage.value = {
      ok: true,
      text: `已发下班复核交接回执 ${result.receipt.receiptNo}，待办任务 ${result.task.taskId} 已按原登记号 ${result.task.registrationNo} 挂牌，下一班可凭号领取`,
    }
    lookupNo.value = result.task.registrationNo
    claimNo.value = result.task.registrationNo
    doLookup()
    refreshTasks()
  } catch (error) {
    revMessage.value = { ok: false, text: error instanceof Error ? error.message : '移交失败' }
  } finally {
    revBusy.value = ''
  }
}

function claimByNo() {
  claimMessage.value = null
  try {
    const task = claimHandoverByRegistrationNo(claimNo.value, claimerName.value)
    claimMessage.value = { ok: true, text: `已领取任务 ${task.taskId}（原登记号 ${task.registrationNo}），请填写回交内容后续办` }
    returnContents[task.taskId] = ''
    refreshTasks()
    lookupNo.value = task.registrationNo
    doLookup()
  } catch (error) {
    claimMessage.value = { ok: false, text: error instanceof Error ? error.message : '领取失败' }
    refreshTasks()
  }
}

function claimTask(task: HandoverTask) {
  claimMessage.value = null
  try {
    const updated = claimHandoverByRegistrationNo(task.registrationNo, claimerName.value)
    claimMessage.value = { ok: true, text: `已领取任务 ${updated.taskId}，请填写回交内容` }
    returnContents[updated.taskId] = returnContents[updated.taskId] ?? ''
    refreshTasks()
  } catch (error) {
    claimMessage.value = { ok: false, text: error instanceof Error ? error.message : '领取失败' }
    refreshTasks()
  }
}

function submitReturn(task: HandoverTask) {
  claimMessage.value = null
  try {
    const result = returnHandoverContent(task.taskId, returnContents[task.taskId] ?? '', claimerName.value)
    claimMessage.value = { ok: true, text: `回交完成，续办回执 ${result.receipt.receiptNo}` }
    refreshTasks()
    lookupNo.value = task.registrationNo
    doLookup()
  } catch (error) {
    claimMessage.value = { ok: false, text: error instanceof Error ? error.message : '回交失败' }
  }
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

onMounted(refreshTasks)
</script>
