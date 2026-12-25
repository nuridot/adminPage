import { useState } from 'react'
import { useParams } from 'react-router-dom'
import type { LayoutType, ManualPurgeReason } from '@/api/types'
import { ApiError } from '@/api/http/client'
import { useJob, usePurgeJob } from '@/api/queries'
import { Modal } from '@/components/Modal'
import { useToast } from '@/components/Toast'
import { Badge, Card, Def, Defs, Loading, queryFallback } from '@/components/ui'
import { WindowShell } from '@/layouts/WindowShell'
import {
  dateTime,
  duration,
  elapsedSec,
  jobStatusText,
  jobStatusTone,
  layoutLabel,
  number,
  pageStatusLabel,
  pageStatusTone,
  purgeReasonLabel,
  purgeS3StatusLabel,
  purgeS3StatusTone,
  won,
} from '@/lib/format'
import { clientBrowserText, clientOsText } from '@/lib/userAgent'
import { openWindow } from '@/lib/openWindow'

/**
 * AD-T1-4 · 작업 상세 (새 창, T1-3 의 [상세 보기])
 *
 * GET /api/admin/jobs/{jobId}
 * 누가 어디서 언제 올렸는지 남깁니다 — 오류 문의가 왔을 때 환경을 재현하는 근거입니다.
 * 우리 원가와 고객 크레딧을 나란히 둡니다. 서로 다른 값이라 붙여 두어야 헷갈리지 않습니다.
 */
