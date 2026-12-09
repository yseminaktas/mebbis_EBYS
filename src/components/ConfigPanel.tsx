import { RotateCcw } from 'lucide-react';
import type { AutomationConfig, BrowserChoice, ScheduleMode, WeekdayCode } from '../types/automation';

interface ConfigPanelProps {
  config: AutomationConfig;
  onChange: (next: AutomationConfig) => void;
  onReset: () => void;
}

const WEEKDAY_OPTIONS: { code: WeekdayCode; label: string }[] = [
  { code: 'MON', label: 'Pzt' },
  { code: 'TUE', label: 'Sal' },
  { code: 'WED', label: 'Çar' },
  { code: 'THU', label: 'Per' },
  { code: 'FRI', label: 'Cum' },
  { code: 'SAT', label: 'Cmt' },
  { code: 'SUN', label: 'Paz' },
];

export function ConfigPanel({ config, onChange, onReset }: ConfigPanelProps) {
  const toggleDay = (day: WeekdayCode) => {
    const exists = config.weekdays.includes(day);
    if (exists && config.weekdays.length === 1) {
      return;
    }
    const ordered: WeekdayCode[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
    const nextDays = exists
      ? config.weekdays.filter((d) => d !== day)
      : ordered.filter((d) => d === day || config.weekdays.includes(d));
    onChange({ ...config, weekdays: nextDays });
  };

  const setBrowser = (browser: BrowserChoice) => {
    onChange({ ...config, browser });
  };

  const setScheduleMode = (scheduleMode: ScheduleMode) => {
    onChange({ ...config, scheduleMode });
  };

  return (
    <aside
      id="yapilandirma"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      <div className="px-6 py-5 border-b border-slate-200 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            01. Otomasyon Yapılandırması
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Değişiklikler sağdaki Python betiğine anında yansır.
          </p>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          title="Varsayılan hafta içi 08:30 ayarlarına dön"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Sıfırla</span>
        </button>
      </div>

      <div className="divide-y divide-slate-200">
        {/* Zamanlama Ayarları */}
        <section className="px-6 py-5 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Zamanlama ve Günler
            </h3>
            <span className="text-xs text-slate-500 tabular-nums">
              {config.weekdays.length} gün seçili
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-xs font-medium text-slate-700 mb-1.5">
                Başlatma Saati
              </span>
              <input
                type="time"
                value={config.scheduleTime}
                onChange={(e) =>
                  onChange({ ...config, scheduleTime: e.target.value || '08:30' })
                }
                className="w-full h-10 px-3 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-slate-700 mb-1.5">
                Zamanlayıcı Türü
              </span>
              <select
                value={config.scheduleMode}
                onChange={(e) => setScheduleMode(e.target.value as ScheduleMode)}
                className="w-full h-10 px-3 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              >
                <option value="windows_task">Windows Görev Zamanlayıcı</option>
                <option value="python_service">Python Sürekli Servis</option>
                <option value="unix_cron">macOS / Linux Cron</option>
              </select>
            </label>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">
              Çalışma Günleri
            </span>
            <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="Çalışma günleri">
              {WEEKDAY_OPTIONS.map((day) => {
                const active = config.weekdays.includes(day.code);
                return (
                  <button
                    key={day.code}
                    type="button"
                    onClick={() => toggleDay(day.code)}
                    aria-pressed={active}
                    className={`h-9 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                      active
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    {day.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Tarayıcı ve Giriş Ayarları */}
        <section className="px-6 py-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Tarayıcı ve MEBBİS Girişi
          </h3>

          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">
              Selenium Tarayıcısı
            </span>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setBrowser('chrome')}
                className={`h-9 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  config.browser === 'chrome'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Google Chrome
              </button>
              <button
                type="button"
                onClick={() => setBrowser('edge')}
                className={`h-9 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  config.browser === 'edge'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Microsoft Edge
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={config.keepBrowserOpen}
                disabled={config.headless}
                onChange={(e) =>
                  onChange({ ...config, keepBrowserOpen: e.target.checked })
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 disabled:opacity-40"
              />
              <span className="text-xs text-slate-700 leading-relaxed">
                <strong className="font-medium text-slate-900 block">
                  EBYS modülü açıldıktan sonra tarayıcıyı açık bırak
                </strong>
                Yazıları hemen okuyup imzalayabilmeniz için pencereyi kapatmaz.
              </span>
            </label>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={config.headless}
                onChange={(e) =>
                  onChange({
                    ...config,
                    headless: e.target.checked,
                    keepBrowserOpen: e.target.checked ? false : config.keepBrowserOpen,
                  })
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span className="text-xs text-slate-700 leading-relaxed">
                <strong className="font-medium text-slate-900 block">
                  Arka planda çalıştır (Headless)
                </strong>
                Pencere göstermeden yalnızca yeni yazıları denetler ve bildirim yollar.
              </span>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-xs font-medium text-slate-700 mb-1.5">
                CAPTCHA Bekleme (sn)
              </span>
              <input
                type="number"
                min={15}
                max={300}
                step={15}
                value={config.captchaWaitSeconds}
                onChange={(e) =>
                  onChange({
                    ...config,
                    captchaWaitSeconds: Math.max(15, Number(e.target.value) || 90),
                  })
                }
                className="w-full h-10 px-3 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-slate-700 mb-1.5">
                Sayfa Zaman Aşımı (sn)
              </span>
              <input
                type="number"
                min={10}
                max={120}
                step={5}
                value={config.pageTimeoutSeconds}
                onChange={(e) =>
                  onChange({
                    ...config,
                    pageTimeoutSeconds: Math.max(10, Number(e.target.value) || 30),
                  })
                }
                className="w-full h-10 px-3 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </label>
          </div>
        </section>

        {/* Bildirim Kanalları */}
        <section className="px-6 py-5 space-y-3.5">
          <h3 className="text-sm font-semibold text-slate-900">
            Bildirim Kanalları
          </h3>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={config.notifyWindowsToast}
              onChange={(e) =>
                onChange({ ...config, notifyWindowsToast: e.target.checked })
              }
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            <span className="text-xs text-slate-700 leading-relaxed">
              <strong className="font-medium text-slate-900 block">
                Windows Masaüstü Bildirimi (Toast)
              </strong>
              winotify veya dahili PowerShell bildirimiyle masaüstünde uyarı gösterir.
            </span>
          </label>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={config.notifyTelegram}
              onChange={(e) =>
                onChange({ ...config, notifyTelegram: e.target.checked })
              }
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            <span className="text-xs text-slate-700 leading-relaxed">
              <strong className="font-medium text-slate-900 block">
                Telegram Bot Mesajı
              </strong>
              Telefonunuza anlık yazı özeti gönderir (.env içine bot token eklenir).
            </span>
          </label>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={config.notifyEmail}
              onChange={(e) =>
                onChange({ ...config, notifyEmail: e.target.checked })
              }
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            <span className="text-xs text-slate-700 leading-relaxed">
              <strong className="font-medium text-slate-900 block">
                E-posta Bildirimi (SMTP)
              </strong>
              Yeni gelen yazılar tespit edildiğinde belirlenen adrese e-posta yollar.
            </span>
          </label>

          <label className="flex items-start gap-3 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={config.notifyEvenIfEmpty}
              onChange={(e) =>
                onChange({ ...config, notifyEvenIfEmpty: e.target.checked })
              }
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            <span className="text-xs text-slate-700 leading-relaxed">
              <strong className="font-medium text-slate-900 block">
                Yeni yazı yoksa da özet bildirimi gönder
              </strong>
              Kontrolün çalıştığından emin olmak için günlük bilgi mesajı üretir.
            </span>
          </label>
        </section>

        {/* Gelişmiş Seçiciler */}
        <section className="px-6 py-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            EBYS Tarama Seçicileri
          </h3>

          <label className="block">
            <span className="block text-xs font-medium text-slate-700 mb-1.5">
              Sayaç Anahtar Kelimeleri (virgülle ayırın)
            </span>
            <input
              type="text"
              value={config.ebysKeywords}
              onChange={(e) =>
                onChange({ ...config, ebysKeywords: e.target.value })
              }
              placeholder="Gelen Evrak, Gelen Yazılar, Okunmamış, İmza Bekleyen"
              className="w-full h-10 px-3 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
            />
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-slate-700 mb-1.5">
              Özel CSS Satır Seçicisi (isteğe bağlı)
            </span>
            <input
              type="text"
              value={config.incomingSelectorHint}
              onChange={(e) =>
                onChange({ ...config, incomingSelectorHint: e.target.value })
              }
              placeholder="Örn: #tblGelenEvrak tbody tr"
              className="w-full h-10 px-3 text-xs font-mono text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
            />
          </label>
        </section>
      </div>
    </aside>
  );
}
