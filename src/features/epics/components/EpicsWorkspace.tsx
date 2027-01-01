import { Plus, Search, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Button,
  Icon,
  OccConflictDialog,
  type OccConflictField,
} from '../../../components/ui';
import { useI18n } from '../../../i18n';
import '../epics.css';
import { computeEpicProgress, computeThreeWayOccDiff } from '../progress';
import {
  isEditableTarget,
  isInteractiveActivatableTarget,
  isOverlayTarget,
} from '../shortcuts';
import {
  isEpicOccConflictError,
  type Epic,
  type EpicCreateInput,
  type EpicOccConflictError,
  type EpicPatch,
  type EpicsDataAdapter,
  type EpicsDensity,
  type EpicsProject,
} from '../types';
import { EpicFormDialog } from './EpicFormDialog';
import { EpicRow } from './EpicRow';

function mergePatchedEpic(existing: Epic, updated: Epic): Epic {
  if (existing.id !== updated.id) return existing;
  return {
    ...updated,
    relatedStoryIds:
      updated.relatedStoryIds.length > 0 ? updated.relatedStoryIds : existing.relatedStoryIds,
  };
}

export interface EpicsWorkspaceProps {
  project: EpicsProject;
  initialEpics: Epic[];
  initialDensity?: EpicsDensity;
  onDensityChange?: (density: EpicsDensity) => void;
  embeddedInShell?: boolean;
  activePeekRef?: number | null;
  adapter?: EpicsDataAdapter;
  showLocaleSwitch?: boolean;
}

