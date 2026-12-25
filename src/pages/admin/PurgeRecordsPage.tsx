import { useState } from 'react'
import type { PurgeReason, PurgeRecordQuery, PurgeS3Status } from '@/api/types'
import { usePurgeRecords } from '@/api/queries'
import { PageHeading, Panel } from '@/components/backoffice'
import { Badge, Pagination, Query } from '@/components/ui'
import {
  dateTime,
  number,
  purgeReasonLabel,
  purgeS3StatusLabel,
  purgeS3StatusTone,
  purgeTargetTypeLabel,
} from '@/lib/format'

const REASON_OPTIONS: PurgeReason[] = [
  'DELETE_REQUEST',
  'ADMIN',
  'WITHDRAWAL',
  'CONTRACT_END',
  'RETENTION',
]

const S3_STATUS_OPTIONS: PurgeS3Status[] = ['PENDING', 'DONE', 'DEFERRED_SHARED', 'FAILED']

const PAGE_SIZE = 50

export function PurgeRecordsPage() {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [reason, setReason] = useState<PurgeReason | ''>('')
  const [s3Status, setS3Status] = useState<PurgeS3Status | ''>('')
  const [jobId, setJobId] = useState('')
  const [page, setPage] = useState(0)

  const [applied, setApplied] = useState<Omit<PurgeRecordQuery, 'page' | 'size'>>({})

  const records = usePurgeRecords({
    ...applied,
    page,
    size: PAGE_SIZE,
  })

  const applySearch = (e: React.FormEvent) => {
    e.preventDefault()
    setPage(0)
    setApplied({
      from: from || undefined,
      to: to || undefined,
      reason: reason || undefined,
      s3Status: s3Status || undefined,
      jobId: jobId.trim() || undefined,
    })
  }

  const resetFilters = () => {
    setFrom('')
    setTo('')
    setReason('')
    setS3Status('')
    setJobId('')
    setPage(0)
    setApplied({})
  }

  return (
    <>
      <PageHeading
        title="파기 기록"
        description="작업·문의·접속 정보·게시판 글·동의 기록의 파기 이력과 저장소 삭제 상태를 확인합니다."
        actions={
          <button
            type="button"
            className="btn"
            disabled={records.isFetching}
            onClick={() => void records.refetch()}
          >
            새로고침
          </button>
        }
      />

      <form className="bo-filters" onSubmit={applySearch}>
        <label>
          시작일 (KST)
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          종료일 (KST)
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label>
          사유
          <select value={reason} onChange={(e) => setReason(e.target.value as PurgeReason | '')}>
            <option value="">전체</option>
            {REASON_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {purgeReasonLabel[opt]}
              </option>
            ))}
          </select>
        </label>
        <label>
          저장소 상태
          <select
            value={s3Status}
            onChange={(e) => setS3Status(e.target.value as PurgeS3Status | '')}
          >
            <option value="">전체</option>
            {S3_STATUS_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {purgeS3StatusLabel[opt]}
              </option>
            ))}
          </select>
        </label>
        <label>
          작업 ID
          <input
            value={jobId}
            onChange={(e) => setJobId(e.target.value)}
            placeholder="job_..."
          />
        </label>
        <button className="btn btn--primary" type="submit">
          조건 조회
        </button>
        <button className="btn" type="button" onClick={resetFilters}>
          초기화
        </button>
      </form>

      <Query state={records} rows={5}>
        {(data) => (
          <Panel
            title={`파기 기록 (${number(data.totalElements)}건)`}
            note="저장소 상태가 실패인 항목은 재시도 횟수와 마지막 오류를 함께 확인하세요."
          >
            <div className="bo-table-wrap">
              <table className="bo-table">
                <thead>
                  <tr>
                    <th>번호</th>
                    <th>요청 시각</th>
                    <th>대상 종류</th>
                    <th>대상 ID</th>
                    <th>기관</th>
                    <th>사유</th>
                    <th>요청자</th>
                    <th>저장소 상태</th>
                    <th>완료 시각</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((row) => {
                    const failed = row.s3Status === 'FAILED'
                    return (
                      <tr
                        key={row.id}
                        style={
                          failed
                            ? {
                                background: 'rgba(220, 38, 38, 0.08)',
                                borderLeft: '3px solid var(--danger, #dc2626)',
                              }
                            : undefined
                        }
                      >
                        <td className="num">#{row.id}</td>
                        <td>{dateTime(row.requestedAt)}</td>
                        <td>{purgeTargetTypeLabel[row.targetType] ?? row.targetType}</td>
                        <td className="num" style={{ wordBreak: 'break-all' }}>
                          {row.targetId || '-'}
                        </td>
                        <td>{row.organizationName ?? '-'}</td>
                        <td>{purgeReasonLabel[row.reason] ?? row.reason}</td>
                        <td>
                          {row.requestedByLoginId ??
                            (row.requestedBy === 'SYSTEM' ? '자동 파기' : (row.requestedBy ?? '-'))}
                        </td>
                        <td>
                          <Badge tone={purgeS3StatusTone(row.s3Status)}>
                            {purgeS3StatusLabel[row.s3Status] ?? row.s3Status}
                          </Badge>
                          {failed && (
                            <div
                              style={{
                                marginTop: 4,
                                color: 'var(--danger, #dc2626)',
                                fontSize: 12,
                                fontWeight: 600,
                              }}
                            >
                              시도 {row.s3Attempts}회
                              {row.s3LastError ? ` · ${row.s3LastError}` : ''}
                            </div>
                          )}
                        </td>
                        <td>{row.completedAt ? dateTime(row.completedAt) : '-'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              {data.items.length === 0 && (
                <p className="bo-empty">조건에 맞는 파기 기록이 없습니다.</p>
              )}
            </div>
            <Pagination
              currentPage={data.page + 1}
              totalPages={data.totalPages}
              onPageChange={(next) => setPage(next - 1)}
            />
          </Panel>
        )}
      </Query>
    </>
  )
}
