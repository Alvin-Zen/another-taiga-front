export type SupportedLocale = 'en' | 'zh';

const MESSAGES = {
  en: {
    skipToContent: 'Skip to main content',
    brandName: 'another-taiga-front',
    navLabel: 'Workspace navigation',
    projectsLabel: 'Projects',
    switchProject: 'Switch project',
    collapseSidebar: 'Collapse sidebar',
    expandSidebar: 'Expand sidebar',
    viewKanban: 'Kanban',
    viewBacklog: 'Backlog',
    viewEpics: 'Epics',
    viewIssues: 'Issues',
    viewWiki: 'Wiki',
    viewAdmin: 'Admin',
    densityCompact: 'Compact (32px)',
    densityComfortable: 'Comfortable (40px)',
    densityToggleLabel: 'Toggle row density',
    themeLight: 'Switch to dark theme',
    themeDark: 'Switch to light theme',
    openLegacyTaiga: 'Open in Legacy Taiga',
    legacyUnconfiguredHint: 'Legacy Taiga URL is not configured',
    filterPlaceholder: 'Filter stories…',
    clearFilters: 'Clear',
    signOut: 'Sign out',
    loginTitle: 'Sign in to Taiga',
    loginSubtitle: 'Connect using your Taiga 6 workspace credentials.',
    loginModeNormal: 'Standard Login',
    loginModeLdap: 'LDAP Login',
    usernameLabel: 'Username or email',
    passwordLabel: 'Password',
    signInButton: 'Sign in',
    signingIn: 'Signing in…',
    validationRequired: 'Enter both your username and password.',
    oauthDivider: 'Or continue with',
    oauthGithub: 'GitHub',
    oauthGitlab: 'GitLab',
    oauthOidc: 'SSO / OIDC',
    oauthNote: 'OAuth handoff opens your configured legacy Taiga identity flow.',
    legacyCardTitle: 'Available in Legacy Taiga',
    legacyCardDescription:
      'This module is outside the Phase 1 fast workbench scope. Open this exact path in Legacy Taiga to continue without losing context.',
    legacyCardUnconfiguredTitle: 'Module unavailable on this instance',
    legacyCardUnconfiguredDescription:
      'This module is outside the Phase 1 fast workbench scope, and no legacy Taiga instance (legacyUrl) is configured for this deployment.',
    backToKanban: 'Back to Kanban',
    stubKanbanTitle: 'Kanban Workbench',
    stubBacklogTitle: 'Backlog Planner',
    stubEpicsTitle: 'Epics',
    stubStoryTitle: 'User Story',
    stubPeekTitle: 'Peek Dock',
    closePeek: 'Close preview',
    noProjectsTitle: 'No projects loaded',
    noProjectsDescription:
      'Select a project slug or confirm your account has access to at least one Taiga 6 project.',
    notFoundTitle: 'Route not found',
    notFoundDescription: 'This workspace route does not exist in another-taiga-front.',
    shortcutHint: 'Shortcut',
    sectionWorkspace: 'Workspace',
    sectionLegacy: 'Legacy Modules',
  },
  zh: {
    skipToContent: '跳转到主内容',
    brandName: 'another-taiga-front',
    navLabel: '工作区导航',
    projectsLabel: '项目',
    switchProject: '切换项目',
    collapseSidebar: '折叠侧栏',
    expandSidebar: '展开侧栏',
    viewKanban: '看板',
    viewBacklog: '待办池',
    viewEpics: '史诗',
    viewIssues: '缺陷',
    viewWiki: '维基',
    viewAdmin: '管理',
    densityCompact: '紧凑 (32px)',
    densityComfortable: '舒适 (40px)',
    densityToggleLabel: '切换行密度',
    themeLight: '切换到深色主题',
    themeDark: '切换到浅色主题',
    openLegacyTaiga: '在旧版 Taiga 中打开',
    legacyUnconfiguredHint: '未配置旧版 Taiga 实例地址',
    filterPlaceholder: '筛选用户故事…',
    clearFilters: '清空',
    signOut: '退出登录',
    loginTitle: '登录 Taiga',
    loginSubtitle: '使用你的 Taiga 6 工作区凭据连接。',
    loginModeNormal: '标准登录',
    loginModeLdap: 'LDAP 登录',
    usernameLabel: '用户名或邮箱',
    passwordLabel: '密码',
    signInButton: '登录',
    signingIn: '登录中…',
    validationRequired: '请输入用户名和密码。',
    oauthDivider: '或使用以下方式登录',
    oauthGithub: 'GitHub',
    oauthGitlab: 'GitLab',
    oauthOidc: 'SSO / OIDC',
    oauthNote: 'OAuth 将跳转到已配置的旧版 Taiga 认证流程。',
    legacyCardTitle: '请在旧版 Taiga 中使用此模块',
    legacyCardDescription:
      '该模块不在 Phase 1 极速工作台范围内。可直接跳转到旧版 Taiga 的对应路径继续操作。',
    legacyCardUnconfiguredTitle: '当前站点暂不支持此模块',
    legacyCardUnconfiguredDescription:
      '该模块不在 Phase 1 极速工作台范围内，且当前站点未配置旧版 Taiga 实例地址（legacyUrl），无法跳转。',
    backToKanban: '返回看板',
    stubKanbanTitle: '看板工作台',
    stubBacklogTitle: '待办池规划台',
    stubEpicsTitle: '史诗视图',
    stubStoryTitle: '用户故事详情',
    stubPeekTitle: '侧边预览窗格',
    closePeek: '关闭预览',
    noProjectsTitle: '暂无已加载项目',
    noProjectsDescription: '请选择一个项目或确认当前账号拥有至少一个 Taiga 6 项目权限。',
    notFoundTitle: '未找到页面',
    notFoundDescription: 'another-taiga-front 中不存在该路径。',
    shortcutHint: '快捷键',
    sectionWorkspace: '工作区',
    sectionLegacy: '旧版模块',
  },
} as const;

export type MessageKey = keyof (typeof MESSAGES)['en'];

export function normalizeLocale(rawLanguage?: string | null): SupportedLocale {
  if (!rawLanguage) return 'en';
  const normalized = rawLanguage.trim().toLowerCase();
  if (normalized.startsWith('zh')) return 'zh';
  return 'en';
}

export function getMessages(locale: SupportedLocale): Record<MessageKey, string> {
  return MESSAGES[locale];
}

export function t(locale: SupportedLocale, key: MessageKey): string {
  return MESSAGES[locale][key];
}
