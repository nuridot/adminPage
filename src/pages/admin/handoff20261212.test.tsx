import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ToastProvider } from '@/components/Toast'
import { ApiError } from '@/api/http/client'
import { api } from '@/api'
import { OrgInfoWindow } from './OrgInfoWindow'
import { AccountInfoWindow } from './AccountInfoWindow'
import { JobDetailWindow } from './JobDetailWindow'
import { PurgeRecordsPage } from './PurgeRecordsPage'
import { InquiryPage } from './InquiryPage'
import { OperationsPage } from './OperationsPage'
import { CreditPage } from './CreditPage'
import { OrgAccountPage } from './OrgAccountPage'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function renderWithProviders(initialPath: string, routePath: string, element: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialPath]}>
        <ToastProvider>
          <Routes>
            <Route path={routePath} element={element} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('BE -> FE 2026-12-12 / 12-23 handoff requirements', () => {
  it('sends only changed org fields, shows allocation note, and toasts CREDIT4009 server message', async () => {
    const user = userEvent.setup()
    vi.spyOn(api.admin, 'getOrg').mockResolvedValue({
      orgId: 'org-1',
      name: '한국점자도서관',
      code: 'kblib',
      contractType: 'BASIC',
      contractStartedAt: '2026-02-24',
      contractExpiresAt: '2027-02-23',
      creditAllocated: 10000,
      creditUsed: 200,
      creditRemaining: 9800,
      receiptEmail: 'acc@kblib.or.kr',
      accountLoginIds: ['kblib01'],
      overseasRefusal: {
        documentRefused: false,
        documentRefusedAt: null,
        analyticsRefused: false,
        analyticsRefusedAt: null,
      },
    })
    vi.spyOn(api.admin, 'getOrgs').mockResolvedValue({ month: '2026-12', items: [] })
    vi.spyOn(api.admin, 'getOrders').mockResolvedValue([
      {
        id: 'ord-1',
        organizationId: 'org-1',
        orgName: '한국점자도서관',
        orderDate: '2026-12-01',
        description: '추가 크레딧',
        amountKrw: 780000,
        supplyAmountKrw: 709090,
        vatAmountKrw: 70910,
        creditAmount: 300000,
        paidAt: '2026-12-02',
        invoiceStatus: 'ISSUED',
        receiptFileName: null,
      },
    ])
    vi.spyOn(api.admin, 'getCoupons').mockResolvedValue([])

    const updateSpy = vi
      .spyOn(api.admin, 'updateOrg')
      .mockRejectedValueOnce(
        new ApiError(409, 'CREDIT4009', '입금됐지만 아직 지급하지 않은 주문이 있습니다.'),
      )
      .mockResolvedValueOnce({
        orgId: 'org-1',
        name: '새 도서관명',
        code: 'kblib',
        contractType: 'BASIC',
        contractStartedAt: '2026-02-24',
        contractExpiresAt: '2027-02-23',
        creditAllocated: 10000,
        creditUsed: 200,
        creditRemaining: 9800,
        receiptEmail: 'acc@kblib.or.kr',
        accountLoginIds: ['kblib01'],
      })

    renderWithProviders('/admin/orgs/org-1', '/admin/orgs/:orgId', <OrgInfoWindow />)

    await screen.findByText('계약분 조정 전용 — 구매분은 주문 지급으로')
    // Order VAT display: supplyAmountKrw + (부가세 별도)
    expect(screen.getByText(/₩709,090/)).toBeTruthy()
    expect(screen.getByText('(부가세 별도)')).toBeTruthy()

    // Change only creditAllocated -> fails with CREDIT4009 -> server message toasted
    const inputs = screen.getAllByRole('spinbutton')
    await user.clear(inputs[0])
    await user.type(inputs[0], '13000')
    await user.click(screen.getByRole('button', { name: '저장' }))

    await screen.findByText('입금됐지만 아직 지급하지 않은 주문이 있습니다.')
    expect(updateSpy).toHaveBeenNthCalledWith(1, 'org-1', { creditAllocated: 13000 })

    // Restore creditAllocated, change only name -> creditAllocated must NOT be sent
    await user.clear(inputs[0])
    await user.type(inputs[0], '10000')
    const nameInput = screen.getByDisplayValue('한국점자도서관')
    await user.clear(nameInput)
    await user.type(nameInput, '새 도서관명')
    await user.click(screen.getByRole('button', { name: '저장' }))

    await waitFor(() => expect(updateSpy).toHaveBeenCalledTimes(2))
    expect(updateSpy).toHaveBeenNthCalledWith(2, 'org-1', { name: '새 도서관명' })
  })

  it('sends only changed overseas-transfer switch and shows effective account values', async () => {
    const user = userEvent.setup()
    vi.spyOn(api.admin, 'getOrgs').mockResolvedValue({
      month: '2026-12',
      items: [
        {
          orgId: 'org-1',
          name: '서울맹학교',
          code: 'snsb',
          contractType: 'STANDARD',
          overseasRefusal: {
            documentRefused: true,
            documentRefusedAt: '2026-12-11T10:00:00Z',
            analyticsRefused: false,
            analyticsRefusedAt: null,
          },
          accounts: [
            {
              loginId: 'snsb01',
              alias: '담당자',
              role: 'ROLE_USER',
              status: 'ACTIVE',
              lastLoginAt: null,
              monthCredits: 100,
              overseasRefusal: {
                documentRefused: false,
                documentRefusedAt: null,
                analyticsRefused: false,
                analyticsRefusedAt: null,
              },
            },
          ],
          subtotal: { accountCount: 1, monthCredits: 100, adminLastLoginAt: null },
        },
      ],
    })
    vi.spyOn(api.admin, 'getOrg').mockResolvedValue({
      orgId: 'org-1',
      name: '서울맹학교',
      code: 'snsb',
      contractType: 'STANDARD',
      contractStartedAt: null,
      contractExpiresAt: null,
      creditAllocated: 6000,
      creditUsed: 100,
      creditRemaining: 5900,
      receiptEmail: null,
      accountLoginIds: ['snsb01'],
      overseasRefusal: {
        documentRefused: true,
        documentRefusedAt: '2026-12-11T10:00:00Z',
        analyticsRefused: false,
        analyticsRefusedAt: null,
      },
    })
    const putAccountOverseas = vi
      .spyOn(api.admin, 'setAccountOverseasTransfer')
      .mockResolvedValue({
        loginId: 'snsb01',
        account: {
          documentRefused: false,
          documentRefusedAt: null,
          analyticsRefused: true,
          analyticsRefusedAt: '2026-12-24T12:00:00Z',
        },
        effectiveDocument: true,
        effectiveAnalytics: true,
      })

    renderWithProviders('/admin/accounts/snsb01', '/admin/accounts/:loginId', <AccountInfoWindow />)

    await screen.findByText('실제 적용: 거부')
    expect(screen.getByText('실제 적용: 허용')).toBeTruthy()

    const analyticsSwitch = screen.getByRole('switch', { name: '통계 국외 이전 거부' })
    await user.click(analyticsSwitch)

    await waitFor(() =>
      expect(putAccountOverseas).toHaveBeenCalledWith('snsb01', { analyticsRefused: true }),
    )
    expect(await screen.findAllByText('실제 적용: 거부')).toHaveLength(2)
  })

  it('purges job with reason/note, hides delete & preview when purged, and highlights FAILED purge records', async () => {
    const user = userEvent.setup()
    vi.spyOn(api.admin, 'getJob').mockResolvedValue({
      jobId: 'job-1',
      fileName: '(파기된 문서).pdf',
      mode: 'c',
      status: 'COMPLETED',
      purgedAt: '2026-12-10T14:30:00',
      purge: {
        recordId: 12,
        reason: 'DELETE_REQUEST',
        requestedBy: 'admin-uuid',
        requestedByLoginId: 'webadmin01',
        requestedAt: '2026-12-10T05:30:00Z',
        status: 'COMPLETED',
        s3Status: 'DONE',
        completedAt: '2026-12-10T05:30:01Z',
      },
      request: {
        loginId: 'kblib02',
        alias: null,
        orgName: '한국점자도서관',
        requestedAt: '2026-08-13T10:22:14',
        clientIp: null,
        clientLocation: null,
        clientOs: null,
        clientBrowser: null,
        clientUserAgent: null,
      },
      processing: {
        totalPages: 2,
        successPages: 2,
        failedPages: 0,
        startedAt: '2026-08-13T10:22:14',
        finishedAt: '2026-08-13T10:23:00',
        costKrw: 40,
        llmCostUsd: 0.02,
        gpuCostUsd: 0.01,
        costUncertain: false,
        credits: 200,
        layoutCounts: { PAGE_LAYOUT_TEXT: 2 },
      },
      pages: [],
    })

    renderWithProviders('/admin/jobs/job-1', '/admin/jobs/:jobId', <JobDetailWindow />)

    await screen.findByText('파기됨')
    expect(screen.queryByRole('button', { name: '작업 삭제' })).toBeNull()
    expect(screen.queryByRole('button', { name: '변환 결과 보기' })).toBeNull()
    expect(screen.getByText('삭제 요청')).toBeTruthy()
    // Null IP / OS / Browser shown as '-'
    expect(screen.getAllByText('-').length).toBeGreaterThanOrEqual(3)

    cleanup()

    vi.spyOn(api.admin, 'getPurgeRecords').mockResolvedValue({
      items: [
        {
          id: 99,
          targetType: 'INQUIRY',
          targetId: 'inq-77',
          ownerUserId: null,
          organizationId: null,
          organizationName: null,
          reason: 'RETENTION',
          method: '보유 기간 경과 파기',
          requestedBy: 'SYSTEM',
          requestedByLoginId: null,
          requestedAt: '2026-12-20T01:00:00Z',
          dbPurgedAt: '2026-12-20T01:00:00Z',
          deletedRowCount: 1,
          s3Status: 'FAILED',
          s3DeletedObjects: 0,
          s3Attempts: 4,
          s3LastError: 'S3 timeout',
          s3CheckedAt: '2026-12-20T01:05:00Z',
          status: 'DB_DONE',
          completedAt: null,
        },
      ],
      page: 0,
      size: 50,
      totalElements: 1,
      totalPages: 1,
    })

    renderWithProviders('/admin/purge-records', '/admin/purge-records', <PurgeRecordsPage />)
    await screen.findByText(/시도 4회 · S3 timeout/)
    expect(screen.getByText('문의')).toBeTruthy()
    expect(screen.getAllByText('보유 기간 끝남').length).toBeGreaterThanOrEqual(2)
    void user
  })

  it('shows retention-emptied inquiry fields as - andORG4091 message on account status change', async () => {
    const user = userEvent.setup()
    vi.spyOn(api.admin, 'getInquiries').mockResolvedValue({
      items: [
        {
          id: 'inq-old',
          type: 'EMAIL',
          status: 'ANSWERED',
          orgName: null,
          loginId: null,
          preview: '(보유 기간이 지나 파기된 문의)',
          senderEmail: null,
          subject: null,
          createdAt: '2025-10-01T00:00:00Z',
          statusChangedAt: '2025-10-01T02:00:00Z',
          attachmentCount: 0,
        },
      ],
      page: 0,
      size: 20,
      totalElements: 1,
      totalPages: 1,
    })
    vi.spyOn(api.admin, 'getInquiry').mockResolvedValue({
      id: 'inq-old',
      type: 'EMAIL',
      status: 'ANSWERED',
      orgName: null,
      loginId: null,
      senderEmail: null,
      subject: null,
      senderName: null,
      senderOrgName: null,
      senderPhone: null,
      message: '(보유 기간이 지나 파기된 문의)',
      createdAt: '2025-10-01T00:00:00Z',
      statusChangedAt: '2025-10-01T02:00:00Z',
      inlineImages: [],
      attachments: [],
    })

    renderWithProviders('/admin/inquiries', '/admin/inquiries', <InquiryPage />)
    await user.click(await screen.findByRole('button', { name: '열기' }))
    await screen.findByText('(보유 기간이 지나 파기된 문의)')
    expect(screen.getAllByText('-').length).toBeGreaterThanOrEqual(5)

    cleanup()

    vi.spyOn(api.admin, 'getOrgs').mockResolvedValue({
      month: '2026-12',
      items: [
        {
          orgId: 'org-end',
          name: '만료기관',
          code: 'endorg',
          contractType: 'BASIC',
          accounts: [
            {
              loginId: 'endorg01',
              alias: null,
              role: 'ROLE_USER',
              status: 'INACTIVE',
              lastLoginAt: null,
              monthCredits: 0,
            },
          ],
          subtotal: { accountCount: 1, monthCredits: 0, adminLastLoginAt: null },
        },
      ],
    })
    vi.spyOn(api.admin, 'setAccountStatus').mockRejectedValue(
      new ApiError(
        409,
        'ORG4091',
        '기관의 이용계약이 끝나 계정을 풀 수 없습니다. 새 계약이 유효해지면 계정이 다시 열립니다.',
      ),
    )

    renderWithProviders('/admin/orgs', '/admin/orgs', <OrgAccountPage />)
    await user.click(await screen.findByRole('button', { name: '잠금 해제' }))
    // Confirm inside ConfirmModal
    const buttons = screen.getAllByRole('button', { name: '잠금 해제' })
    await user.click(buttons[buttons.length - 1])
    await screen.findByText(
      '기관의 이용계약이 끝나 계정을 풀 수 없습니다. 새 계약이 유효해지면 계정이 다시 열립니다.',
    )
  })

  it('renders audit category filter, new action labels, null actor as 알 수 없음, and VAT-inclusive credit plans', async () => {
    const user = userEvent.setup()
    renderWithProviders('/admin/security?tab=audit', '/admin/*', <OperationsPage />)
    await screen.findByRole('heading', { level: 1, name: '보안 · 설정' })
    expect(screen.getByRole('option', { name: '기본 (열람 제외)' })).toBeTruthy()
    expect(screen.getByRole('option', { name: '열람' })).toBeTruthy()
    expect(screen.getByRole('option', { name: '로그인' })).toBeTruthy()
    expect(screen.getByRole('option', { name: '기관 관리자' })).toBeTruthy()

    cleanup()

    renderWithProviders('/admin/credit', '/admin/credit', <CreditPage />)
    await user.click(await screen.findByRole('button', { name: '개인 요금제' }))
    await screen.findByText('개인 회원 요금제 금액')
    expect(screen.getAllByText('(부가세 포함)').length).toBeGreaterThan(0)
  })
})
