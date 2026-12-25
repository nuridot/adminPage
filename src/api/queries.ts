import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './index'
import type {
  AccountStatus,
  Bucket,
  ContractType,
  CreateAccountInput,
  CreateNoticeInput,
  CreateOrderInput,
  CreateOrgInput,
  InquiryStatus,
  InquiryType,
  IssueCouponInput,
  IssuedCredential,
  JobStatusFilter,
  OrgRequestType,
  Period,
  PurgeJobInput,
  PurgeRecordQuery,
  UpdateOrderInput,
  UpdateOrgInput,
  UpdateOverseasRefusalInput,
} from './types'

/** 쿼리 키는 한곳에 모아둡니다. 무효화(invalidate) 범위를 실수 없이 잡기 위해서입니다. */
export const qk = {
  session: ['session'] as const,

  statsOverview: (period: Period) => ['admin', 'stats', 'overview', period] as const,
  workload: (unit: Bucket) => ['admin', 'stats', 'workload', unit] as const,
  layoutCost: (month: string) => ['admin', 'stats', 'layoutCost', month] as const,
  profitability: (month: string) => ['admin', 'stats', 'profitability', month] as const,

  jobs: (status: JobStatusFilter, hours: number) => ['admin', 'jobs', status, hours] as const,
  jobsAll: ['admin', 'jobs'] as const,
  job: (jobId: string) => ['admin', 'job', jobId] as const,
  jobPage: (jobId: string, pageNo: number) => ['admin', 'job', jobId, 'page', pageNo] as const,
  purgeRecordsAll: ['admin', 'purge-records'] as const,
  purgeRecords: (params: PurgeRecordQuery) => ['admin', 'purge-records', params] as const,

  orgs: (month: string | undefined) => ['admin', 'orgs', month ?? 'current'] as const,
  orgsAll: ['admin', 'orgs'] as const,
  org: (orgId: string) => ['admin', 'org', orgId] as const,
  coupons: (orgId: string) => ['admin', 'org', orgId, 'coupons'] as const,
  orders: (orgId: string | undefined) => ['admin', 'orders', orgId ?? 'all'] as const,

  inquiries: (status: InquiryStatus | 'all', type: InquiryType | 'all') =>
    ['admin', 'inquiries', status, type] as const,
  inquiry: (inquiryId: string) => ['admin', 'inquiry', inquiryId] as const,
  notices: ['admin', 'notices'] as const,

  orgDashboard: ['org', 'dashboard'] as const,
  orgAccounts: ['org', 'accounts'] as const,
  orgRequests: ['org', 'requests'] as const,
  orgNotices: ['org', 'notices'] as const,
  orgOrders: ['org', 'orders'] as const,
  orgAccountJobs: (loginId: string) => ['org', 'account', loginId, 'jobs'] as const,
}

/* ── T1-1 ── */
export const useStatsOverview = (period: Period, enabled = true) =>
  useQuery({
    queryKey: qk.statsOverview(period),
    queryFn: () => api.admin.getStatsOverview(period),
    enabled,
  })

/* ── T1-2 ── */
export const useWorkload = (unit: Bucket, enabled = true) =>
  useQuery({ queryKey: qk.workload(unit), queryFn: () => api.admin.getWorkload(unit), enabled })

export const useLayoutCost = (month: string) =>
  useQuery({ queryKey: qk.layoutCost(month), queryFn: () => api.admin.getLayoutCost(month) })

export const useProfitability = (month: string) =>
  useQuery({ queryKey: qk.profitability(month), queryFn: () => api.admin.getProfitability(month) })

/**
 * 여러 달을 한 번에.
 *
 * 원가 API 는 month=YYYY-MM 로 한 달씩만 받습니다(명세).
 * 기간으로 보려면 달마다 부른 뒤 화면에서 합쳐야 합니다.
 */
export const useLayoutCostMonths = (months: string[]) =>
  useQueries({
    queries: months.map((month) => ({
      queryKey: qk.layoutCost(month),
      queryFn: () => api.admin.getLayoutCost(month),
    })),
  })

export const useProfitabilityMonths = (months: string[]) =>
  useQueries({
    queries: months.map((month) => ({
      queryKey: qk.profitability(month),
      queryFn: () => api.admin.getProfitability(month),
    })),
  })

/* ── T1-3 ── 명세 §T1-3: 10초마다 폴링합니다. */
export const MONITORING_REFETCH_MS = 10_000

/**
 * 명세 §T1-3 의 서버 파라미터는 status · hours · size 뿐입니다.
 * 기관·작업명·원가·계정은 화면에서 거르고, 날짜는 hours 로 넘겨 조회 범위를 넓힙니다.
 */
