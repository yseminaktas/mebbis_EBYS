import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, FileCode2, Globe, Play, ShieldCheck } from 'lucide-react';
import type {
  AutomationConfig,
  FileTabId,
  GeneratedBundle,
  SimulationStep,
} from '../types/automation';

interface CodeWorkspaceProps {
  config: AutomationConfig;
  bundle: GeneratedBundle;
  activeTab: FileTabId;
  onTabChange: (tab: FileTabId) => void;
  onDownloadFile: (fileName: string, content: string) => void;
  onDownloadStandaloneHtml: () => void;
  onDownloadGithubPagesZip: () => void;
}

function buildInitialSteps(config: AutomationConfig): SimulationStep[] {
  const browserLabel = config.browser === 'chrome' ? 'Chrome' : 'Edge';
  const channels = [
    config.notifyWindowsToast ? 'Windows Toast' : null,
    config.notifyTelegram ? 'Telegram' : null,
    config.notifyEmail ? 'E-posta' : null,
  ]
    .filter(Boolean)
    .join(', ');

  return [
    {
      id: 'trigger',
      timeOffset: config.scheduleTime,
      title: 'Zamanlayıcı Tetiklemesi',
      detail: `${
        config.scheduleMode === 'windows_task'
          ? 'Windows Görev Zamanlayıcı'
          : config.scheduleMode === 'unix_cron'
            ? 'Crontab'
            : 'Python Schedule Servisi'
      } betiği başlattı.`,
      status: 'idle',
    },
    {
      id: 'login',
      timeOffset: '+03s',
      title: `MEBBİS Girişi (${browserLabel})`,
      detail: '.env üzerinden okunan kimlik bilgileriyle mebbis.meb.gov.tr/Default.aspx oturumu açılıyor.',
      status: 'idle',
    },
    {
      id: 'ebys',
      timeOffset: '+07s',
      title: 'EBYS Modülüne Geçiş',
      detail: 'Portal menüsünden EBYS bağlantısı bulundu ve aktif sekmeye odaklanıldı.',
      status: 'idle',
    },
    {
      id: 'scan',
      timeOffset: '+11s',
      title: 'Gelen Yazı Taraması',
      detail: 'Ana sayfa ve iframe tablolarında gorulen_yazilar.json ile karşılaştırma yapılıyor.',
      status: 'idle',
    },
    {
      id: 'notify',
      timeOffset: '+13s',
      title: 'Bildirim Gönderimi',
      detail: channels
        ? `Tespit edilen yeni yazılar şu kanallara iletildi: ${channels}.`
        : 'Aktif bildirim kanalı seçilmedi; sonuçlar yalnızca günlüğe yazıldı.',
      status: 'idle',
    },
  ];
}