export function EpicsWorkspace({
  project,
  initialEpics,
  initialDensity = 'compact',
  onDensityChange,
  embeddedInShell = false,
  activePeekRef,
  adapter,
  showLocaleSwitch = false,
}: EpicsWorkspaceProps) {
  const { t, locale, setLanguage } = useI18n();
  const [epics, setEpics] = useState<Epic[]>(initialEpics);
  const [density, setDensityState] = useState<EpicsDensity>(initialDensity);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [activeRef, setActiveRef] = useState<number | null>(initialEpics[0]?.ref ?? null);
  const [expandedIds, setExpandedIds] = useState<Set<number>>(() => new Set());
  const [openPicker, setOpenPicker] = useState<{
    epicId: number;
    kind: 'status' | 'assignee';
  } | null>(null);
  const [formState, setFormState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    epic: Epic | null;
  }>({ open: false, mode: 'create', epic: null });
  const [occConflict, setOccConflict] = useState<EpicOccConflictError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setEpics(initialEpics);
    setActiveRef((prev) =>
      prev !== null && initialEpics.some((item) => item.ref === prev)
        ? prev
        : (initialEpics[0]?.ref ?? null)
    );
  }, [initialEpics]);

  useEffect(() => {
    setDensityState(initialDensity);
  }, [initialDensity]);

  const setDensity = useCallback(
    (next: EpicsDensity) => {
      setDensityState(next);
      onDensityChange?.(next);
    },
    [onDensityChange]
  );

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const statusMap = useMemo(
    () => new Map(project.epicStatuses.map((status) => [status.id, status])),
    [project.epicStatuses]
  );

  const memberMap = useMemo(
    () => new Map(project.members.map((member) => [member.id, member])),
    [project.members]
  );

  const storyMap = useMemo(
    () => new Map(project.availableStories.map((story) => [story.id, story])),
    [project.availableStories]
  );

  const filteredEpics = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    return epics.filter((epic) => {
      if (statusFilter !== 'all' && String(epic.status) !== statusFilter) return false;
      if (!trimmed) return true;
      const matchesRef = `#${epic.ref}`.includes(trimmed) || String(epic.ref).includes(trimmed);
      const matchesTitle = epic.subject.toLowerCase().includes(trimmed);
      return matchesRef || matchesTitle;
    });
  }, [epics, query, statusFilter]);

  const toggleExpand = useCallback(
    (epic: Epic) => {
      const willExpand = !expandedIds.has(epic.id);
      setExpandedIds((prev) => {
        const next = new Set(prev);
        if (willExpand) {
          next.add(epic.id);
        } else {
          next.delete(epic.id);
        }
        return next;
      });
      adapter?.onPeekChange?.(willExpand ? `epic-${epic.ref}` : null);
    },
    [adapter, expandedIds]
  );

  const applyEpicUpdate = useCallback(
    async (baseEpic: Epic, patch: EpicPatch): Promise<boolean> => {
      if (Object.keys(patch).length === 0) return true;

      if (!adapter?.patchEpic) {
        setEpics((prev) =>
          prev.map((item) =>
            item.id === baseEpic.id
              ? { ...item, ...patch, version: item.version + 1 }
              : item
          )
        );
        return true;
      }

      try {
        const updated = await adapter.patchEpic(baseEpic.id, patch, baseEpic.version, baseEpic);
        setEpics((prev) => prev.map((item) => mergePatchedEpic(item, updated)));
        return true;
      } catch (error) {
        if (isEpicOccConflictError(error)) {
          const diff = computeThreeWayOccDiff(
            error.baseSnapshot,
            error.localPatch,
            error.latestServer
          );
          if (diff.disjoint) {
            const rebased = await adapter.patchEpic(
              baseEpic.id,
              diff.rebasedPatch,
              error.latestServer.version,
              error.latestServer
            );
            setEpics((prev) => prev.map((item) => mergePatchedEpic(item, rebased)));
            setNotice(t('epics.form.rebasedNotice'));
            return true;
          }
          setOccConflict({
            ...error,
            overlappingKeys: diff.overlappingKeys,
          });
          return false;
        }
        throw error;
      }
    },
    [adapter, t]
  );

  const handleCreateEpic = useCallback(
    async (input: EpicCreateInput) => {
      if (adapter?.createEpic) {
        const created = await adapter.createEpic(input);
        setEpics((prev) => [created, ...prev]);
        setActiveRef(created.ref);
        return;
      }
      const nextId = epics.reduce((max, item) => Math.max(max, item.id), 0) + 1;
      const nextRef = epics.reduce((max, item) => Math.max(max, item.ref), 0) + 1;
      const created: Epic = {
        id: nextId,
        ref: nextRef,
        subject: input.subject,
        description: input.description,
        color: input.color,
        status: input.status,
        assignedTo: input.assignedTo,
        project: input.project,
        version: 1,
        relatedStoryIds: [],
      };
      setEpics((prev) => [created, ...prev]);
      setActiveRef(created.ref);
    },
    [adapter, epics]
  );

  const handleLinkStory = useCallback(
    async (epicId: number, storyId: number) => {
      await adapter?.linkUserStory?.(epicId, storyId);
      setEpics((prev) =>
        prev.map((epic) =>
          epic.id === epicId && !epic.relatedStoryIds.includes(storyId)
            ? { ...epic, relatedStoryIds: [...epic.relatedStoryIds, storyId] }
            : epic
        )
      );
    },
    [adapter]
  );

  const handleUnlinkStory = useCallback(
    async (epicId: number, storyId: number) => {
      await adapter?.unlinkUserStory?.(epicId, storyId);
      setEpics((prev) =>
        prev.map((epic) =>
          epic.id === epicId
            ? {
                ...epic,
                relatedStoryIds: epic.relatedStoryIds.filter((id) => id !== storyId),
              }
            : epic
        )
      );
    },
    [adapter]
  );

  const handleResolveOcc = useCallback(
    async (resolved: Record<string, unknown>) => {
      if (!occConflict) return;
      const mergedPatch: EpicPatch = {
        ...occConflict.localPatch,
        ...(resolved as Partial<EpicPatch>),
      };
      const latest = occConflict.latestServer;
      setOccConflict(null);
      try {
        await applyEpicUpdate(latest, mergedPatch);
        setFormState({ open: false, mode: 'edit', epic: null });
      } catch {
        setNotice(t('epics.form.saveError'));
      }
    },
    [applyEpicUpdate, occConflict, t]
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (formState.open || occConflict) return;

      const key = event.key.toLowerCase();
      const isPeekOpen = activePeekRef !== null && activePeekRef !== undefined;
      if (key === 'escape') {
        if (openPicker) {
          setOpenPicker(null);
          return;
        }
        if (isPeekOpen) return;
        if (isEditableTarget(event.target) || isOverlayTarget(event.target)) return;
        adapter?.onPeekChange?.(null);
        return;
      }

      if (isEditableTarget(event.target) || isOverlayTarget(event.target)) return;

      if (key === 'f' || key === '/') {
        event.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (key === 'c') {
        event.preventDefault();
        setFormState({ open: true, mode: 'create', epic: null });
        return;
      }

      if (filteredEpics.length === 0) return;
      const currentIdx = filteredEpics.findIndex((item) => item.ref === activeRef);
      const activeEpic = currentIdx >= 0 ? filteredEpics[currentIdx] : filteredEpics[0];

      if (key === 'j') {
        if (isPeekOpen) return;
        event.preventDefault();
        const nextIdx = Math.min(filteredEpics.length - 1, currentIdx + 1);
        setActiveRef(filteredEpics[nextIdx].ref);
        return;
      }

      if (key === 'k') {
        if (isPeekOpen) return;
        event.preventDefault();
        const prevIdx = Math.max(0, currentIdx <= 0 ? 0 : currentIdx - 1);
        setActiveRef(filteredEpics[prevIdx].ref);
        return;
      }

      if (!activeEpic) return;

      if (key === ' ') {
        if (isPeekOpen) return;
        if (isInteractiveActivatableTarget(event.target)) return;
        event.preventDefault();
        toggleExpand(activeEpic);
        return;
      }

      if (key === 's') {
        event.preventDefault();
        setOpenPicker({ epicId: activeEpic.id, kind: 'status' });
        return;
      }

      if (key === 'a') {
        event.preventDefault();
        setOpenPicker({ epicId: activeEpic.id, kind: 'assignee' });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePeekRef, activeRef, adapter, filteredEpics, formState.open, occConflict, openPicker, toggleExpand]);

  const conflictFields: OccConflictField[] = useMemo(() => {
    if (!occConflict) return [];
    const labels: Record<keyof EpicPatch, string> = {
      subject: t('epics.form.subjectLabel'),
      description: t('epics.form.descriptionLabel'),
      color: t('epics.form.colorLabel'),
      status: t('epics.form.statusLabel'),
      assignedTo: t('epics.form.assigneeLabel'),
    };
    return occConflict.overlappingKeys.map((key) => ({
      key,
      label: labels[key],
      localValue: occConflict.localPatch[key],
      serverValue: occConflict.latestServer[key],
    }));
  }, [occConflict, t]);

  const hasFilters = query.trim().length > 0 || statusFilter !== 'all';

  return (
    <section
      className="epics-root"
      data-density={density}
      aria-label={t('epics.title')}
    >
      <header className="epics-toolbar">
        <div className="epics-toolbar-leading">
          <div className="epics-heading-group">
            {embeddedInShell ? (
              <h2 className="epics-title">{t('epics.title')}</h2>
            ) : (
              <h1 className="epics-title">{t('epics.title')}</h1>
            )}
            <p className="epics-subtitle">{t('epics.subtitle')}</p>
          </div>
        </div>

        <div className="epics-toolbar-trailing">
          <div className="epics-search-wrap">
            <span className="epics-search-icon">
              <Icon icon={Search} size={14} textWeight={400} />
            </span>
            <input
              ref={searchInputRef}
              type="search"
              className="epics-search-input"
              aria-label={t('epics.searchLabel')}
              placeholder={t('epics.searchPlaceholder')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>

          <select
            className="epics-select-control"
            aria-label={t('epics.filterStatusLabel')}
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="all">{t('epics.filterAllStatuses')}</option>
            {project.epicStatuses.map((status) => (
              <option key={status.id} value={String(status.id)}>
                {status.name}
              </option>
            ))}
          </select>

          {!embeddedInShell && (
            <div
              className="epics-segmented"
              role="group"
              aria-label={t('density.label')}
            >
              <button
                type="button"
                className="epics-segment-btn"
                aria-pressed={density === 'compact'}
                onClick={() => setDensity('compact')}
              >
                {t('density.compact')}
              </button>
              <button
                type="button"
                className="epics-segment-btn"
                aria-pressed={density === 'comfortable'}
                onClick={() => setDensity('comfortable')}
              >
                {t('density.comfortable')}
              </button>
            </div>
          )}

          {showLocaleSwitch ? (
            <div className="epics-segmented" role="group" aria-label={t('language.label')}>
              <button
                type="button"
                className="epics-segment-btn"
                aria-pressed={locale === 'en'}
                onClick={() => setLanguage('en')}
              >
                EN
              </button>
              <button
                type="button"
                className="epics-segment-btn"
                aria-pressed={locale === 'zh-Hans'}
                onClick={() => setLanguage('zh-Hans')}
              >
                中文
              </button>
            </div>
          ) : null}

          <Button
            variant="primary"
            leadingIcon={<Icon icon={Plus} size={15} textWeight={600} />}
            onClick={() => setFormState({ open: true, mode: 'create', epic: null })}
          >
            {t('epics.newEpic')}
          </Button>
        </div>
      </header>

      <div className="epics-stage">
        {notice ? (
          <div className="epics-notice" role="status">
            <span>{notice}</span>
            <button
              type="button"
              className="epics-icon-action"
              aria-label={t('common.dismiss')}
              onClick={() => setNotice(null)}
            >
              <Icon icon={X} size={14} textWeight={500} />
            </button>
          </div>
        ) : null}

        {filteredEpics.length === 0 ? (
          <div className="epics-empty-state">
            <h2 className="epics-empty-title">
              {hasFilters ? t('epics.filteredEmptyTitle') : t('epics.emptyTitle')}
            </h2>
            <p className="epics-empty-description">
              {hasFilters
                ? t('epics.filteredEmptyDescription', { query: query.trim() || statusFilter })
                : t('epics.emptyDescription')}
            </p>
            {hasFilters ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setQuery('');
                  setStatusFilter('all');
                }}
              >
                {t('common.clearFilters')}
              </Button>
            ) : (
              <Button
                variant="primary"
                leadingIcon={<Icon icon={Plus} size={15} textWeight={600} />}
                onClick={() => setFormState({ open: true, mode: 'create', epic: null })}
              >
                {t('epics.newEpic')}
              </Button>
            )}
          </div>
        ) : (
          <div className="epics-list-card" role="table" aria-label={t('epics.title')}>
            <div role="rowgroup">
              <div className="epics-header-row epics-grid-cols" role="row">
                <div role="columnheader">{t('epics.columns.epic')}</div>
                <div role="columnheader" className="epics-header-progress">
                  {t('epics.columns.progress')}
                </div>
                <div role="columnheader" className="epics-header-assignee">
                  {t('epics.columns.assignee')}
                </div>
              </div>
            </div>

            {filteredEpics.map((epic) => {
              const linkedStories = epic.relatedStoryIds
                .map((id) => storyMap.get(id))
                .filter((story): story is NonNullable<typeof story> => Boolean(story));
              const availableToLink = project.availableStories.filter(
                (story) => !epic.relatedStoryIds.includes(story.id)
              );
              const progress = computeEpicProgress(linkedStories);

              return (
                <EpicRow
                  key={epic.id}
                  epic={epic}
                  status={statusMap.get(epic.status)}
                  statuses={project.epicStatuses}
                  assignee={epic.assignedTo !== null ? memberMap.get(epic.assignedTo) : undefined}
                  members={project.members}
                  progress={progress}
                  linkedStories={linkedStories}
                  availableToLink={availableToLink}
                  isActive={activeRef === epic.ref}
                  isExpanded={expandedIds.has(epic.id)}
                  openPicker={openPicker?.epicId === epic.id ? openPicker.kind : null}
                  onFocusRow={() => setActiveRef(epic.ref)}
                  onToggleExpand={() => toggleExpand(epic)}
                  onOpenPeek={() => adapter?.onPeekChange?.(`epic-${epic.ref}`)}
                  onEdit={() => setFormState({ open: true, mode: 'edit', epic })}
                  onOpenPickerChange={(kind) =>
                    setOpenPicker(kind ? { epicId: epic.id, kind } : null)
                  }
                  onQuickStatusChange={(statusId) => {
                    void applyEpicUpdate(epic, { status: statusId }).catch(() => {
                      setNotice(t('epics.form.saveError'));
                    });
                  }}
                  onQuickAssigneeChange={(memberId) => {
                    void applyEpicUpdate(epic, { assignedTo: memberId }).catch(() => {
                      setNotice(t('epics.form.saveError'));
                    });
                  }}
                  onLinkStory={handleLinkStory}
                  onUnlinkStory={handleUnlinkStory}
                  onInspectStory={(storyRef) => adapter?.onPeekChange?.(`us-${storyRef}`)}
                />
              );
            })}
          </div>
        )}

        <footer className="epics-shortcut-footer">
          <span>{t('epics.shortcuts.hint')}</span>
        </footer>
      </div>

      <EpicFormDialog
        open={formState.open}
        onOpenChange={(open) => setFormState((prev) => ({ ...prev, open }))}
        mode={formState.mode}
        projectId={project.id}
        epic={formState.epic}
        statuses={project.epicStatuses}
        members={project.members}
        onCreate={handleCreateEpic}
        onUpdate={applyEpicUpdate}
      />

      <OccConflictDialog
        open={Boolean(occConflict)}
        onOpenChange={(open) => {
          if (!open) setOccConflict(null);
        }}
        resourceLabel={
          occConflict
            ? t('epics.form.conflictResource', { ref: occConflict.latestServer.ref })
            : ''
        }
        localVersion={occConflict?.localVersion}
        serverVersion={occConflict?.serverVersion}
        conflicts={conflictFields}
        onResolve={(resolved) => void handleResolveOcc(resolved)}
      />
    </section>
  );
}