export const MONITORING_MAX_HOURS = 168
export const MONITORING_SIZE = 200

export const useJobs = (status: JobStatusFilter, hours = 24) =>
  useQuery({
    queryKey: qk.jobs(status, hours),
    queryFn: () => api.admin.getJobs({ status, hours, size: MONITORING_SIZE }),
    refetchInterval: MONITORING_REFETCH_MS,
    refetchOnWindowFocus: true,
  })

/* ── T1-4 · T1-5 ── */
export const useJob = (jobId: string) =>
  useQuery({ queryKey: qk.job(jobId), queryFn: () => api.admin.getJob(jobId) })

export const useJobPage = (jobId: string, pageNo: number) =>
  useQuery({
    queryKey: qk.jobPage(jobId, pageNo),
    queryFn: () => api.admin.getJobPage(jobId, pageNo),
    // presigned URL 은 15분이면 만료됩니다. 캐시에 오래 두지 않습니다.
    staleTime: 0,
    gcTime: 60_000,
  })

export const useSendJobToMyPage = () =>
  useMutation({
    mutationFn: (input: { jobId: string; targetLoginId?: string }) =>
      api.admin.sendJobToMyPage(input.jobId, input.targetLoginId),
  })

export const usePurgeJob = (jobId: string) => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: PurgeJobInput) => api.admin.purgeJob(jobId, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.job(jobId) })
      qc.invalidateQueries({ queryKey: qk.jobsAll })
      qc.invalidateQueries({ queryKey: qk.purgeRecordsAll })
    },
  })
}

export const usePurgeRecords = (params: PurgeRecordQuery) =>
  useQuery({
    queryKey: qk.purgeRecords(params),
    queryFn: () => api.admin.getPurgeRecords(params),
  })

/* ── T1-6 ── */
export const useOrgs = (month?: string) =>
  useQuery({ queryKey: qk.orgs(month), queryFn: () => api.admin.getOrgs(month) })

/**
 * 기관 발급.
 *
 * 생성 API(POST /api/admin/orgs)는 계약 유형을 받지 않습니다 — 신규 기관은 서버가 FREE 로 만듭니다.
 * 화면에서 유형을 골랐으면 만든 직후 PATCH 로 이어 붙입니다(발급 한 번에 끝나 보이도록).
 */
export const useCreateOrg = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: CreateOrgInput & { contractType?: ContractType }) => {
      const { contractType, ...createInput } = input
      const created = await api.admin.createOrg(createInput)
      if (contractType && contractType !== 'FREE') {
        await api.admin.updateOrg(created.organizationId, { contractType })
      }
      return created
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.orgsAll }),
  })
}

export const useCreateAccounts = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateAccountInput) => api.admin.createAccounts(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.orgsAll }),
  })
}

/** 계정 제어 — 비밀번호 재발급·잠금·삭제 */
export type AdminAccountAction =
  | { type: 'reissuePassword'; loginId: string }
  | { type: 'status'; loginId: string; status: AccountStatus }
  | { type: 'delete'; loginId: string }

export const useAdminAccountAction = () => {
  const qc = useQueryClient()
  // 비밀번호 재발급만 결과(새 비밀번호)를 돌려줍니다.
  return useMutation<IssuedCredential | void, Error, AdminAccountAction>({
    mutationFn: (action) => {
      switch (action.type) {
        case 'reissuePassword':
          return api.admin.reissuePassword(action.loginId)
        case 'status':
          return api.admin.setAccountStatus(action.loginId, action.status)
        case 'delete':
          return api.admin.deleteAccount(action.loginId)
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.orgsAll }),
  })
}

export const useDeleteOrg = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (orgId: string) => api.admin.deleteOrg(orgId),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.orgsAll }),
  })
}

/* ── T1-7 ── */
export const useOrg = (orgId: string) =>
  useQuery({ queryKey: qk.org(orgId), queryFn: () => api.admin.getOrg(orgId), enabled: Boolean(orgId) })

export const useUpdateOrg = (orgId: string) => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (patch: UpdateOrgInput) => api.admin.updateOrg(orgId, patch),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.org(orgId) })
      qc.invalidateQueries({ queryKey: qk.orgsAll })
    },
  })
}

export const useSetOrgOverseasTransfer = (orgId: string) => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (patch: UpdateOverseasRefusalInput) =>
      api.admin.setOrgOverseasTransfer(orgId, patch),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.org(orgId) })
      qc.invalidateQueries({ queryKey: qk.orgsAll })
    },
  })
}