export function CodeWorkspace({
  config,
  bundle,
  activeTab,
  onTabChange,
  onDownloadFile,
  onDownloadStandaloneHtml,
  onDownloadGithubPagesZip,
}: CodeWorkspaceProps) {
  const [copiedTab, setCopiedTab] = useState<FileTabId | null>(null);
  const [simSteps, setSimSteps] = useState<SimulationStep[]>(() => buildInitialSteps(config));
  const [simRunning, setSimRunning] = useState(false);
  const [simFinished, setSimFinished] = useState(false);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    setSimRunning(false);
    setSimFinished(false);
    setSimSteps(buildInitialSteps(config));
  }, [config]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const runSimulation = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];

    const freshSteps = buildInitialSteps(config);
    setSimSteps(freshSteps.map((s, idx) => (idx === 0 ? { ...s, status: 'running' } : s)));
    setSimRunning(true);
    setSimFinished(false);

    freshSteps.forEach((_, idx) => {
      const t = window.setTimeout(() => {
        setSimSteps((prev) =>
          prev.map((step, sIdx) => {
            if (sIdx < idx) return { ...step, status: 'success' };
            if (sIdx === idx) return { ...step, status: 'success' };
            if (sIdx === idx + 1) return { ...step, status: 'running' };
            return step;
          })
        );
        if (idx === freshSteps.length - 1) {
          setSimRunning(false);
          setSimFinished(true);
        }
      }, (idx + 1) * 420);
      timersRef.current.push(t);
    });
  };

  const files: Record<FileTabId, { label: string; fileName: string; content: string }> = {
    python_script: {
      label: 'Python Betiği',
      fileName: 'mebbis_ebys_otomasyon.py',
      content: bundle.pythonScript,
    },
    env_file: {
      label: '.env Şablonu',
      fileName: '.env.example',
      content: bundle.envExample,
    },
    requirements: {
      label: 'requirements.txt',
      fileName: 'requirements.txt',
      content: bundle.requirementsTxt,
    },
    scheduler: {
      label: bundle.schedulerFileName,
      fileName: bundle.schedulerFileName,
      content: bundle.schedulerScript,
    },
    setup_guide: {
      label: 'Kurulum Rehberi',
      fileName: 'KURULUM.txt',
      content: bundle.setupGuide,
    },
  };

  const activeFile = files[activeTab];
  const lines = activeFile.content.split('\n');
  const byteSize = new TextEncoder().encode(activeFile.content).length;
  const formattedSize =
    byteSize >= 1024 ? `${(byteSize / 1024).toFixed(1)} KB` : `${byteSize} B`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopiedTab(activeTab);
      window.setTimeout(() => setCopiedTab(null), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  return (
    <div className="space-y-6">
      {/* Akış Önizleme ve Simülasyon */}
      <section
        id="akis-simulasyonu"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              02. Çalışma Akışı Önizlemesi
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Gerçek tarayıcı oturumu başlamadan önce adım sırasını ve bildirim davranışını doğrulayın.
            </p>
          </div>
          <button
            type="button"
            onClick={runSimulation}
            disabled={simRunning}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            <Play className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
            <span>{simRunning ? 'Akış Çalışıyor...' : 'Akışı Test Et'}</span>
          </button>
        </div>

        <div className="divide-y divide-slate-100">
          {simSteps.map((step, index) => (
            <div
              key={step.id}
              className="px-6 py-3 flex items-start sm:items-center justify-between gap-4 text-xs"
            >
              <div className="flex items-start sm:items-center gap-4 min-w-0">
                <span className="font-mono tabular-nums text-slate-400 w-10 shrink-0">
                  {step.timeOffset}
                </span>
                <div className="min-w-0">
                  <div className="font-medium text-slate-900">
                    {index + 1}. {step.title}
                  </div>
                  <div className="text-slate-500 mt-0.5 leading-relaxed">
                    {step.detail}
                  </div>
                </div>
              </div>
              <span
                className={`font-medium whitespace-nowrap shrink-0 tabular-nums ${
                  step.status === 'success'
                    ? 'text-emerald-700'
                    : step.status === 'running'
                      ? 'text-blue-700'
                      : 'text-slate-400'
                }`}
              >
                {step.status === 'success'
                  ? 'Tamamlandı'
                  : step.status === 'running'
                    ? 'İşleniyor'
                    : 'Hazır'}
              </span>
            </div>
          ))}
        </div>

        {simFinished && (
          <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-slate-700">
              <strong className="font-semibold text-slate-900">Örnek Bildirim Çıktısı:</strong>{' '}
              EBYS: 2 Yeni / Okunmamış Yazı — İl Milli Eğitim Müdürlüğü Bilgi İşlem Yazısı
            </span>
            <span className="text-slate-500 font-mono tabular-nums">
              gorulen_yazilar.json güncellendi
            </span>
          </div>
        )}
      </section>

      {/* Üretilen Dosyalar */}
      <section
        id="uretilen-dosyalar"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
            {(Object.keys(files) as FileTabId[]).map((tabId) => {
              const isSelected = activeTab === tabId;
              return (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => onTabChange(tabId)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {files[tabId].label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              {copiedTab === activeTab ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                  <span>Kopyalandı</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Kopyala</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => onDownloadFile(activeFile.fileName, activeFile.content)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Dosyayı İndir</span>
            </button>
          </div>
        </div>

        {/* Dosya Meta Bilgisi (Kapsül/rozet yok, sade metin) */}
        <div className="px-6 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex items-center gap-2 font-mono">
            <span className="text-slate-800 font-medium">{activeFile.fileName}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{lines.length} satır</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{formattedSize}</span>
          </div>
          <span>UTF-8</span>
        </div>

        {/* Kod Görünümü */}
        <div className="bg-slate-950 text-slate-100 overflow-x-auto max-h-[580px] overflow-y-auto">
          <table className="w-full border-collapse font-mono text-xs leading-6">
            <tbody>
              {lines.map((line, i) => (
                <tr key={i} className="hover:bg-slate-900/70">
                  <td className="select-none text-right pr-4 pl-4 py-0.5 text-slate-500 tabular-nums w-12 align-top border-r border-slate-800/80">
                    {i + 1}
                  </td>
                  <td className="pl-4 pr-6 py-0.5 whitespace-pre text-slate-100">
                    {line || ' '}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Kurulum ve Güvenlik Notu */}
      <section
        id="kurulum"
        className="bg-white border border-slate-200 rounded-xl px-6 py-5 space-y-4"
      >
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              03. Hızlı Kurulum ve Güvenlik Özeti
            </h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Sağ üstteki <strong>Paketi İndir (.zip)</strong> düğmesiyle tüm dosyaları tek klasöre çıkarın. T.C. Kimlik ve MEBBİS şifreniz Python kaynak kodunun içine değil, bilgisayarınızdaki gizli <code className="px-1 py-0.5 bg-slate-100 rounded text-slate-900">.env</code> dosyasına yazılır.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1 border-t border-slate-100">
          <div>
            <div className="text-xs font-semibold text-slate-900">1. Paketleri Kurun</div>
            <p className="text-xs text-slate-600 mt-1 font-mono bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              pip install -r requirements.txt
            </p>
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-900">2. Bildirimi Test Edin</div>
            <p className="text-xs text-slate-600 mt-1 font-mono bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              python mebbis_ebys_otomasyon.py --test-bildirim
            </p>
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-900">
              3. Hafta İçi {config.scheduleTime} Zamanlayın
            </div>
            <p className="text-xs text-slate-600 mt-1 font-mono bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              {bundle.schedulerFileName}
            </p>
          </div>
        </div>
      </section>

      {/* HTML Uygulaması ve GitHub Pages Yayını */}
      <section
        id="github-pages"
        className="bg-white border border-slate-200 rounded-xl px-6 py-5 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3 max-w-2xl">
            <Globe className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                04. HTML Uygulaması ve GitHub Pages Yayını
              </h2>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Uygulamayı herhangi bir Node.js veya derleme adımı gerektirmeyen tek dosyalık <code className="px-1 py-0.5 bg-slate-100 rounded text-slate-900">index.html</code> olarak dışa aktarın ve doğrudan GitHub Pages üzerinde yayınlayın.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onDownloadStandaloneHtml}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              <FileCode2 className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
              <span>index.html İndir</span>
            </button>
            <button
              type="button"
              onClick={onDownloadGithubPagesZip}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>GitHub Pages Paketi (.zip)</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100 text-xs text-slate-600">
          <div className="space-y-1.5">
            <div className="font-semibold text-slate-900">
              Yöntem A: Hazır Tek Dosya index.html ile Doğrudan Yayın
            </div>
            <p className="leading-relaxed">
              Projede hazır <code className="px-1 py-0.5 bg-slate-100 rounded text-slate-900">docs/index.html</code> dosyası oluşturulmuştur veya yukarıdan <strong>GitHub Pages Paketi (.zip)</strong> indirebilirsiniz. <strong>Settings → Pages</strong> bölümünden <strong>Deploy from a branch (main / docs)</strong> ya da tek dosyalık depoda <strong>(main / root)</strong> seçerek derleme olmadan yayınlayın.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="font-semibold text-slate-900">
              Yöntem B: Kaynak Koddan Otomatik GitHub Actions
            </div>
            <p className="leading-relaxed">
              Projede <code className="px-1 py-0.5 bg-slate-100 rounded text-slate-900">vite.config.ts (base: &apos;./&apos;)</code> ve <code className="px-1 py-0.5 bg-slate-100 rounded text-slate-900">.github/workflows/deploy.yml</code> hazırdır. Depoyu GitHub&apos;a gönderip <strong>Settings → Pages → GitHub Actions</strong> seçtiğinizde her güncellemede otomatik derlenip yayınlanır.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
