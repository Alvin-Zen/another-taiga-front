export type LocaleCode = 'en' | 'zh-Hans';

export type TextDirection = 'ltr' | 'rtl';

export interface TranslationParams {
  [key: string]: string | number;
}

export interface I18nDictionary {
  common: {
    cancel: string;
    save: string;
    create: string;
    edit: string;
    close: string;
    clearFilters: string;
    searchPlaceholder: string;
    loading: string;
    unassigned: string;
    retry: string;
    dismiss: string;
  };
  density: {
    label: string;
    compact: string;
    comfortable: string;
  };
  language: {
    label: string;
    en: string;
    zhHans: string;
  };
  epics: {
    title: string;
    subtitle: string;
    newEpic: string;
    editEpic: string;
    searchLabel: string;
    searchPlaceholder: string;
    filterAllStatuses: string;
    filterStatusLabel: string;
    emptyTitle: string;
    emptyDescription: string;
    filteredEmptyTitle: string;
    filteredEmptyDescription: string;
    columns: {
      epic: string;
      progress: string;
      assignee: string;
    };
    row: {
      expandStories: string;
      collapseStories: string;
      openPeek: string;
      changeStatus: string;
      changeAssignee: string;
      editEpic: string;
      blockedBadge: string;
      progressCount: string;
      progressSummary: string;
      noStories: string;
      storyCountOne: string;
      storyCountOther: string;
    };
    related: {
      heading: string;
      linkStory: string;
      linkPlaceholder: string;
      linkButton: string;
      unlinkStory: string;
      allLinked: string;
      emptyHeading: string;
      emptyHint: string;
      openStoryPeek: string;
    };
    form: {
      createTitle: string;
      createDescription: string;
      editTitle: string;
      editDescription: string;
      subjectLabel: string;
      subjectPlaceholder: string;
      subjectRequired: string;
      descriptionLabel: string;
      descriptionPlaceholder: string;
      statusLabel: string;
      assigneeLabel: string;
      colorLabel: string;
      saveError: string;
      conflictResource: string;
      rebasedNotice: string;
    };
    picker: {
      statusTitle: string;
      assigneeTitle: string;
      searchStatus: string;
      searchMember: string;
      noMatches: string;
    };
    shortcuts: {
      hint: string;
    };
  };
  appShell: {
    viewSwitcher: string;
  };
  kanban: {
    boardLabel: string;
    matrixScrollArea: string;
    swimlane: string;
    dropCardsHere: string;
    cardCountOne: string;
    cardCountOther: string;
    collapseSwimlane: string;
    expandSwimlane: string;
    moveCard: string;
    reorder: string;
    moveToTop: string;
    moveToBottom: string;
    moveToStatus: string;
    moveToSwimlane: string;
    pointsLabel: string;
    storyPoints: string;
    blocked: string;
    assignedTo: string;
    archived: string;
    noEpic: string;
  };
  backlog: {
    singleList: string;
    splitPlanning: string;
    newSprint: string;
    newStories: string;
    poolTitle: string;
    emptyPool: string;
    unscheduled: string;
    moveToTop: string;
    moveToBottom: string;
    closed: string;
    createStory: {
      title: string;
      closeDialog: string;
      modeLabel: string;
      singleMode: string;
      bulkMode: string;
      titleLabel: string;
      titlePlaceholder: string;
      bulkLabel: string;
      bulkPlaceholder: string;
      titleRequired: string;
      bulkRequired: string;
      initialStatus: string;
      destination: string;
      backlogOption: string;
      submitSingle: string;
      submitBulk: string;
      createError: string;
    };
    milestoneDialog: {
      newTitle: string;
      editTitle: string;
      closeDialog: string;
      nameLabel: string;
      namePlaceholder: string;
      nameRequired: string;
      startDateLabel: string;
      endDateLabel: string;
      datesRequired: string;
      endAfterStart: string;
      markClosed: string;
      deleteConfirm: string;
      confirmDelete: string;
      deleteSprint: string;
      saveSprint: string;
      createSprint: string;
      saveError: string;
      deleteError: string;
    };
    picker: {
      status: string;
      assignee: string;
      points: string;
      milestone: string;
      epic: string;
      closePicker: string;
      computableRoles: string;
      noOptions: string;
    };
  };
  storyDetail: {
    back: string;
    titlePlaceholder: string;
    description: string;
    write: string;
    split: string;
    preview: string;
    attach: string;
    tasksHeading: string;
    addTask: string;
    commentsHeading: string;
    postComment: string;
    status: string;
    assignee: string;
    sprint: string;
    swimlane: string;
    unassignedSwimlane: string;
    pointsByRole: string;
    tags: string;
    add: string;
    markBlocked: string;
  };
  shortcutsHelp: {
    title: string;
    description: string;
    closeLabel: string;
    groups: {
      global: string;
      navigation: string;
      quickEdit: string;
    };
  };
}