export const useSetAccountOverseasTransfer = (loginId: string) => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (patch: UpdateOverseasRefusalInput) =>
      api.admin.setAccountOverseasTransfer(loginId, patch),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.orgsAll })
    },
  })
}

export const useExportOrgData = (orgId: string) =>
  useMutation({
    mutationFn: () => api.admin.exportOrgData(orgId),
  })

export const useCoupons = (orgId: string) =>
  useQuery({ queryKey: qk.coupons(orgId), queryFn: () => api.admin.getCoupons(orgId) })

export const useIssueCoupon = (orgId: string) => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: IssueCouponInput) => api.admin.issueCoupon(orgId, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.coupons(orgId) }),
  })
}

export const useAdminOrders = (organizationId?: string) =>
  useQuery({
    queryKey: qk.orders(organizationId),
    queryFn: () => api.admin.getOrders(organizationId),
  })

export const useCreateOrder = (organizationId?: string) => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateOrderInput) => api.admin.createOrder(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.orders(organizationId) }),
  })
}

export const useUpdateOrder = (organizationId?: string) => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: { orderId: string } & UpdateOrderInput) =>
      api.admin.updateOrder(input.orderId, { paidAt: input.paidAt, invoiceStatus: input.invoiceStatus }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.orders(organizationId) }),
  })
}

/* ── T1-9 ── */
export const useInquiries = (
  status: InquiryStatus | 'all',
  type: InquiryType | 'all',
  page = 0,
) =>
  useQuery({
    queryKey: [...qk.inquiries(status, type), page] as const,
    queryFn: () =>
      api.admin.getInquiries({
        status: status === 'all' ? undefined : status,
        type: type === 'all' ? undefined : type,
        page,
      }),
  })

/**
 * 문의 상세 — 본문 전문과 인라인 이미지·첨부가 여기에만 있습니다.
 * 첨부 URL 이 presigned 15분이라 캐시에 오래 두지 않습니다.
 */
export const useInquiry = (inquiryId: string | null) =>
  useQuery({
    queryKey: qk.inquiry(inquiryId ?? ''),
    queryFn: () => api.admin.getInquiry(inquiryId!),
    enabled: Boolean(inquiryId),
    staleTime: 0,
    gcTime: 60_000,
  })

export const useSetInquiryStatus = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: { inquiryId: string; status: InquiryStatus }) =>
      api.admin.setInquiryStatus(input.inquiryId, input.status),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'inquiries'] }),
  })
}

/* ── T1-10 ── */
export const useNotices = () => useQuery({ queryKey: qk.notices, queryFn: () => api.admin.getNotices() })

export const useCreateNotice = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateNoticeInput) => api.admin.createNotice(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.notices }),
  })
}

/* ── T2 ── */
export const useOrgDashboard = () =>
  useQuery({ queryKey: qk.orgDashboard, queryFn: () => api.org.getDashboard() })

export const useOrgAccounts = () =>
  useQuery({ queryKey: qk.orgAccounts, queryFn: () => api.org.getAccounts() })

export const useOrgRequests = () =>
  useQuery({ queryKey: qk.orgRequests, queryFn: () => api.org.getRequests() })

export const useOrgNotices = () =>
  useQuery({ queryKey: qk.orgNotices, queryFn: () => api.org.getNotices() })

export const useOrgOrders = () =>
  useQuery({ queryKey: qk.orgOrders, queryFn: () => api.org.getOrders() })

export type OrgAccountAction =
  | { type: 'lock'; loginId: string; locked: boolean }
  | { type: 'alias'; loginId: string; alias: string | null }

export const useOrgAccountAction = () => {
  const qc = useQueryClient()
  // 잠금만 결과(중단된 변환 수)를 돌려줍니다.
  return useMutation<{ canceledJobs: number } | void, Error, OrgAccountAction>({
    mutationFn: (action) =>
      action.type === 'lock'
        ? api.org.setAccountLocked(action.loginId, action.locked)
        : api.org.setAccountAlias(action.loginId, action.alias),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.orgAccounts }),
  })
}

export const useCreateOrgRequest = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: { type: OrgRequestType; message?: string }) => api.org.createRequest(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.orgRequests }),
  })
}

export const useCancelOrgRequest = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (requestId: string) => api.org.cancelRequest(requestId),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.orgRequests }),
  })
}

export const useUpdateReceiptEmail = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (email: string | null) => api.org.updateReceiptEmail(email),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.orgOrders }),
  })
}

/* ── T2-2 ── */
export const useOrgAccountJobs = (loginId: string) =>
  useQuery({ queryKey: qk.orgAccountJobs(loginId), queryFn: () => api.org.getAccountJobs(loginId) })
