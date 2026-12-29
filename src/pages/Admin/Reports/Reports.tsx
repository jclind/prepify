import React, { FC, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import RecipeImage from 'src/Components/RecipeImage/RecipeImage'
import {
  useQuery,
  useMutation,
  useQueryClient,
  keepPreviousData,
} from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { AdminReportType, ReportStatus } from 'types'
import ReportAPI from 'src/api/reports'
import AdminAPI from 'src/api/admin'
import SavedFilterBar from 'src/Components/SavedFilters/SavedFilterBar'
import ClassifierNote from 'src/Components/ClassifierNote/ClassifierNote'
import { formatClassifier } from 'src/util/formatClassifier'
import {
  RECIPE_APPROVED,
  RECIPE_APPROVE_ERROR,
  REPORTS_BULK_UPDATE_ERROR,
  REPORT_UPDATE_ERROR,
  reportsBulkUpdated,
  reportUpdated,
} from 'src/util/toastMessages'
import './Reports.scss'

type StatusFilter = ReportStatus | 'all'

const STATUS_TABS: { value: StatusFilter; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' },
  { value: 'all', label: 'All' },
]

// The server caps perPage at 50 for this route.
const PER_PAGE = 50

const Reports: FC = () => {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('open')
  const [page, setPage] = useState(0)
  // Ids of reports ticked for a bulk resolve/dismiss sweep. Only open reports
  // are selectable; switching tabs or pages clears the selection.
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const queryClient = useQueryClient()

  const { data, isPending, isError, isSuccess, isPlaceholderData } = useQuery({
    queryKey: ['admin-reports', statusFilter, page],
    queryFn: () =>
      ReportAPI.listReports({
        status: statusFilter === 'all' ? undefined : statusFilter,
        page,
        perPage: PER_PAGE,
      }),
    // Keep the current page on screen while the next one loads.
    placeholderData: keepPreviousData,
  })

  const totalCount = data?.totalCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / PER_PAGE))

  // Step back if the last page empties out (e.g. its only report was closed).
  // Only from a real answer for this page: a failed fetch has no count, and
  // stepping back on it would hide the error behind page 1.
  useEffect(() => {
    if (!isSuccess || isPlaceholderData) return
    if (page > 0 && page >= totalPages) {
      setPage(totalPages - 1)
      setSelected(new Set())
    }
  }, [page, totalPages, isSuccess, isPlaceholderData])

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ['admin-reports'] })

  const goToPage = (next: number) => {
    setPage(next)
    setSelected(new Set())
  }

  const changeTab = (value: StatusFilter) => {
    setStatusFilter(value)
    goToPage(0)
  }

  const toggleSelect = (id: string) =>
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  // Whether the reported recipe is sitting on an automated hold (pending_review).
  // These need Approve/Take down, NOT a bare Resolve/Dismiss (which would strand
  // the recipe invisible — the bug this action fixes), so they're also excluded
  // from the bulk-action selection below.
  const isTargetPendingReview = (report: AdminReportType) =>
    report.targetType === 'recipe' &&
    report.target.recipe?.status === 'pending_review'

  // Only non-held open reports are bulk-selectable; a bulk Dismiss must never be
  // able to strand an auto-held recipe.
  const openReports = (data?.reports || []).filter(
    r => r.status === 'open' && !isTargetPendingReview(r)
  )
  const allOpenSelected =
    openReports.length > 0 && openReports.every(r => selected.has(r._id))
  const selectedIds = openReports.filter(r => selected.has(r._id)).map(r => r._id)

  const toggleSelectAll = () =>
    setSelected(
      allOpenSelected ? new Set() : new Set(openReports.map(r => r._id))
    )

  // Resolve/dismiss every selected report in one request. selectedIds comes from
  // the CURRENT selectable set rather than the raw `selected` snapshot: a report
  // selected while active but auto-held since (its checkbox is now hidden) would
  // otherwise still ride along and let a bulk dismiss strand the held recipe.
  const bulkMutation = useMutation({
    mutationFn: ({ status }: { status: 'resolved' | 'dismissed' }) =>
      ReportAPI.bulkResolve(selectedIds, status),
    onSuccess: (res, vars) => {
      toast.success(reportsBulkUpdated(res.updated, vars.status))
      setSelected(new Set())
      invalidate()
    },
    onError: () => toast.error(REPORTS_BULK_UPDATE_ERROR),
  })

  // Resolve / dismiss a report (does not itself change the content).
  const resolveMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'resolved' | 'dismissed' }) =>
      ReportAPI.resolveReport(id, status),
    onSuccess: (_d, vars) => {
      toast.success(reportUpdated(vars.status))
      invalidate()
    },
    onError: () => toast.error(REPORT_UPDATE_ERROR),
  })

  // Take the reported content down, then close the report as resolved.
  const takedownMutation = useMutation({
    mutationFn: async (report: AdminReportType) => {
      // recipeId is present on every recipe/review report (the only targets the
      // Take down button is offered for; user reports have none).
      const { recipeId } = report
      if (report.targetType === 'recipe' && recipeId) {
        await ReportAPI.setRecipeModeration(recipeId, 'hidden')
      } else if (report.targetType === 'review' && recipeId) {
        if (!report.reportedUid) throw new Error('Review report has no reportedUid')
        await ReportAPI.setReviewModeration(recipeId, report.reportedUid, true)
      }
      await ReportAPI.resolveReport(report._id, 'resolved')
    },
    onSuccess: () => {
      toast.success('Content taken down and report resolved.')
      invalidate()
    },
    onError: () => toast.error('Could not take the content down.'),
  })

  // Bring previously-hidden content back. Leaves the report's status as-is.
  const restoreMutation = useMutation({
    mutationFn: async (report: AdminReportType) => {
      const { recipeId } = report
      if (report.targetType === 'recipe' && recipeId) {
        await ReportAPI.setRecipeModeration(recipeId, 'active')
      } else if (report.targetType === 'review' && recipeId) {
        if (!report.reportedUid) throw new Error('Review report has no reportedUid')
        await ReportAPI.setReviewModeration(recipeId, report.reportedUid, false)
      }
    },
    onSuccess: () => {
      toast.success('Content restored.')
      invalidate()
    },
    onError: () => toast.error('Could not restore the content.'),
  })

  // Approve an auto-held recipe: publish it AND dismiss its open automod report in
  // one server call. The only path that actually clears a pending_review hold — a
  // bare Dismiss would close the report but leave the recipe invisible forever.
  const approveMutation = useMutation({
    // Approve is only ever offered on a pending_review recipe report, which
    // always carries a recipeId.
    mutationFn: (report: AdminReportType) =>
      AdminAPI.approveRecipe(report.recipeId as string),
    onSuccess: () => {
      toast.success(RECIPE_APPROVED)
      invalidate()
    },
    onError: () => toast.error(RECIPE_APPROVE_ERROR),
  })

  // Whether the reported target is currently hidden (from the queue's snapshot).
  const isTargetHidden = (report: AdminReportType) =>
    report.targetType === 'recipe'
      ? report.target.recipe?.status === 'hidden'
      : report.target.review?.moderationHidden === true

  // A legacy review report has no reportedUid. Its handle may belong to a
  // different account now, so the queue can't tell whose review it means.
  const isLegacyReview = (report: AdminReportType) =>
    report.targetType === 'review' && !report.reportedUid
  const LEGACY_REVIEW_HINT =
    "This report predates account ids, so the queue can't tell whose review it is. Check the review by hand."

  // Take-down button is offered both for a held recipe and a plain open report, so
  // render it once here rather than duplicating the markup across both branches.
  const takedownButton = (report: AdminReportType) => (
    <button
      className='action takedown'
      disabled={busy || isLegacyReview(report)}
      title={isLegacyReview(report) ? LEGACY_REVIEW_HINT : undefined}
      onClick={() => takedownMutation.mutate(report)}
    >
      Take down
    </button>
  )

  const busy =
    resolveMutation.isPending ||
    takedownMutation.isPending ||
    restoreMutation.isPending ||
    approveMutation.isPending ||
    bulkMutation.isPending

  const renderPreview = (report: AdminReportType) => {
    const { target } = report
    if (report.targetType === 'user') {
      // A user report has no recipe/review snapshot — link straight to the
      // reported profile so an admin can review it (and act from /admin/users).
      return (
        <div className='preview user-preview'>
          <div className='preview-body'>
            <div className='preview-meta'>
              Reported user:{' '}
              <Link to={`/u/${report.reportedUsername}`} className='preview-title'>
                @{report.reportedUsername}
              </Link>
            </div>
          </div>
        </div>
      )
    }
    if (report.targetType === 'recipe') {
      if (!target.recipe) {
        return <span className='preview-missing'>Recipe no longer exists.</span>
      }
      return (
        <div className='preview recipe-preview'>
          {target.recipe.recipeImage && (
            <RecipeImage
              src={target.recipe.recipeImage}
              sizes='56px'
              alt=''
              className='preview-thumb'
            />
          )}
          <div className='preview-body'>
            <Link to={`/recipes/${report.recipeId}`} className='preview-title'>
              {target.recipe.title || 'Untitled recipe'}
            </Link>
            {target.recipe.status === 'hidden' && (
              <span className='hidden-pill'>Hidden</span>
            )}
          </div>
        </div>
      )
    }
    // review
    if (!target.review) {
      return <span className='preview-missing'>Review no longer exists.</span>
    }
    return (
      <div className='preview review-preview'>
        <div className='preview-body'>
          <div className='preview-meta'>
            Review by <strong>@{report.reportedUsername}</strong> on{' '}
            <Link to={`/recipes/${report.recipeId}`}>this recipe</Link>
            {target.review.moderationHidden && (
              <span className='hidden-pill'>Hidden</span>
            )}
          </div>
          <blockquote className='preview-text'>
            “{target.review.reviewText || '(no text)'}”
          </blockquote>
        </div>
      </div>
    )
  }

  return (
    <div className='admin-reports'>
      <header className='admin-reports-head'>
        <h1>Reports</h1>
        {data && (
          <span className='open-count'>{data.openCount} open</span>
        )}
      </header>

      <div className='status-tabs'>
        {STATUS_TABS.map(tab => (
          <button
            key={tab.value}
            className={statusFilter === tab.value ? 'tab active' : 'tab'}
            onClick={() => changeTab(tab.value)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <SavedFilterBar<{ status: StatusFilter }>
        page='reports'
        current={{ status: statusFilter }}
        onApply={f => changeTab(f.status)}
      />

      {openReports.length > 0 && (
        <div className='bulk-bar'>
          <label className='bulk-select-all'>
            <input
              type='checkbox'
              checked={allOpenSelected}
              onChange={toggleSelectAll}
            />
            {selectedIds.length > 0
              ? `${selectedIds.length} selected`
              : `Select all ${openReports.length} open${
                  totalPages > 1 ? ' on this page' : ''
                }`}
          </label>
          {selectedIds.length > 0 && (
            <div className='bulk-actions'>
              <button
                className='action resolve'
                disabled={busy}
                onClick={() => bulkMutation.mutate({ status: 'resolved' })}
              >
                Resolve selected
              </button>
              <button
                className='action dismiss'
                disabled={busy}
                onClick={() => bulkMutation.mutate({ status: 'dismissed' })}
              >
                Dismiss selected
              </button>
            </div>
          )}
        </div>
      )}

      {isPending ? (
        <p className='reports-state'>Loading reports…</p>
      ) : isError ? (
        <p className='reports-state error'>Failed to load reports.</p>
      ) : data.reports.length === 0 ? (
        <p className='reports-state'>No {statusFilter === 'all' ? '' : statusFilter} reports.</p>
      ) : (
        <ul className='reports-list'>
          {data.reports.map(report => (
            <li key={report._id} className='report-card'>
              {report.status === 'open' && !isTargetPendingReview(report) && (
                <input
                  type='checkbox'
                  className='report-select'
                  checked={selected.has(report._id)}
                  onChange={() => toggleSelect(report._id)}
                  aria-label='Select report for bulk action'
                />
              )}
              <div className='report-main'>
                <div className='report-tags'>
                  <span className={`type-pill ${report.targetType}`}>
                    {report.targetType}
                  </span>
                  <span className='reason-pill'>
                    {report.reason.replace(/_/g, ' ')}
                  </span>
                  <span className={`status-pill ${report.status}`}>
                    {report.status}
                  </span>
                  {report.source === 'automod' && (
                    <span
                      className='automod-pill'
                      title='Filed automatically by the content-moderation system'
                    >
                      Automod
                    </span>
                  )}
                </div>

                {report.classifier && (
                  <ClassifierNote className='report-classifier'>
                    Auto-flagged: {formatClassifier(report.classifier)}
                  </ClassifierNote>
                )}

                {renderPreview(report)}

                {report.details && (
                  <p className='report-details'>“{report.details}”</p>
                )}
                <p className='report-foot'>
                  Reported {new Date(report.createdAt).toLocaleString()}
                </p>
              </div>

              {(report.status === 'open' || isTargetHidden(report)) && (
                <div className='report-actions'>
                  {isTargetPendingReview(report) ? (
                    // Auto-held recipe: the two terminal choices are publish or
                    // hide, both of which close the report. A bare Resolve/Dismiss
                    // is intentionally omitted — it would strand the recipe in
                    // pending_review (invisible to the public) forever.
                    <>
                      <button
                        className='action approve'
                        disabled={busy}
                        onClick={() => approveMutation.mutate(report)}
                      >
                        Approve
                      </button>
                      {takedownButton(report)}
                    </>
                  ) : (
                    <>
                      {isTargetHidden(report) ? (
                        <button
                          className='action restore'
                          disabled={busy || isLegacyReview(report)}
                          title={isLegacyReview(report) ? LEGACY_REVIEW_HINT : undefined}
                          onClick={() => restoreMutation.mutate(report)}
                        >
                          Restore
                        </button>
                      ) : (
                        // No inline take-down for a user report — user
                        // moderation (suspend/ban) lives on /admin/users; the
                        // queue only closes the report.
                        report.status === 'open' &&
                        report.targetType !== 'user' &&
                        takedownButton(report)
                      )}
                      {report.status === 'open' && (
                        <>
                          <button
                            className='action resolve'
                            disabled={busy}
                            onClick={() =>
                              resolveMutation.mutate({ id: report._id, status: 'resolved' })
                            }
                          >
                            Resolve
                          </button>
                          <button
                            className='action dismiss'
                            disabled={busy}
                            onClick={() =>
                              resolveMutation.mutate({ id: report._id, status: 'dismissed' })
                            }
                          >
                            Dismiss
                          </button>
                        </>
                      )}
                    </>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {data && !isError && totalPages > 1 && (
        <div className='reports-pagination'>
          <span className='page-info'>
            Showing {page * PER_PAGE + 1}–
            {Math.min((page + 1) * PER_PAGE, totalCount)} of {totalCount}
          </span>
          <div className='page-controls'>
            <button
              className='page-btn'
              disabled={page === 0}
              onClick={() => goToPage(Math.max(0, page - 1))}
            >
              Previous
            </button>
            <span className='page-indicator'>
              Page {page + 1} of {totalPages}
            </span>
            <button
              className='page-btn'
              disabled={page >= totalPages - 1}
              onClick={() => goToPage(page + 1)}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default Reports
