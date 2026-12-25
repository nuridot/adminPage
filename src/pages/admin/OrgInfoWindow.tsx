import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import type { ContractType, IssueCouponInput, IssuedCredential, UpdateOrgInput } from '@/api/types'
import {
  useAdminAccountAction,
  useAdminOrders,
  useCoupons,
  useDeleteOrg,
  useExportOrgData,
  useIssueCoupon,
  useOrg,
  useOrgs,
  useSetOrgOverseasTransfer,
  useUpdateOrder,
  useUpdateOrg,
} from '@/api/queries'
import { api } from '@/api'
import { Badge, Card, ErrorBox, Loading, Meter, queryFallback } from '@/components/ui'
import { ConfirmModal, Modal } from '@/components/Modal'
import { useToast } from '@/components/Toast'
import { WindowShell } from '@/layouts/WindowShell'
import {
  CONTRACT_TYPES,
  contractTypeLabel,
  date,
  dateTime,
  downloadBlob,
  number,
  shortDate,
  usageRate,
  won,
} from '@/lib/format'

const COUPON_STATUS = {
  SCHEDULED: { label: '예정', tone: 'info' },
  ACTIVE: { label: '사용 중', tone: 'ok' },
  EXHAUSTED: { label: '소진', tone: 'muted' },
  ENDED: { label: '기간 종료', tone: 'muted' },
} as const

const EMPTY_COUPON: IssueCouponInput = { name: '', creditAmount: 1_000, startsOn: '', endsOn: '' }

/**
 * AD-T1-7 · 기관 정보 (새 창, T1-6 의 기관명)
 *
 * GET·PATCH /api/admin/orgs/{orgId} · GET /api/admin/orders?organizationId=
 * GET·POST  /api/admin/orgs/{orgId}/coupons
 *
 * 결제 연동은 없습니다 — 기관과 직접 주고받고 입금 확인만 담당자가 기록합니다(명세 §주문·수납).
 */
