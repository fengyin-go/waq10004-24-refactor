import { describe, it, expect, beforeEach } from 'vitest'
import { runAction } from '@/api/local-service'
import { resetRows } from '@/data/local-store'
import { MODULES } from '@/data/modules'
import { resetReceiptLedger } from '@/data/receipt-store'
import {
  acceptRevisionInShift,
  claimHandoverByRegistrationNo,
  handoverRevisionToNextShift,
  issueConfirmReceipt,
  lookupRegistration,
  returnHandoverContent,
} from '@/domain/shared-check'
import type { EntryRow } from '@/data/types'

function row(overrides: Partial<EntryRow>): EntryRow {
  return { id: 1, status: '已确认', pending: false, abnormal: false, ...overrides }
}

describe('动物观测 / 栖息地评估共用原登记号回执规则', () => {
  beforeEach(() => {
    MODULES.forEach((m) => resetRows(m.key))
    resetReceiptLedger()
  })

  it('两个模块的确认都落同一份回执，可按原登记号跨台账查到', () => {
    const wild = row({
      id: 10,
      物种名称: '北岭猕猴',
      个体数量: 12,
      活动类型: '觅食',
      登记编号: 'SHARED-NO-1',
      负责人: '林昭',
    })
    const habitat = row({
      id: 20,
      评估区域: '北坡样区',
      栖息地类型: '常绿阔叶林',
      质量等级: '优',
      登记编号: 'SHARED-NO-1',
      负责人: '评估员甲',
    })
    issueConfirmReceipt('wildlife', wild)
    issueConfirmReceipt('habitat', habitat)

    const lookup = lookupRegistration('SHARED-NO-1')
    expect(lookup.receipts).toHaveLength(2)
    expect(lookup.original?.moduleKey).toBe('wildlife')
    const habitatReceipt = lookup.receipts.find((r) => r.moduleKey === 'habitat')
    expect(habitatReceipt?.conclusion).toContain('质量等级：优')
    expect(habitatReceipt?.adoptedNo).toBe('SHARED-NO-1')
    // 原结论快照不被后续修订改写
    expect(lookup.original?.conclusion).toContain('北岭猕猴')
  })

  it('动物观测既有「确认记录」动作仍改状态并生成回执', () => {
    const result = runAction('wildlife', 1, '确认记录')
    expect(result.ok).toBe(true)
    expect(result.message).toContain('动物观测已确认记录')
    const lookup = lookupRegistration('WILD-0001')
    expect(lookup.original?.kind).toBe('original-confirm')
    expect(lookup.original?.fields['物种名称']).toBe('动物观测样例1')
  })

  it('当班受理同号修订后发实际回执，下一班不能再领同号复核待办', () => {
    issueConfirmReceipt(
      'habitat',
      row({ id: 3, 评估区域: '东谷', 栖息地类型: '灌丛', 质量等级: '良', 登记编号: 'REV-1' }),
    )
    const receipt = acceptRevisionInShift({
      registrationNo: 'REV-1',
      content: '独立审核后的修订：质量等级上调为优',
      operator: '当班经办人',
      moduleKey: 'habitat',
    })
    expect(receipt.kind).toBe('revision-accept')
    expect(receipt.receiptNo).toMatch(/^RC-/)
    expect(lookupRegistration('REV-1').acceptance?.receiptNo).toBe(receipt.receiptNo)
    expect(() => claimHandoverByRegistrationNo('REV-1', '下一班评估员')).toThrow(/当班受理/)
    // 重复受理同轮幂等
    const again = acceptRevisionInShift({ registrationNo: 'REV-1', content: '再交一次' })
    expect(again.receiptNo).toBe(receipt.receiptNo)
  })

  it('移交下班复核后，下一班可凭原登记号领任务并回交续办', () => {
    issueConfirmReceipt(
      'wildlife',
      row({ id: 1, 物种名称: '豹猫', 个体数量: 2, 活动类型: '夜行', 登记编号: 'HANDOVER-1' }),
    )
    const handed = handoverRevisionToNextShift({
      registrationNo: 'HANDOVER-1',
      content: '修订数量复核：2 只',
      moduleKey: 'wildlife',
    })
    expect(handed.task.status).toBe('待领取')
    expect(handed.receipt.kind).toBe('handover')

    const claimed = claimHandoverByRegistrationNo('HANDOVER-1', '夜班评估员')
    expect(claimed.status).toBe('已领取')
    expect(claimed.claimer).toBe('夜班评估员')

    const returned = returnHandoverContent('HANDOVER-1', '已现场复核，数量无误，同意续办')
    expect(returned.task.status).toBe('已回交')
    expect(returned.receipt.kind).toBe('handover-return')
    expect(lookupRegistration('HANDOVER-1').receipts.map((r) => r.kind)).toEqual([
      'original-confirm',
      'handover',
      'handover-return',
    ])
  })

  it('没有原办成评估时不能办理同号修订', () => {
    expect(() => acceptRevisionInShift({ registrationNo: 'NO-SUCH', content: 'x' })).toThrow(/尚无已经办成/)
    expect(() => handoverRevisionToNextShift({ registrationNo: 'NO-SUCH', content: 'x' })).toThrow(/尚无已经办成/)
  })

  it('当班已受理后不能再移交下班', () => {
    issueConfirmReceipt(
      'habitat',
      row({ id: 1, 评估区域: '北坡', 栖息地类型: '针叶林', 质量等级: '优', 登记编号: 'BRANCH-2' }),
    )
    acceptRevisionInShift({ registrationNo: 'BRANCH-2', content: '修订 A' })
    expect(() => handoverRevisionToNextShift({ registrationNo: 'BRANCH-2', content: '修订 B' })).toThrow(/已由当班受理/)
  })
})
