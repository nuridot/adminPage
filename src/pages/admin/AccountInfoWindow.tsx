import { useState } from 'react'
import { useParams } from 'react-router-dom'
import type { AccountOverseasRefusalResult } from '@/api/types'
import { useOrg, useOrgs, useSetAccountOverseasTransfer } from '@/api/queries'
import { Badge, Card, Empty, ErrorBox, Loading, Meter } from '@/components/ui'
import { useToast } from '@/components/Toast'
import { WindowShell } from '@/layouts/WindowShell'
import { dateTime, number, usageRate } from '@/lib/format'

/**
 * AD-T1-8 · 계정 정보 (새 창, T1-6 의 계정 ID)
 *
 * 계정 하나만 주는 엔드포인트는 명세에 없습니다.
 * 그래서 GET /api/admin/orgs 의 계정 줄(이번 달 사용 크레딧)과
 * GET /api/admin/orgs/{orgId} 의 기관 할당·사용량을 합쳐 보여줍니다.
 *
 * 국외 이전 거부 설정은 PUT /api/admin/accounts/{loginId}/overseas-transfer 로 저장하며,
 * 잠금·삭제·비밀번호 재발급은 T1-6 목록에서 합니다.
 */
export function AccountInfoWindow() {
  const { loginId = '' } = useParams()
  const orgs = useOrgs()
  const toast = useToast()
  const setOverseas = useSetAccountOverseasTransfer(loginId)
  const [savedOverseas, setSavedOverseas] = useState<AccountOverseasRefusalResult | null>(null)

  const org = orgs.data?.items.find((item) =>
    item.accounts.some((account) => account.loginId === loginId),
  )
  const orgAccount = org?.accounts.find((item) => item.loginId === loginId)
  const personalAccount = !orgAccount
    ? orgs.data?.personal?.accounts.find((item) => item.loginId === loginId)
    : undefined
  const account = orgAccount ?? personalAccount
  const detail = useOrg(org?.orgId ?? '')

  if (orgs.isPending || (org && detail.isPending)) {
    return (
      <div className="window">
        <Loading rows={5} />
      </div>
    )
  }
  if (orgs.error) {
    return (
      <div className="window">
        <ErrorBox error={orgs.error} onRetry={orgs.refetch} />
      </div>
    )
  }
  if (!account) {
    return (
      <WindowShell title={`계정 정보 — ${loginId}`}>
        <Empty title="계정을 찾지 못했습니다">
          <p>삭제되었거나 다른 기관으로 옮겨졌을 수 있습니다.</p>
        </Empty>
      </WindowShell>
    )
  }

  const allocated = detail.data?.creditAllocated ?? 0
  const orgUsed = detail.data?.creditUsed ?? org?.subtotal.monthCredits ?? 0

  const orgRefusal = detail.data?.overseasRefusal ?? org?.overseasRefusal
  const accountRefusal =
    (savedOverseas?.loginId === account.loginId ? savedOverseas.account : null) ??
    account.overseasRefusal ?? {
      documentRefused: false,
      documentRefusedAt: null,
      analyticsRefused: false,
      analyticsRefusedAt: null,
    }
  const effectiveDocument =
    savedOverseas?.loginId === account.loginId
      ? savedOverseas.effectiveDocument
      : Boolean(accountRefusal.documentRefused || orgRefusal?.documentRefused)
  const effectiveAnalytics =
    savedOverseas?.loginId === account.loginId
      ? savedOverseas.effectiveAnalytics
      : Boolean(accountRefusal.analyticsRefused || orgRefusal?.analyticsRefused)

  const toggleOverseas = (field: 'documentRefused' | 'analyticsRefused', next: boolean) => {
    setOverseas.mutate(
      { [field]: next },
      {
        onSuccess: (result) => {
          setSavedOverseas(result)
          toast('국외 이전 거부 설정을 저장했습니다.')
        },
        onError: (error) =>
          toast(
            error instanceof Error ? error.message : '국외 이전 거부 설정을 저장하지 못했습니다.',
          ),
      },
    )
  }

  return (
    <WindowShell title={`계정 정보 — ${account.accountLabel ?? account.loginId}`}>
      <Card className="card--flat">
        <div className="form">
          <div className="field">
            <span className="field__label">소속</span>
            <input
              className="input input--readonly"
              value={org ? `${org.name} · ${org.code}` : '개인 회원'}
              readOnly
            />
          </div>
          <div className="field">
            <span className="field__label">계정 ID</span>
            <input className="input input--readonly" value={account.loginId} readOnly />
          </div>
          <div className="field">
            <span className="field__label">별칭</span>
            <input className="input input--readonly" value={account.alias ?? '—'} readOnly />
          </div>
        </div>
      </Card>

      {org && (
        <Card>
          <Meter
            label="기관 전체"
            used={orgUsed}
            total={allocated}
            rate={usageRate(orgUsed, allocated)}
          />
          {/* 분모는 기관 할당량입니다 — 이 계정이 기관 몫에서 얼마를 썼는지 보는 값입니다. */}
          <Meter
            label={`이 계정 (${number(account.monthCredits)} 크레딧 · 이번 달)`}
            used={account.monthCredits}
            total={allocated}
            rate={usageRate(account.monthCredits, allocated)}
          />
        </Card>
      )}

      <Card title="국외 이전 거부 설정">
        <div className="form">
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              cursor: 'pointer',
            }}
          >
            <span>
              <strong>문서 국외 이전 거부</strong>{' '}
              <Badge tone={effectiveDocument ? 'warn' : 'muted'}>
                실제 적용: {effectiveDocument ? '거부' : '허용'}
              </Badge>
              <small className="muted" style={{ display: 'block' }}>
                {accountRefusal.documentRefused
                  ? `계정 거부 설정됨 · ${dateTime(accountRefusal.documentRefusedAt)}`
                  : orgRefusal?.documentRefused
                    ? `계정 미설정 (소속 기관 설정으로 거부 적용 중)`
                    : '계정 미설정'}
              </small>
            </span>
            <input
              type="checkbox"
              role="switch"
              aria-label="문서 국외 이전 거부"
              checked={accountRefusal.documentRefused}
              disabled={setOverseas.isPending}
              onChange={(e) => toggleOverseas('documentRefused', e.target.checked)}
            />
          </label>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              cursor: 'pointer',
            }}
          >
            <span>
              <strong>통계 국외 이전 거부</strong>{' '}
              <Badge tone={effectiveAnalytics ? 'warn' : 'muted'}>
                실제 적용: {effectiveAnalytics ? '거부' : '허용'}
              </Badge>
              <small className="muted" style={{ display: 'block' }}>
                {accountRefusal.analyticsRefused
                  ? `계정 거부 설정됨 · ${dateTime(accountRefusal.analyticsRefusedAt)}`
                  : orgRefusal?.analyticsRefused
                    ? `계정 미설정 (소속 기관 설정으로 거부 적용 중)`
                    : '계정 미설정'}
              </small>
            </span>
            <input
              type="checkbox"
              role="switch"
              aria-label="통계 국외 이전 거부"
              checked={accountRefusal.analyticsRefused}
              disabled={setOverseas.isPending}
              onChange={(e) => toggleOverseas('analyticsRefused', e.target.checked)}
            />
          </label>
        </div>
      </Card>

      <p className="notice-box">
        잠금·삭제·비밀번호 재발급은 T1-6 목록에서 합니다.
      </p>
    </WindowShell>
  )
}
