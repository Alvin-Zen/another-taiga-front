import { ExternalLink, Plus, Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Avatar, Button, Icon } from '../../../components/ui';
import { useI18n } from '../../../i18n';
import { isEditableTarget } from '../../command-palette';
import type { IssueCreateInput, IssueItem, IssuePatch, IssuesProject } from '../types';
import { IssueFormDialog } from './IssueFormDialog';
import '../issues.css';

export interface IssuesWorkspaceProps {
  project: IssuesProject;
  issues: IssueItem[];
  activePeekRef?: number | null;
  legacyModulesUrl?: string | null;
  onSelectIssue: (issueRef: number) => void;
  onCreateIssue: (input: IssueCreateInput) => Promise<void>;
  onPatchIssue: (issueId: number, patch: IssuePatch) => Promise<IssueItem>;
}

export function IssuesWorkspace({
  project,
  issues,
  activePeekRef = null,
  legacyModulesUrl = null,
  onSelectIssue,
  onCreateIssue,
  onPatchIssue,
}: IssuesWorkspaceProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [assigneeFilter, setAssigneeFilter] = useState('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);

  const filteredIssues = useMemo(() => {
    const needle = query.trim().toLowerCase().replace(/^#/, '');
    return issues.filter((item) => {
      if (needle) {
        const matchesRef = String(item.ref).includes(needle);
        const matchesSubject = item.subject.toLowerCase().includes(needle);
        if (!matchesRef && !matchesSubject) return false;
      }
      if (statusFilter !== 'all' && String(item.statusId) !== statusFilter) return false;
      if (typeFilter !== 'all' && String(item.typeId) !== typeFilter) return false;
      if (priorityFilter !== 'all' && String(item.priorityId) !== priorityFilter) return false;
      if (severityFilter !== 'all' && String(item.severityId) !== severityFilter) return false;
      if (assigneeFilter === 'unassigned' && item.assignedToId !== null) return false;
      if (
        assigneeFilter !== 'all' &&
        assigneeFilter !== 'unassigned' &&
        String(item.assignedToId) !== assigneeFilter
      ) {
        return false;
      }
      return true;
    });
  }, [issues, query, statusFilter, typeFilter, priorityFilter, severityFilter, assigneeFilter]);

  const hasActiveFilters =
    query.trim().length > 0 ||
    statusFilter !== 'all' ||
    typeFilter !== 'all' ||
    priorityFilter !== 'all' ||
    severityFilter !== 'all' ||
    assigneeFilter !== 'all';

  function handleClearFilters() {
    setQuery('');
    setStatusFilter('all');
    setTypeFilter('all');
    setPriorityFilter('all');
    setSeverityFilter('all');
    setAssigneeFilter('all');
  }

  useEffect(() => {
    setActiveIndex((prev) =>
      filteredIssues.length === 0 ? 0 : Math.min(prev, filteredIssues.length - 1)
    );
  }, [filteredIssues.length]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (createOpen || isEditableTarget(event.target)) return;
      if (filteredIssues.length === 0) return;

      const key = event.key.toLowerCase();
      if (key === 'j') {
        event.preventDefault();
        setActiveIndex((prev) => Math.min(prev + 1, filteredIssues.length - 1));
      } else if (key === 'k') {
        event.preventDefault();
        setActiveIndex((prev) => Math.max(prev - 1, 0));
      } else if (key === 'enter' || key === ' ') {
        const current = filteredIssues[activeIndex];
        if (!current) return;
        event.preventDefault();
        onSelectIssue(current.ref);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeIndex, createOpen, filteredIssues, onSelectIssue]);

  return (
    <div className="issues-workspace" data-testid="issues-workspace">
      <div className="issues-header">
        <div className="issues-header-copy">
          <h1 className="issues-title">{t('issues.title')}</h1>
          <span className="issues-count">
            {filteredIssues.length} / {issues.length}
          </span>
        </div>
        <Button
          type="button"
          size="sm"
          variant="primary"
          onClick={() => setCreateOpen(true)}
          leadingIcon={<Icon icon={Plus} size={13} textWeight={600} />}
        >
          <span>{t('issues.newIssue')}</span>
        </Button>
      </div>

      <div className="issues-toolbar" role="search" aria-label={t('issues.searchLabel')}>
        <div className="issues-search-wrap">
          <Icon icon={Search} size={13} textWeight={500} className="issues-search-icon" />
          <input
            type="search"
            className="issues-search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('issues.searchPlaceholder')}
            aria-label={t('issues.searchLabel')}
          />
          {query && (
            <button
              type="button"
              className="issues-search-clear"
              onClick={() => setQuery('')}
              aria-label={t('issues.clearFilters')}
            >
              <Icon icon={X} size={12} textWeight={500} />
            </button>
          )}
        </div>

        <select
          className="issues-filter-select"
          aria-label={t('issues.filterStatus')}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">
            {t('issues.filterStatus')}: {t('issues.filterAll')}
          </option>
          {project.statuses.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.name}
            </option>
          ))}
        </select>

        <select
          className="issues-filter-select"
          aria-label={t('issues.filterType')}
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
        >
          <option value="all">
            {t('issues.filterType')}: {t('issues.filterAll')}
          </option>
          {project.types.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.name}
            </option>
          ))}
        </select>

        <select
          className="issues-filter-select"
          aria-label={t('issues.filterSeverity')}
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
        >
          <option value="all">
            {t('issues.filterSeverity')}: {t('issues.filterAll')}
          </option>
          {project.severities.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.name}
            </option>
          ))}
        </select>

        <select
          className="issues-filter-select"
          aria-label={t('issues.filterPriority')}
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
        >
          <option value="all">
            {t('issues.filterPriority')}: {t('issues.filterAll')}
          </option>
          {project.priorities.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.name}
            </option>
          ))}
        </select>

        <select
          className="issues-filter-select"
          aria-label={t('issues.filterAssignee')}
          value={assigneeFilter}
          onChange={(e) => setAssigneeFilter(e.target.value)}
        >
          <option value="all">
            {t('issues.filterAssignee')}: {t('issues.filterAll')}
          </option>
          <option value="unassigned">{t('common.unassigned')}</option>
          {project.members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.fullName}
            </option>
          ))}
        </select>

        {hasActiveFilters && (
          <Button type="button" size="sm" variant="ghost" onClick={handleClearFilters}>
            <span>{t('issues.clearFilters')}</span>
          </Button>
        )}
      </div>

      {!project.isIssuesActivated && (
        <div className="issues-inactive-banner" role="status">
          <span>{t('issues.inactiveNotice')}</span>
          {legacyModulesUrl && (
            <a
              href={legacyModulesUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="ui-btn"
              data-variant="secondary"
              data-size="sm"
              data-trailing-icon="true"
            >
              <span>{t('issues.openLegacyModules')}</span>
              <Icon icon={ExternalLink} size={12} textWeight={500} directional />
            </a>
          )}
        </div>
      )}

      <div className="issues-list-scroll">
        {issues.length === 0 ? (
          <div className="issues-empty">
            <h2 className="issues-empty-title">{t('issues.emptyTitle')}</h2>
            <p className="issues-empty-desc">{t('issues.emptyDescription')}</p>
          </div>
        ) : filteredIssues.length === 0 ? (
          <div className="issues-empty">
            <h2 className="issues-empty-title">{t('issues.filteredEmptyTitle')}</h2>
            <p className="issues-empty-desc">{t('issues.filteredEmptyDescription')}</p>
            <Button type="button" size="sm" variant="secondary" onClick={handleClearFilters}>
              <span>{t('issues.clearFilters')}</span>
            </Button>
          </div>
        ) : (
          <div className="issues-table" role="table" aria-label={t('issues.title')}>
            <div className="issues-col-header" role="row">
              <span role="columnheader">{t('issues.columns.ref')}</span>
              <span role="columnheader">{t('issues.columns.subject')}</span>
              <span role="columnheader">{t('issues.columns.type')}</span>
              <span role="columnheader">{t('issues.columns.severity')}</span>
              <span role="columnheader">{t('issues.columns.priority')}</span>
              <span role="columnheader">{t('issues.columns.status')}</span>
              <span role="columnheader">{t('issues.columns.assignee')}</span>
            </div>

            {filteredIssues.map((issue, idx) => (
              <div
                key={issue.id}
                role="row"
                className="issue-row"
                data-issue-ref={issue.ref}
                data-active={idx === activeIndex ? 'true' : 'false'}
                data-peek={activePeekRef === issue.ref ? 'true' : 'false'}
                onMouseEnter={() => setActiveIndex(idx)}
              >
                <span role="cell" className="issue-ref-cell">
                  #{issue.ref}
                </span>

                <span role="cell" style={{ minWidth: 0 }}>
                  <button
                    type="button"
                    className="issue-subject-btn"
                    onClick={() => onSelectIssue(issue.ref)}
                  >
                    <span className="issue-subject-text">{issue.subject}</span>
                    {issue.isBlocked && (
                      <span className="issue-blocked-badge">{t('issues.blockedBadge')}</span>
                    )}
                  </button>
                </span>

                <span role="cell">
                  {issue.typeName ? (
                    <span className="issue-pill">
                      {issue.typeColor && (
                        <span
                          className="issue-dot"
                          style={{ background: issue.typeColor }}
                          aria-hidden="true"
                        />
                      )}
                      {issue.typeName}
                    </span>
                  ) : (
                    '—'
                  )}
                </span>

                <span role="cell">
                  {issue.severityName ? (
                    <span className="issue-pill">
                      {issue.severityColor && (
                        <span
                          className="issue-dot"
                          style={{ background: issue.severityColor }}
                          aria-hidden="true"
                        />
                      )}
                      {issue.severityName}
                    </span>
                  ) : (
                    '—'
                  )}
                </span>

                <span role="cell">
                  {issue.priorityName ? (
                    <span className="issue-pill">
                      {issue.priorityColor && (
                        <span
                          className="issue-dot"
                          style={{ background: issue.priorityColor }}
                          aria-hidden="true"
                        />
                      )}
                      {issue.priorityName}
                    </span>
                  ) : (
                    '—'
                  )}
                </span>

                <span role="cell">
                  <select
                    className="issue-status-select"
                    aria-label={`${t('issues.columns.status')} #${issue.ref}`}
                    value={issue.statusId ?? ''}
                    onChange={(e) => {
                      const nextStatus = e.target.value ? Number(e.target.value) : null;
                      void onPatchIssue(issue.id, { version: issue.version, status: nextStatus });
                    }}
                  >
                    {project.statuses.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.name}
                      </option>
                    ))}
                  </select>
                </span>

                <span role="cell" className="issue-assignee-cell">
                  {issue.assignedToName ? (
                    <>
                      <Avatar
                        name={issue.assignedToName}
                        src={issue.assignedToPhoto ?? undefined}
                        size={20}
                      />
                      <span className="issue-assignee-name">{issue.assignedToName}</span>
                    </>
                  ) : (
                    <span className="issue-assignee-name">{t('common.unassigned')}</span>
                  )}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <IssueFormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        project={project}
        onCreate={onCreateIssue}
      />
    </div>
  );
}
