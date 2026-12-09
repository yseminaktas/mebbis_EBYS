import { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { CodeWorkspace } from './components/CodeWorkspace';
import { ConfigPanel } from './components/ConfigPanel';
import type { AutomationConfig, FileTabId, WeekdayCode } from './types/automation';
import { generateAutomationBundle } from './utils/scriptGenerators';
import {
  generateGithubPagesReadme,
  generateStandaloneHtml,
} from './utils/standaloneHtmlGenerator';
import { createZipBlob } from './utils/zipBuilder';

const STORAGE_KEY = 'mebbis_ebys_config_v1';

const DEFAULT_CONFIG: AutomationConfig = {
  browser: 'chrome',
  keepBrowserOpen: true,
  headless: false,
  scheduleTime: '08:30',
  weekdays: ['MON', 'TUE', 'WED', 'THU', 'FRI'],
  scheduleMode: 'windows_task',
  captchaWaitSeconds: 90,
  pageTimeoutSeconds: 30,
  notifyWindowsToast: true,
  notifyTelegram: false,
  notifyEmail: false,
  notifyEvenIfEmpty: false,
  ebysKeywords: 'Gelen Evrak, Gelen Yazılar, Okunmamış, İmza Bekleyen',
  incomingSelectorHint: '',
};

const DAY_SHORT_TR: Record<WeekdayCode, string> = {
  MON: 'Pzt',
  TUE: 'Sal',
  WED: 'Çar',
  THU: 'Per',
  FRI: 'Cum',
  SAT: 'Cmt',
  SUN: 'Paz',
};

function loadSavedConfig(): AutomationConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return DEFAULT_CONFIG;
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      weekdays:
        Array.isArray(parsed.weekdays) && parsed.weekdays.length > 0
          ? parsed.weekdays
          : DEFAULT_CONFIG.weekdays,
      ebysKeywords:
        typeof parsed.ebysKeywords === 'string'
          ? parsed.ebysKeywords
          : DEFAULT_CONFIG.ebysKeywords,
      incomingSelectorHint:
        typeof parsed.incomingSelectorHint === 'string'
          ? parsed.incomingSelectorHint
          : DEFAULT_CONFIG.incomingSelectorHint,
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export default function App() {
  const [config, setConfig] = useState<AutomationConfig>(loadSavedConfig);
  const [activeTab, setActiveTab] = useState<FileTabId>('python_script');

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota errors
    }
  }, [config]);

  const bundle = useMemo(() => generateAutomationBundle(config), [config]);

  const triggerDownload = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadSingleFile = (fileName: string, content: string) => {
    triggerDownload(new Blob([content], { type: 'text/plain;charset=utf-8' }), fileName);
  };

  const handleDownloadBundleZip = () => {
    const zipBlob = createZipBlob([
      { name: 'mebbis_ebys_otomasyon.py', content: bundle.pythonScript },
      { name: '.env.example', content: bundle.envExample },
      { name: 'requirements.txt', content: bundle.requirementsTxt },
      { name: bundle.schedulerFileName, content: bundle.schedulerScript },
      { name: 'KURULUM.txt', content: bundle.setupGuide },
    ]);
    triggerDownload(zipBlob, 'mebbis_ebys_otomasyon.zip');
  };

  const handleDownloadStandaloneHtml = () => {
    const htmlContent = generateStandaloneHtml(config);
    triggerDownload(
      new Blob([htmlContent], { type: 'text/html;charset=utf-8' }),
      'index.html'
    );
  };

  const handleDownloadGithubPagesZip = () => {
    const htmlContent = generateStandaloneHtml(config);
    const readmeContent = generateGithubPagesReadme();
    const zipBlob = createZipBlob([
      { name: 'index.html', content: htmlContent },
      { name: '.nojekyll', content: '' },
      { name: 'README.md', content: readmeContent },
    ]);
    triggerDownload(zipBlob, 'mebbis_ebys_github_pages.zip');
  };

  const daySummary =
    config.weekdays.length === 5 &&
    ['MON', 'TUE', 'WED', 'THU', 'FRI'].every((d) => config.weekdays.includes(d as WeekdayCode))
      ? 'Hafta içi her gün'
      : config.weekdays.map((d) => DAY_SHORT_TR[d]).join(', ');

  const activeNotifications = [
    config.notifyWindowsToast ? 'Masaüstü Toast' : null,
    config.notifyTelegram ? 'Telegram' : null,
    config.notifyEmail ? 'E-posta' : null,
  ]
    .filter(Boolean)
    .join(' + ');

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* 3 Bölgeli Üst Gezinme Çubuğu */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-[1360px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            MEBBİS Otomasyon Stüdyosu
          </a>

          <nav
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
            aria-label="Ana gezinme"
          >
            <a
              href="#yapilandirma"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Yapılandırma
            </a>
            <a
              href="#akis-simulasyonu"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Akış Önizleme
            </a>
            <a
              href="#uretilen-dosyalar"
              onClick={() => setActiveTab('python_script')}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Python Kodu
            </a>
            <a
              href="#github-pages"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              GitHub Pages
            </a>
          </nav>

          <button
            type="button"
            onClick={handleDownloadBundleZip}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Paketi İndir (.zip)</span>
          </button>
        </div>
      </header>

      <main id="top" className="flex-1 max-w-[1360px] w-full mx-auto px-6 py-8 space-y-6">
        {/* Başlık ve Temiz Metin Özeti */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-200">
          <div className="max-w-2xl">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
              Hafta İçi {config.scheduleTime} MEBBİS EBYS Tarayıcı Otomasyonu
            </h1>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              Python ve Selenium kullanarak belirlenen saatte MEBBİS oturumunu açar, EBYS modülüne geçer ve yeni gelen yazıları tespit ettiğinde seçtiğiniz kanallardan bildirim gönderir.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 shrink-0 tabular-nums">
            <span className="font-medium text-slate-800">
              {daySummary} {config.scheduleTime}
            </span>
            <span aria-hidden="true">·</span>
            <span>{config.browser === 'chrome' ? 'Google Chrome' : 'Microsoft Edge'}</span>
            <span aria-hidden="true">·</span>
            <span>{activeNotifications || 'Yalnızca günlük kaydı'}</span>
          </div>
        </div>

        {/* Ana 2 Sütunlu Çalışma Alanı */}
        <div className="grid grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)] gap-6 items-start">
          <ConfigPanel
            config={config}
            onChange={setConfig}
            onReset={() => setConfig(DEFAULT_CONFIG)}
          />

          <CodeWorkspace
            config={config}
            bundle={bundle}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            onDownloadFile={handleDownloadSingleFile}
            onDownloadStandaloneHtml={handleDownloadStandaloneHtml}
            onDownloadGithubPagesZip={handleDownloadGithubPagesZip}
          />
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-[1360px] mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>
            Hedef adres: https://mebbis.meb.gov.tr/Default.aspx
          </span>
          <span>
            Kimlik bilgileri yalnızca yerel .env dosyasında saklanır
          </span>
        </div>
      </footer>
    </div>
  );
}
