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
}