export function JobDetailWindow() {
  const { jobId = '' } = useParams()
  const job = useJob(jobId)
  const purgeJob = usePurgeJob(jobId)
  const toast = useToast()

  const [purgeOpen, setPurgeOpen] = useState(false)
  const [reason, setReason] = useState<ManualPurgeReason>('DELETE_REQUEST')
  const [note, setNote] = useState('')
  const [purgeError, setPurgeError] = useState('')

  // 에러·중단(오프라인)을 로딩보다 먼저 봅니다 — 이유 없이 스켈레톤만 도는 걸 막습니다.
  const fallback = queryFallback(job, 6)
  if (fallback || !job.data) {
    return <div className="window">{fallback ?? <Loading rows={6} />}</div>
  }

  const data = job.data
  const { processing, request } = data
  const isPurged = Boolean(data.purgedAt)
  const seconds = elapsedSec(processing.startedAt, processing.finishedAt)
  const perPage = processing.costKrw !== null && processing.totalPages > 0
    ? processing.costKrw / processing.totalPages
    : null

  const confirmPurge = () => {
    setPurgeError('')
    purgeJob.mutate(
      { reason, note: note.trim() || undefined },
      {
        onSuccess: (res) => {
          if (res.alreadyPurged) {
            toast('이미 파기된 작업입니다')
          } else {
            toast('작업을 삭제(파기)했습니다.')
          }
          setPurgeOpen(false)
          setNote('')
        },
        onError: (err) => {
          const message =
            err instanceof ApiError && err.code === 'JOB4010'
              ? '변환 중인 작업은 삭제할 수 없습니다'
              : err instanceof ApiError && err.code === 'JOB4001'
                ? '없는 작업입니다'
                : err instanceof Error
                  ? err.message
                  : '작업을 삭제하지 못했습니다.'
          setPurgeError(message)
          toast(message)
        },
      },
    )
  }

  return (
    <WindowShell
      title={data.fileName}
      badge={
        <>
          <Badge tone={jobStatusTone({ status: data.status, failedPages: processing.failedPages })}>
            {jobStatusText({
              status: data.status,
              totalPages: processing.totalPages,
              failedPages: processing.failedPages,
            })}
          </Badge>
          {isPurged && (
            <>
              {' '}
              <Badge tone="danger">파기됨</Badge>
            </>
          )}
        </>
      }
      actions={
        !isPurged ? (
          <button
            type="button"
            className="btn btn--danger"
            onClick={() => {
              setPurgeError('')
              setPurgeOpen(true)
            }}
          >
            작업 삭제
          </button>
        ) : undefined
      }
    >
      {isPurged && (
        <Card title="파기 요약">
          <Defs>
            <Def label="파기 시각">{dateTime(data.purgedAt)}</Def>
            {data.purge && (
              <>
                <Def label="파기 기록 번호">#{data.purge.recordId}</Def>
                <Def label="사유">{purgeReasonLabel[data.purge.reason] ?? data.purge.reason}</Def>
                <Def label="요청자">
                  {data.purge.requestedByLoginId ??
                    (data.purge.requestedBy === 'SYSTEM'
                      ? '자동 파기'
                      : (data.purge.requestedBy ?? '-'))}
                </Def>
                <Def label="요청 시각">{dateTime(data.purge.requestedAt)}</Def>
                <Def label="저장소 상태">
                  <Badge tone={purgeS3StatusTone(data.purge.s3Status)}>
                    {purgeS3StatusLabel[data.purge.s3Status] ?? data.purge.s3Status}
                  </Badge>
                </Def>
                <Def label="완료 시각">
                  {data.purge.completedAt ? dateTime(data.purge.completedAt) : '-'}
                </Def>
              </>
            )}
          </Defs>
        </Card>
      )}

      <div className="grid-2">
        <Card title="요청 정보">
          <Defs>
            <Def label="계정">
              {request.loginId}
              {request.alias ? ` · ${request.alias}` : ''}
            </Def>
            <Def label="기관">{request.orgName || '-'}</Def>
            <Def label="요청 시각">{dateTime(request.requestedAt)}</Def>
            {/* 위치는 서버가 GeoIP 로 붙여 줍니다. 사설 IP·조회 실패·보유기간 경과(파기)면 - 로 적습니다. */}
            <Def label="IP">
              {[request.clientIp, request.clientLocation].filter(Boolean).join(' · ') || '-'}
            </Def>
            <Def label="운영체제">{clientOsText(request) ?? '-'}</Def>
            <Def label="브라우저">{clientBrowserText(request) ?? '-'}</Def>
            {request.clientUserAgent && (
              <Def label="User-Agent">
                <span style={{ fontSize: 12, wordBreak: 'break-all' }}>{request.clientUserAgent}</span>
              </Def>
            )}
          </Defs>
        </Card>

        <Card title="처리 · 비용">
          <Defs>
            <Def label="쪽수">
              {processing.totalPages}쪽 · 성공 {processing.successPages} · 실패 {processing.failedPages}
            </Def>
            <Def label="소요">
              {duration(seconds)}
              {seconds !== null && processing.totalPages > 0
                ? ` · 쪽당 ${(seconds / processing.totalPages).toFixed(1)}초`
                : ''}
            </Def>
            <Def label="원가">
              {processing.costKrw === null ? '—' : won(processing.costKrw)}
              {perPage === null ? '' : ` · 쪽당 ${won(perPage)}`}
              {processing.costUncertain ? ' (일부 미계상)' : ''}
            </Def>
            {/* 크레딧은 고객에게서 차감하는 값, 원가는 우리가 쓴 비용입니다. */}
            <Def label="크레딧">{number(processing.credits)} 크레딧 차감</Def>
            <Def label="레이아웃">
              {(Object.keys(layoutLabel) as LayoutType[])
                .filter((type) => (processing.layoutCounts[type] ?? 0) > 0)
                .map((type) => `${layoutLabel[type]} ${processing.layoutCounts[type]}`)
                .join(' · ') || '—'}
            </Def>
          </Defs>
        </Card>
      </div>

      <Card
        title="쪽별 결과"
        actions={
          !isPurged ? (
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => openWindow(`/admin/jobs/${jobId}/preview`, `preview-${jobId}`)}
            >
              변환 결과 보기
            </button>
          ) : undefined
        }
      >
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th className="table__num">쪽</th>
                <th>레이아웃</th>
                <th className="table__num">원가</th>
                <th className="table__num">크레딧</th>
                <th>상태</th>
                <th>사유</th>
              </tr>
            </thead>
            <tbody>
              {/* 서버가 주는 쪽 그대로 한 줄씩 봅니다. */}
              {[...data.pages]
                .sort((a, b) => a.pageNo - b.pageNo)
                .map((page) => {
                  const reason = page.reasons.length > 0 ? page.reasons.join(' · ') : null
                  return (
                    <tr key={page.pageNo}>
                      <td className="num">{page.pageNo}</td>
                      <td>{page.layoutType ? layoutLabel[page.layoutType] : '—'}</td>
                      <td className="table__num">
                        {page.costKrw === null ? <span className="dash">—</span> : won(page.costKrw)}
                      </td>
                      <td className="table__num">
                        {/* 실패한 쪽은 차감하지 않습니다 — 명세 §T1-4 pages[].credit */}
                        {page.credit === null ? <span className="dash">—</span> : number(page.credit)}
                      </td>
                      <td>
                        {/* NEEDS_REVIEW 는 실패가 아니라 "검토 필요" 입니다. */}
                        <Badge tone={pageStatusTone(page.status)}>
                          {pageStatusLabel[page.status] ?? page.status}
                        </Badge>
                      </td>
                      <td className={reason ? '' : 'dash'}>{reason ?? '—'}</td>
                    </tr>
                  )
                })}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal
        open={purgeOpen}
        title="작업 삭제(파기)"
        width={480}
        onClose={() => {
          if (!purgeJob.isPending) setPurgeOpen(false)
        }}
        footer={
          <>
            <button
              type="button"
              className="btn"
              disabled={purgeJob.isPending}
              onClick={() => setPurgeOpen(false)}
            >
              취소
            </button>
            <button
              type="button"
              className="btn btn--danger"
              disabled={purgeJob.isPending}
              onClick={confirmPurge}
            >
              {purgeJob.isPending ? '삭제 중…' : '영구 삭제(파기)'}
            </button>
          </>
        }
      >
        <div className="form">
          <p className="error-box" role="note">
            이 작업을 삭제(파기)하면 원본 파일과 변환 결과, 쪽별 내용 및 접속 정보가 영구 파기되며{' '}
            <strong>되돌릴 수 없습니다.</strong>
          </p>
          <div className="field">
            <span className="field__label">사유 (필수)</span>
            <select
              className="select"
              aria-label="사유"
              value={reason}
              onChange={(e) => setReason(e.target.value as ManualPurgeReason)}
            >
              <option value="DELETE_REQUEST">삭제 요청</option>
              <option value="ADMIN">운영 판단</option>
            </select>
          </div>
          <div className="field">
            <span className="field__label">메모 (선택 · 200자)</span>
            <textarea
              className="textarea"
              maxLength={200}
              placeholder="이름 · 연락처 · 메일을 적지 마세요"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <p className="card__note">이름 · 연락처 · 메일을 적지 마세요</p>
          {purgeError && (
            <p className="error-box" role="alert">
              {purgeError}
            </p>
          )}
        </div>
      </Modal>
    </WindowShell>
  )
}
