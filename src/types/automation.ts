export type BrowserChoice = 'chrome' | 'edge';

export type ScheduleMode = 'windows_task' | 'python_service' | 'unix_cron';

export type WeekdayCode = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';

export type FileTabId =
  | 'python_script'
  | 'env_file'
  | 'requirements'
  | 'scheduler'
  | 'setup_guide';

export interface AutomationConfig {
  browser: BrowserChoice;
  keepBrowserOpen: boolean;
  headless: boolean;
  scheduleTime: string; // HH:MM
  weekdays: WeekdayCode[];
  scheduleMode: ScheduleMode;
  captchaWaitSeconds: number;
  pageTimeoutSeconds: number;
  notifyWindowsToast: boolean;
  notifyTelegram: boolean;
  notifyEmail: boolean;
  notifyEvenIfEmpty: boolean;
  ebysKeywords: string;
  incomingSelectorHint: string;
}

export interface GeneratedBundle {
  pythonScript: string;
  envExample: string;
  requirementsTxt: string;
  schedulerFileName: string;
  schedulerScript: string;
  setupGuide: string;
}

export type SimulationStepStatus = 'idle' | 'running' | 'success' | 'warning';

export interface SimulationStep {
  id: string;
  timeOffset: string;
  title: string;
  detail: string;
  status: SimulationStepStatus;
}