export function OrgInfoWindow() {
  const { orgId = '' } = useParams()
  const org = useOrg(orgId)
  // 상세 응답은 계정 ID 만 줍니다 — 역할(관리자 여부)은 목록에서 가져옵니다.
  const orgs = useOrgs()
  const orders = useAdminOrders(orgId)
  const coupons = useCoupons(orgId)

  const updateOrg = useUpdateOrg(orgId)
  const setOverseas = useSetOrgOverseasTransfer(orgId)
  const exportOrgData = useExportOrgData(orgId)
  const updateOrder = useUpdateOrder(orgId)
  const issueCoupon = useIssueCoupon(orgId)
  // 기관 제어는 목록(T1-6) 소계에서 이 창으로 옮겨 왔습니다.
  const accountAction = useAdminAccountAction()
  const deleteOrg = useDeleteOrg()
  const toast = useToast()

  const [form, setForm] = useState<UpdateOrgInput | null>(null)
  const [paymentTarget, setPaymentTarget] = useState<string | null>(null)
  const [paidAt, setPaidAt] = useState('')
  const [couponOpen, setCouponOpen] = useState(false)
  const [coupon, setCoupon] = useState<IssueCouponInput>(EMPTY_COUPON)
  const [issued, setIssued] = useState<IssuedCredential | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)

  // 불러온 값을 그대로 폼의 시작점으로 씁니다.
  useEffect(() => {
    if (!org.data) return
    setForm({
      name: org.data.name,
      contractType: (CONTRACT_TYPES as readonly string[]).includes(org.data.contractType)
        ? (org.data.contractType as ContractType)
        : 'FREE',
      contractStartedAt: org.data.contractStartedAt ?? '',
      contractExpiresAt: org.data.contractExpiresAt ?? '',
      creditAllocated: org.data.creditAllocated,
    })
  }, [org.data])

  if (!orgId) {
    return (
      <div className="window">
        <ErrorBox error={new Error('기관 ID 가 없습니다. 목록에서 다시 열어 주세요.')} />
      </div>
    )
  }
  // 에러·중단을 로딩보다 먼저 봅니다 — 조회가 실패하면 form 이 끝내 채워지지 않아
  // 로딩 분기에 갇히고 이유가 영영 안 보입니다.
  const fallback = queryFallback(org, 6)
  if (fallback || !org.data || !form) {
    return <div className="window">{fallback ?? <Loading rows={6} />}</div>
  }

  const data = org.data
  const rate = usageRate(data.creditUsed, data.creditAllocated)
  const orgAdmin = orgs.data?.items
    .find((item) => item.orgId === orgId)
    ?.accounts.find((account) => account.role === 'ROLE_ORG_ADMIN')

  const save = () => {
    const patch: UpdateOrgInput = {}
    const trimmedName = (form.name ?? '').trim()
    if (trimmedName && trimmedName !== data.name) {
      patch.name = trimmedName
    }
    const baseContractType = (CONTRACT_TYPES as readonly string[]).includes(data.contractType)
      ? (data.contractType as ContractType)
      : 'FREE'
    if (form.contractType && form.contractType !== baseContractType) {
      patch.contractType = form.contractType
    }
    if ((form.contractStartedAt || '') !== (data.contractStartedAt ?? '')) {
      patch.contractStartedAt = form.contractStartedAt || undefined
    }
    if ((form.contractExpiresAt || '') !== (data.contractExpiresAt ?? '')) {
      patch.contractExpiresAt = form.contractExpiresAt || undefined
    }
    if (form.creditAllocated !== undefined && form.creditAllocated !== data.creditAllocated) {
      patch.creditAllocated = form.creditAllocated
    }

    if (Object.keys(patch).length === 0) {
      toast('바뀐 내용이 없습니다.')
      return
    }

    updateOrg.mutate(patch, {
      onSuccess: () => toast('기관 정보를 저장했습니다.'),
      onError: (error) =>
        toast(error instanceof Error ? error.message : '기관 정보를 저장하지 못했습니다.'),
    })
  }

  const downloadReceipt = async (orderId: string) => {
    try {
      // presigned URL 은 15분짜리라 누를 때마다 새로 받습니다.
      const receipt = await api.admin.getOrderReceipt(orderId)
      window.open(receipt.url, '_blank', 'noopener')
    } catch (error) {
      toast(error instanceof Error ? error.message : '증빙을 받지 못했습니다.')
    }
  }

  const downloadQuote = async (orderId: string) => {
    try {
      const quote = await api.admin.getOrderQuote(orderId)
      window.open(quote.url, '_blank', 'noopener')
    } catch (error) {
      toast(error instanceof Error ? error.message : '견적서를 받지 못했습니다.')
    }
  }

  const handleExportZip = () => {
    exportOrgData.mutate(undefined, {
      onSuccess: ({ blob, fileName }) => {
        const today = new Date().toISOString().slice(0, 10)
        downloadBlob(blob, fileName ?? `nuridot-${data.code || orgId}-${today}.zip`)
        toast('기관 데이터(ZIP)를 내려받았습니다.')
      },
      onError: (error) =>
        toast(error instanceof Error ? error.message : '기관 데이터를 내려받지 못했습니다.'),
    })
  }

  const refusal = data.overseasRefusal ?? {
    documentRefused: false,
    documentRefusedAt: null,
    analyticsRefused: false,
    analyticsRefusedAt: null,
  }

  const toggleOverseas = (field: 'documentRefused' | 'analyticsRefused', next: boolean) => {
    setOverseas.mutate(
      { [field]: next },
      {
        onSuccess: () => toast('국외 이전 거부 설정을 저장했습니다.'),
        onError: (error) =>
          toast(error instanceof Error ? error.message : '국외 이전 거부 설정을 저장하지 못했습니다.'),
      },
    )
  }

  return (
    <WindowShell
      title={`기관 정보 — ${data.name}`}
      actions={
        <>
          <button
            type="button"
            className="btn"
            disabled={exportOrgData.isPending}
            onClick={handleExportZip}
          >
            {exportOrgData.isPending ? '내려받는 중…' : '기관 데이터 반환(ZIP)'}
          </button>
          <button
            type="button"
            className="btn"
            disabled={!orgAdmin}
            title={orgAdmin ? undefined : '기관 관리자 계정이 없습니다.'}
            onClick={() =>
              orgAdmin &&
              accountAction.mutate(
                { type: 'reissuePassword', loginId: orgAdmin.loginId },
                {
                  onSuccess: (result) => result && setIssued(result),
                  onError: (error) =>
                    toast(
                      error instanceof Error ? error.message : '비밀번호를 재발급하지 못했습니다.',
                    ),
                },
              )
            }
          >
            관리자 PW 재발급
          </button>
          <button type="button" className="btn btn--danger" onClick={() => setDeleteOpen(true)}>
            기관 삭제
          </button>
          <button
            type="button"
            className="btn btn--primary"
            disabled={updateOrg.isPending}
            onClick={save}
          >
            저장
          </button>
        </>
      }
    >
      <Card className="card--flat">
        <div className="form">
          <div className="field">
            <span className="field__label">기관명</span>
            <input
              className="input"
              value={form.name ?? ''}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
          </div>
          <div className="field">
            <span className="field__label">코드</span>
            {/* 코드는 계정 ID 앞머리라 바꿀 수 없습니다. */}
            <input className="input input--readonly" value={`${data.code} · 변경 불가`} readOnly />
          </div>
          <div className="field">
            <span className="field__label">계약 유형</span>
            <select
              className="select"
              value={form.contractType}
              onChange={(event) =>
                setForm({ ...form, contractType: event.target.value as ContractType })
              }
            >
              {CONTRACT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {contractTypeLabel[type]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <span className="field__label">계약 기간</span>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                className="input"
                type="date"
                value={form.contractStartedAt ?? ''}
                onChange={(event) => setForm({ ...form, contractStartedAt: event.target.value })}
              />
              <span className="muted">~</span>
              <input
                className="input"
                type="date"
                value={form.contractExpiresAt ?? ''}
                onChange={(event) => setForm({ ...form, contractExpiresAt: event.target.value })}
              />
            </div>
          </div>
          <div className="field">
            <span className="field__label">소속 계정</span>
            <input
              className="input input--readonly"
              value={data.accountLoginIds.join(' · ') || '없음'}
              readOnly
            />
          </div>
          <div className="field">
            <span className="field__label">증빙 이메일</span>
            <input className="input input--readonly" value={data.receiptEmail ?? '—'} readOnly />
          </div>
        </div>
      </Card>

      <Card title="크레딧">
        <p className="notice-box">
          주문 입금분은 크레딧 관리의 주문 지급에서 처리하세요. 주문 지급은 배정량도 함께 올리므로
          여기서 다시 더하면 중복 지급됩니다.
        </p>
        <div className="field">
          <span className="field__label">할당</span>
          <div>
            {/* 기존 관문 배정량. 주문 지급은 원장 화면에서 처리합니다. */}
            <input
              className="input"
              type="number"
              min={0}
              value={form.creditAllocated ?? 0}
              onChange={(event) =>
                setForm({ ...form, creditAllocated: Number(event.target.value) })
              }
            />
            <p className="card__note" style={{ marginTop: 4 }}>
              계약분 조정 전용 — 구매분은 주문 지급으로
            </p>
          </div>
        </div>
        <Meter used={data.creditUsed} total={data.creditAllocated} rate={rate} />
        <p className="card__note">
          남은 크레딧 <strong className="num">{number(data.creditRemaining)}</strong>
          {data.creditRemaining < 0 && ' · 할당을 넘겨 쓰고 있습니다'}
        </p>
      </Card>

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
              <strong>문서 국외 이전 거부</strong>
              <small className="muted" style={{ display: 'block' }}>
                {refusal.documentRefused
                  ? `거부 설정됨 · ${dateTime(refusal.documentRefusedAt)}`
                  : '미설정'}
              </small>
            </span>
            <input
              type="checkbox"
              role="switch"
              aria-label="문서 국외 이전 거부"
              checked={refusal.documentRefused}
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
              <strong>통계 국외 이전 거부</strong>
              <small className="muted" style={{ display: 'block' }}>
                {refusal.analyticsRefused
                  ? `거부 설정됨 · ${dateTime(refusal.analyticsRefusedAt)}`
                  : '미설정'}
              </small>
            </span>
            <input
              type="checkbox"
              role="switch"
              aria-label="통계 국외 이전 거부"
              checked={refusal.analyticsRefused}
              disabled={setOverseas.isPending}
              onChange={(e) => toggleOverseas('analyticsRefused', e.target.checked)}
            />
          </label>
        </div>
        <p className="card__note">
          기관에서 거부를 켜면 소속 계정 전체에 즉시 적용됩니다(계정 개별 설정과 OR 합산).
        </p>
      </Card>

      <Card title="주문 · 수납">
        {orders.isPending ? (
          <Loading rows={2} />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>일자</th>
                  <th>내용</th>
                  <th className="table__num">금액</th>
                  <th>입금</th>
                  <th>계산서</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {(orders.data ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="muted">
                      기록된 주문이 없습니다.
                    </td>
                  </tr>
                ) : (
                  (orders.data ?? []).map((order) => (
                    <tr key={order.id}>
                      <td>{shortDate(order.orderDate)}</td>
                      <td>{order.description}</td>
                      <td className="table__num">
                        <div>
                          {won(order.supplyAmountKrw ?? order.amountKrw)}{' '}
                          <span className="muted">(부가세 별도)</span>
                        </div>
                        {order.vatAmountKrw !== undefined && (
                          <small className="muted" style={{ display: 'block' }}>
                            부가세 {won(order.vatAmountKrw)} · 합계 {won(order.amountKrw)}
                          </small>
                        )}
                      </td>
                      <td>
                        {order.paidAt ? (
                          <Badge tone="ok">{shortDate(order.paidAt)}</Badge>
                        ) : (
                          <Badge tone="danger">미입금</Badge>
                        )}
                      </td>
                      <td className="muted">
                        {order.invoiceStatus === 'ISSUED' ? '발행 완료' : '발행 대기'}
                      </td>
                      <td className="table__actions">
                        {order.quoteFileName && (
                          <button
                            type="button"
                            className="btn btn--sm"
                            onClick={() => downloadQuote(order.id)}
                          >
                            견적서
                          </button>
                        )}
                        {order.receiptFileName && (
                          <button
                            type="button"
                            className="btn btn--sm"
                            onClick={() => downloadReceipt(order.id)}
                          >
                            전표
                          </button>
                        )}
                        {!order.paidAt && (
                          <button
                            type="button"
                            className="btn btn--sm"
                            onClick={() => {
                              setPaymentTarget(order.id)
                              setPaidAt('')
                            }}
                          >
                            기록
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card
        title="쿠폰"
        actions={
          <button type="button" className="btn" onClick={() => setCouponOpen(true)}>
            ＋ 발급
          </button>
        }
      >
        {coupons.isPending ? (
          <Loading rows={2} />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>쿠폰</th>
                  <th className="table__num">크레딧</th>
                  <th>기간</th>
                  <th>상태</th>
                </tr>
              </thead>
              <tbody>
                {(coupons.data ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={4} className="muted">
                      발급한 쿠폰이 없습니다.
                    </td>
                  </tr>
                ) : (
                  (coupons.data ?? []).map((item) => (
                    <tr key={item.id}>
                      <td>{item.name}</td>
                      <td className="table__num">{number(item.creditAmount)}</td>
                      <td>
                        {shortDate(item.startsOn)} ~ {shortDate(item.endsOn)}
                      </td>
                      <td>
                        <Badge tone={COUPON_STATUS[item.displayStatus].tone}>
                          {number(item.used)} 사용 · {COUPON_STATUS[item.displayStatus].label}
                        </Badge>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
        {/* 명세 §차감 규칙: 쿠폰부터 차감하고, 쿠폰 차감은 계약 잔여를 건드리지 않습니다. */}
        <p className="card__note">
          체험·무료 제공은 쿠폰으로 줍니다. 차감은 쿠폰부터, 소진되면 계약 크레딧에서 빠집니다.
        </p>
      </Card>

      <Modal
        open={issued !== null}
        title="관리자 PW 재발급"
        width={420}
        onClose={() => setIssued(null)}
        footer={
          <button type="button" className="btn btn--primary" onClick={() => setIssued(null)}>
            확인했습니다
          </button>
        }
      >
        <div className="form">
          <div className="field">
            <span className="field__label">계정 ID</span>
            <input className="input input--readonly" value={issued?.loginId ?? ''} readOnly />
          </div>
          <div className="field">
            <span className="field__label">새 비밀번호</span>
            <input className="input input--readonly num" value={issued?.password ?? ''} readOnly />
          </div>
          <p className="notice-box">
            비밀번호는 <strong>이 창에서만</strong> 볼 수 있습니다. 서버는 해시만 보관해 다시 조회할
            수 없습니다.
          </p>
        </div>
      </Modal>

      <ConfirmModal
        open={deleteOpen}
        title="기관 삭제"
        message={`${data.name} 기관을 삭제합니다. 소속 계정이 모두 잠기고 진행 중이던 변환도 멈춥니다.`}
        confirmLabel="삭제"
        danger
        onConfirm={() =>
          deleteOrg.mutate(orgId, {
            onSuccess: () => {
              toast('기관을 삭제했습니다.')
              window.close()
            },
            onError: (error) =>
              toast(error instanceof Error ? error.message : '기관을 삭제하지 못했습니다.'),
          })
        }
        onClose={() => setDeleteOpen(false)}
      />

      <Modal
        open={paymentTarget !== null}
        title="입금 기록"
        onClose={() => setPaymentTarget(null)}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setPaymentTarget(null)}>
              취소
            </button>
            <button
              type="button"
              className="btn btn--primary"
              disabled={!paidAt || updateOrder.isPending}
              onClick={() =>
                updateOrder.mutate(
                  { orderId: paymentTarget!, paidAt },
                  {
                    onSuccess: () => {
                      toast('입금을 기록했습니다.')
                      setPaymentTarget(null)
                    },
                  },
                )
              }
            >
              기록
            </button>
          </>
        }
      >
        <div className="form">
          <div className="field">
            <span className="field__label">입금일</span>
            <input
              className="input"
              type="date"
              value={paidAt}
              onChange={(event) => setPaidAt(event.target.value)}
            />
          </div>
          <p className="card__note">결제 연동 없이 담당자가 확인한 날짜를 적습니다.</p>
        </div>
      </Modal>

      <Modal
        open={couponOpen}
        title="쿠폰 발급"
        onClose={() => setCouponOpen(false)}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setCouponOpen(false)}>
              취소
            </button>
            <button
              type="button"
              className="btn btn--primary"
              disabled={
                !coupon.name ||
                !coupon.startsOn ||
                !coupon.endsOn ||
                coupon.creditAmount <= 0 ||
                issueCoupon.isPending
              }
              onClick={() =>
                issueCoupon.mutate(coupon, {
                  onSuccess: () => {
                    toast('쿠폰을 발급했습니다.')
                    setCoupon(EMPTY_COUPON)
                    setCouponOpen(false)
                  },
                })
              }
            >
              발급
            </button>
          </>
        }
      >
        <div className="form">
          <div className="field">
            <span className="field__label">쿠폰명</span>
            <input
              className="input"
              placeholder="PoC 체험"
              value={coupon.name}
              onChange={(event) => setCoupon({ ...coupon, name: event.target.value })}
            />
          </div>
          <div className="field">
            <span className="field__label">크레딧</span>
            <input
              className="input"
              type="number"
              min={1}
              value={coupon.creditAmount}
              onChange={(event) =>
                setCoupon({ ...coupon, creditAmount: Number(event.target.value) })
              }
            />
          </div>
          <div className="field">
            <span className="field__label">기간</span>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                className="input"
                type="date"
                value={coupon.startsOn}
                onChange={(event) => setCoupon({ ...coupon, startsOn: event.target.value })}
              />
              <span className="muted">~</span>
              <input
                className="input"
                type="date"
                value={coupon.endsOn}
                onChange={(event) => setCoupon({ ...coupon, endsOn: event.target.value })}
              />
            </div>
          </div>
          <p className="card__note">
            계약 시작 {date(data.contractStartedAt)} · 만료 {date(data.contractExpiresAt)}
          </p>
        </div>
      </Modal>
    </WindowShell>
  )
}
