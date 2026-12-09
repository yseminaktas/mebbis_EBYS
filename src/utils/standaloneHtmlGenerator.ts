import type { AutomationConfig } from '../types/automation';

const STANDALONE_INLINE_SCRIPT = String.raw`(function () {
  var cfgEl = document.getElementById('default-cfg');
  var DEFAULT_CFG = JSON.parse(cfgEl ? cfgEl.textContent : '{}');

  var DAY_META = [
    { code: 'MON', short: 'Pzt', tr: 'Pazartesi', cron: '1', py: 'monday' },
    { code: 'TUE', short: 'Sal', tr: 'Salı', cron: '2', py: 'tuesday' },
    { code: 'WED', short: 'Çar', tr: 'Çarşamba', cron: '3', py: 'wednesday' },
    { code: 'THU', short: 'Per', tr: 'Perşembe', cron: '4', py: 'thursday' },
    { code: 'FRI', short: 'Cum', tr: 'Cuma', cron: '5', py: 'friday' },
    { code: 'SAT', short: 'Cmt', tr: 'Cumartesi', cron: '6', py: 'saturday' },
    { code: 'SUN', short: 'Paz', tr: 'Pazar', cron: '0', py: 'sunday' }
  ];

  var cfg = Object.assign({}, DEFAULT_CFG);
  try {
    var saved = localStorage.getItem('mebbis_ebys_html_cfg');
    if (saved) {
      var parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object') {
        cfg = Object.assign({}, DEFAULT_CFG, parsed);
        if (!Array.isArray(cfg.weekdays) || cfg.weekdays.length === 0) {
          cfg.weekdays = DEFAULT_CFG.weekdays;
        }
      }
    }
  } catch (e) {}

  var activeTab = 'python';
  var simTimers = [];
  var simRunning = false;

  function saveCfg() {
    try {
      localStorage.setItem('mebbis_ebys_html_cfg', JSON.stringify(cfg));
    } catch (e) {}
  }

  function findDay(code) {
    for (var i = 0; i < DAY_META.length; i++) {
      if (DAY_META[i].code === code) return DAY_META[i];
    }
    return null;
  }

  function buildFiles() {
    var days = Array.isArray(cfg.weekdays) && cfg.weekdays.length ? cfg.weekdays : ['MON', 'TUE', 'WED', 'THU', 'FRI'];
    var parts = (cfg.scheduleTime || '08:30').split(':');
    var h = parseInt(parts[0] || '8', 10);
    var m = parseInt(parts[1] || '30', 10);

    var rawKw = String(cfg.ebysKeywords || '').split(',');
    var keywords = [];
    for (var i = 0; i < rawKw.length; i++) {
      var t = rawKw[i].trim();
      if (t) keywords.push(t);
    }
    if (!keywords.length) {
      keywords = ['Gelen Evrak', 'Gelen Yazılar', 'Okunmamış', 'İmza Bekleyen'];
    }
    var kwJson = JSON.stringify(keywords);
    var trDays = days.map(function (d) {
      var info = findDay(d);
      return info ? info.tr : d;
    }).join(', ');

    var pyScheduleLines = days.map(function (d) {
      var info = findDay(d);
      return '    schedule.every().' + (info ? info.py : 'monday') + '.at("' + cfg.scheduleTime + '").do(gorevi_calistir)';
    }).join('\n');

    var pyLines = [
      '#!/usr/bin/env python3',
      '# -*- coding: utf-8 -*-',
      '"""',
      'MEBBİS -> EBYS Otomatik Giriş ve Yeni Gelen Yazı Bildirim Otomasyonu',
      'Hedef URL: https://mebbis.meb.gov.tr/Default.aspx',
      'Tarayıcı : ' + (cfg.browser === 'chrome' ? 'Google Chrome' : 'Microsoft Edge') + ' (Selenium 4+)',
      'Zamanlama: ' + trDays + ' saat ' + cfg.scheduleTime,
      '"""',
      'import argparse',
      'import hashlib',
      'import json',
      'import logging',
      'import os',
      'import platform',
      'import smtplib',
      'import subprocess',
      'import sys',
      'import time',
      'from datetime import datetime',
      'from email.message import EmailMessage',
      'from pathlib import Path',
      'from dotenv import load_dotenv',
      'import requests',
      cfg.scheduleMode === 'python_service' ? 'import schedule' : null,
      'from selenium import webdriver',
      'from selenium.common.exceptions import TimeoutException, WebDriverException',
      'from selenium.webdriver.common.by import By',
      'from selenium.webdriver.support import expected_conditions as EC',
      'from selenium.webdriver.support.ui import WebDriverWait',
      cfg.browser === 'chrome'
        ? 'from selenium.webdriver.chrome.options import Options as BrowserOptions'
        : 'from selenium.webdriver.edge.options import Options as BrowserOptions',
      '',
      'BASE_DIR = Path(__file__).resolve().parent',
      'ENV_PATH = BASE_DIR / ".env"',
      'STATE_PATH = BASE_DIR / "gorulen_yazilar.json"',
      'LOG_PATH = BASE_DIR / "mebbis_otomasyon.log"',
      'MEBBIS_URL = "https://mebbis.meb.gov.tr/Default.aspx"',
      'SAYFA_ZAMAN_ASIMI = ' + cfg.pageTimeoutSeconds,
      'CAPTCHA_BEKLEME_SURESI = ' + cfg.captchaWaitSeconds,
      'TARAYICI_ACIK_KALSIN = ' + (cfg.keepBrowserOpen ? 'True' : 'False'),
      'ARKA_PLAN_MODU = ' + (cfg.headless ? 'True' : 'False'),
      'BOS_ISE_DE_BILDIR = ' + (cfg.notifyEvenIfEmpty ? 'True' : 'False'),
      'GELEN_YAZI_ANAHTARLARI = ' + kwJson,
      'OZEL_SATIR_SECICISI = ' + JSON.stringify(String(cfg.incomingSelectorHint || '').trim()),
      '',
      'load_dotenv(dotenv_path=ENV_PATH)',
      'logging.basicConfig(',
      '    level=logging.INFO,',
      '    format="%(asctime)s [%(levelname)s] %(message)s",',
      '    handlers=[',
      '        logging.FileHandler(LOG_PATH, encoding="utf-8"),',
      '        logging.StreamHandler(sys.stdout),',
      '    ],',
      ')',
      'logger = logging.getLogger("mebbis_ebys")',
      '',
      '',
      'def windows_masaustu_bildirimi(baslik, mesaj):',
      '    if platform.system() != "Windows":',
      '        logger.info("Bildirim: %s - %s", baslik, mesaj)',
      '        return',
      '    try:',
      '        from winotify import Notification, audio',
      '        toast = Notification(',
      '            app_id="MEBBIS EBYS Otomasyon",',
      '            title=baslik,',
      '            msg=mesaj[:240],',
      '            duration="long",',
      '        )',
      '        toast.set_audio(audio.Default, loop=False)',
      '        toast.show()',
      '        return',
      '    except Exception:',
      '        pass',
      '    temiz_baslik = baslik.replace(chr(34), "").replace(chr(39), "")',
      '    temiz_mesaj = mesaj[:200].replace(chr(34), "").replace(chr(39), "")',
      '    ps_cmd = (',
      '        "Add-Type -AssemblyName System.Windows.Forms; "',
      '        "$n=New-Object System.Windows.Forms.NotifyIcon; "',
      '        "$n.Icon=[System.Drawing.SystemIcons]::Information; "',
      '        "$n.Visible=$true; "',
      '        f"$n.ShowBalloonTip(10000, \\"{temiz_baslik}\\", \\"{temiz_mesaj}\\", [System.Windows.Forms.ToolTipIcon]::Info); "',
      '        "Start-Sleep -Seconds 3; $n.Dispose()"',
      '    )',
      '    subprocess.run(',
      '        ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps_cmd],',
      '        check=False,',
      '    )',
      '',
      '',
      'def telegram_bildirimi_gonder(baslik, mesaj):',
      '    token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()',
      '    chat_id = os.getenv("TELEGRAM_CHAT_ID", "").strip()',
      '    if not token or not chat_id:',
      '        return',
      '    url = f"https://api.telegram.org/bot{token}/sendMessage"',
      '    requests.post(url, json={"chat_id": chat_id, "text": f"*{baslik}*\\n\\n{mesaj}", "parse_mode": "Markdown"}, timeout=15)',
      '',
      '',
      'def eposta_bildirimi_gonder(baslik, mesaj):',
      '    host = os.getenv("SMTP_HOST", "").strip()',
      '    port = int(os.getenv("SMTP_PORT", "465"))',
      '    sender = os.getenv("SMTP_USER", "").strip()',
      '    password = os.getenv("SMTP_PASS", "").strip()',
      '    recipient = os.getenv("NOTIFY_EMAIL_TO", sender).strip()',
      '    if not all([host, sender, password, recipient]):',
      '        return',
      '    msg = EmailMessage()',
      '    msg["Subject"] = baslik',
      '    msg["From"] = sender',
      '    msg["To"] = recipient',
      '    msg.set_content(mesaj)',
      '    with smtplib.SMTP_SSL(host, port, timeout=20) as srv:',
      '        srv.login(sender, password)',
      '        srv.send_message(msg)',
      '',
      '',
      'def bildirim_gonder(baslik, mesaj):',
      '    logger.info("BİLDİRİM -> %s | %s", baslik, mesaj)',
      cfg.notifyWindowsToast ? '    windows_masaustu_bildirimi(baslik, mesaj)' : null,
      cfg.notifyTelegram ? '    telegram_bildirimi_gonder(baslik, mesaj)' : null,
      cfg.notifyEmail ? '    eposta_bildirimi_gonder(baslik, mesaj)' : null,
      '',
      '',
      'def tarayici_olustur():',
      '    options = BrowserOptions()',
      '    if ARKA_PLAN_MODU:',
      '        options.add_argument("--headless=new")',
      '    options.add_argument("--start-maximized")',
      '    options.add_argument("--disable-notifications")',
      '    options.add_argument("--lang=tr-TR")',
      '    if TARAYICI_ACIK_KALSIN and not ARKA_PLAN_MODU:',
      '        options.add_experimental_option("detach", True)',
      cfg.browser === 'chrome'
        ? '    driver = webdriver.Chrome(options=options)'
        : '    driver = webdriver.Edge(options=options)',
      '    driver.set_page_load_timeout(SAYFA_ZAMAN_ASIMI)',
      '    return driver',
      '',
      '',
      'def ilk_bulunan_eleman(driver, seciciler, timeout=8):',
      '    wait = WebDriverWait(driver, timeout)',
      '    for by, val in seciciler:',
      '        try:',
      '            el = wait.until(EC.presence_of_element_located((by, val)))',
      '            if el.is_displayed():',
      '                return el',
      '        except TimeoutException:',
      '            continue',
      '    return None',
      '',
      '',
      'def mebbis_giris_yap(driver):',
      '    kullanici = os.getenv("MEBBIS_KULLANICI", "").strip()',
      '    sifre = os.getenv("MEBBIS_SIFRE", "").strip()',
      '    if not kullanici or not sifre:',
      '        raise RuntimeError(".env dosyasında MEBBIS_KULLANICI ve MEBBIS_SIFRE tanımlı olmalıdır.")',
      '    driver.get(MEBBIS_URL)',
      '    k_inp = ilk_bulunan_eleman(driver, [(By.ID, "txtKullaniciAd"), (By.NAME, "txtKullaniciAd"), (By.CSS_SELECTOR, "input[type=text]")], SAYFA_ZAMAN_ASIMI)',
      '    s_inp = ilk_bulunan_eleman(driver, [(By.ID, "txtSifre"), (By.NAME, "txtSifre"), (By.CSS_SELECTOR, "input[type=password]")], 10)',
      '    if not k_inp or not s_inp:',
      '        return False',
      '    k_inp.clear()',
      '    k_inp.send_keys(kullanici)',
      '    s_inp.clear()',
      '    s_inp.send_keys(sifre)',
      '    cap = ilk_bulunan_eleman(driver, [(By.ID, "txtGuvenlikKod"), (By.CSS_SELECTOR, "input[id*=Guvenlik]")], 3)',
      '    if cap is not None:',
      '        cap.click()',
      '        bildirim_gonder("MEBBİS Güvenlik Kodu", f"{CAPTCHA_BEKLEME_SURESI} sn içinde kodu giriniz.")',
      '        t0 = time.time()',
      '        while time.time() - t0 < CAPTCHA_BEKLEME_SURESI:',
      '            if "Default.aspx" not in driver.current_url:',
      '                return True',
      '            time.sleep(2)',
      '        return False',
      '    btn = ilk_bulunan_eleman(driver, [(By.ID, "btnGiris"), (By.CSS_SELECTOR, "input[type=submit], button[type=submit]")], 8)',
      '    if btn:',
      '        btn.click()',
      '    else:',
      '        s_inp.submit()',
      '    WebDriverWait(driver, SAYFA_ZAMAN_ASIMI).until(',
      '        lambda d: "Default.aspx" not in d.current_url or len(d.find_elements(By.XPATH, "//*[contains(translate(., \\"ebys\\", \\"EBYS\\"), \\"EBYS\\")]")) > 0',
      '    )',
      '    return True',
      '',
      '',
      'def ebys_modulunu_ac(driver):',
      '    mevcut = set(driver.window_handles)',
      '    el = ilk_bulunan_eleman(',
      '        driver,',
      '        [',
      '            (By.XPATH, "//a[contains(translate(., \\"ebys\\", \\"EBYS\\"), \\"EBYS\\")]"),',
      '            (By.XPATH, "//*[contains(@onclick, \\"EBYS\\") or contains(@href, \\"EBYS\\")]"),',
      '        ],',
      '        SAYFA_ZAMAN_ASIMI,',
      '    )',
      '    if not el:',
      '        return False',
      '    el.click()',
      '    try:',
      '        WebDriverWait(driver, 10).until(lambda d: len(d.window_handles) > len(mevcut))',
      '        yeni = [h for h in driver.window_handles if h not in mevcut]',
      '        if yeni:',
      '            driver.switch_to.window(yeni[-1])',
      '    except TimeoutException:',
      '        pass',
      '    time.sleep(4)',
      '    return True',
      '',
      '',
      'def yeni_gelen_yazilari_kontrol_et(driver):',
      '    kayitlar = json.loads(STATE_PATH.read_text(encoding="utf-8")) if STATE_PATH.exists() else {}',
      '    yeni_satirlar = []',
      '    sayac = 0',
      '',
      '    def tara():',
      '        nonlocal sayac',
      '        for kw in GELEN_YAZI_ANAHTARLARI:',
      '            xpath = f"//*[contains(text(), \\"{kw}\\")]"',
      '            for el in driver.find_elements(By.XPATH, xpath)[:8]:',
      '                for tok in el.text.replace("(", " ").replace(")", " ").split():',
      '                    if tok.isdigit() and 0 < int(tok) < 10000:',
      '                        sayac = max(sayac, int(tok))',
      '        sec = [OZEL_SATIR_SECICISI] if OZEL_SATIR_SECICISI else []',
      '        sec.append("tr.unread, tr.okunmamis, .k-grid-content tbody tr, table tbody tr")',
      '        for css in sec:',
      '            for row in driver.find_elements(By.CSS_SELECTOR, css)[:25]:',
      '                txt = " ".join(row.text.split())[:160]',
      '                if len(txt) > 12:',
      '                    hsh = hashlib.sha256(txt.encode("utf-8")).hexdigest()[:16]',
      '                    if hsh not in kayitlar:',
      '                        kayitlar[hsh] = datetime.now().strftime("%Y-%m-%d %H:%M")',
      '                        yeni_satirlar.append(txt)',
      '',
      '    tara()',
      '    for idx in range(len(driver.find_elements(By.TAG_NAME, "iframe"))):',
      '        try:',
      '            driver.switch_to.frame(idx)',
      '            tara()',
      '            driver.switch_to.default_content()',
      '        except Exception:',
      '            driver.switch_to.default_content()',
      '',
      '    if yeni_satirlar or sayac > 0:',
      '        STATE_PATH.write_text(json.dumps(kayitlar, ensure_ascii=False, indent=2), encoding="utf-8")',
      '        ozet = "\\n".join(yeni_satirlar[:5]) or f"Okunmamış sayısı: {sayac}"',
      '        bildirim_gonder(f"EBYS: {max(len(yeni_satirlar), sayac)} Yeni Yazı", ozet)',
      '    elif BOS_ISE_DE_BILDIR:',
      '        bildirim_gonder("EBYS Kontrolü", "Yeni gelen yazı bulunamadı.")',
      '',
      '',
      'def gorevi_calistir():',
      '    driver = None',
      '    try:',
      '        driver = tarayici_olustur()',
      '        if mebbis_giris_yap(driver) and ebys_modulunu_ac(driver):',
      '            yeni_gelen_yazilari_kontrol_et(driver)',
      '    except WebDriverException as exc:',
      '        bildirim_gonder("EBYS Tarayıcı Hatası", str(exc))',
      '    finally:',
      '        if driver and (not TARAYICI_ACIK_KALSIN or ARKA_PLAN_MODU):',
      '            driver.quit()',
      '',
      '',
      'def main():',
      '    parser = argparse.ArgumentParser(description="MEBBİS EBYS Tarayıcı Otomasyonu")',
      '    parser.add_argument("--test-bildirim", action="store_true")',
      '    args = parser.parse_args()',
      '    if args.test_bildirim:',
      '        bildirim_gonder("Test Bildirimi", "Bildirim sistemi hazır.")',
      '        return',
      cfg.scheduleMode === 'python_service'
        ? pyScheduleLines + '\n    while True:\n        schedule.run_pending()\n        time.sleep(20)'
        : '    gorevi_calistir()',
      '',
      '',
      'if __name__ == "__main__":',
      '    main()'
    ];

    var py = pyLines.filter(function (line) { return line !== null; }).join('\n') + '\n';

    var env = [
      'MEBBIS_KULLANICI="TC_KIMLIK"',
      'MEBBIS_SIFRE="MEBBIS_SIFRE"',
      cfg.notifyTelegram ? 'TELEGRAM_BOT_TOKEN=""\nTELEGRAM_CHAT_ID=""' : null,
      cfg.notifyEmail ? 'SMTP_HOST="smtp.gmail.com"\nSMTP_PORT="465"\nSMTP_USER=""\nSMTP_PASS=""\nNOTIFY_EMAIL_TO=""' : null
    ].filter(function (x) { return x !== null; }).join('\n') + '\n';

    var reqList = ['selenium>=4.20.0', 'python-dotenv>=1.0.1', 'requests>=2.32.0'];
    if (cfg.notifyWindowsToast) reqList.push('winotify>=1.1.0');
    if (cfg.scheduleMode === 'python_service') reqList.push('schedule>=1.2.2');
    var reqs = reqList.join('\n') + '\n';

    var schedName = 'gorev_kur.bat';
    var sched = '';
    if (cfg.scheduleMode === 'windows_task') {
      sched = [
        '@echo off',
        'chcp 65001 >nul',
        'set "PY_FILE=%~dp0mebbis_ebys_otomasyon.py"',
        'for /f "delims=" %%i in (\x27where python\x27) do set "PY_EXE=%%i" & goto :ok',
        ':ok',
        'schtasks /Create /TN "MEBBIS_EBYS_Gunluk_Kontrol" /TR "\\"%PY_EXE%\\" \\"%PY_FILE%\\"" /SC WEEKLY /D ' + days.join(',') + ' /ST ' + cfg.scheduleTime + ' /F',
        'pause'
      ].join('\n') + '\n';
    } else if (cfg.scheduleMode === 'unix_cron') {
      schedName = 'cron_kur.sh';
      var cDays = days.map(function (d) {
        var info = findDay(d);
        return info ? info.cron : '1';
      }).join(',');
      sched = [
        '#!/usr/bin/env bash',
        '(crontab -l 2>/dev/null | grep -v "mebbis_ebys_otomasyon.py"; echo "' + m + ' ' + h + ' * * ' + cDays + ' DISPLAY=:0 $(command -v python3) $(pwd)/mebbis_ebys_otomasyon.py") | crontab -',
        'echo "Crontab güncellendi."'
      ].join('\n') + '\n';
    } else {
      schedName = 'servis_baslat.bat';
      sched = '@echo off\npython mebbis_ebys_otomasyon.py\npause\n';
    }

    var guide = [
      'MEBBİS EBYS OTOMASYON KURULUM REHBERİ',
      '=======================================',
      '1. .env.example dosyasının adını .env yapın ve MEBBİS bilgilerinizi girin.',
      '2. Terminalde "pip install -r requirements.txt" komutunu çalıştırın.',
      '3. Bildirim testi: python mebbis_ebys_otomasyon.py --test-bildirim',
      '4. Zamanlama: ' + schedName + ' dosyasını çalıştırın (' + trDays + ' ' + cfg.scheduleTime + ').'
    ].join('\n') + '\n';

    return {
      python: { label: 'Python Betiği', name: 'mebbis_ebys_otomasyon.py', content: py },
      env: { label: '.env Şablonu', name: '.env.example', content: env },
      req: { label: 'requirements.txt', name: 'requirements.txt', content: reqs },
      sched: { label: schedName, name: schedName, content: sched },
      guide: { label: 'Kurulum Rehberi', name: 'KURULUM.txt', content: guide }
    };
  }

  var CRC = new Uint32Array(256);
  for (var ci = 0; ci < 256; ci++) {
    var cv = ci;
    for (var ck = 0; ck < 8; ck++) {
      cv = (cv & 1) ? (0xedb88320 ^ (cv >>> 1)) : (cv >>> 1);
    }
    CRC[ci] = cv >>> 0;
  }

  function crc32(bytes) {
    var crc = 0xffffffff;
    for (var i = 0; i < bytes.length; i++) {
      crc = CRC[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function makeZip(entries) {
    var enc = new TextEncoder();
    var locals = [];
    var centrals = [];
    var offset = 0;

    for (var i = 0; i < entries.length; i++) {
      var nb = enc.encode(entries[i].name);
      var db = enc.encode(entries[i].content);
      var sum = crc32(db);

      var lh = new Uint8Array(30 + nb.length);
      var lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint32(14, sum, true);
      lv.setUint32(18, db.length, true);
      lv.setUint32(22, db.length, true);
      lv.setUint16(26, nb.length, true);
      lh.set(nb, 30);
      locals.push(lh, db);

      var ch = new Uint8Array(46 + nb.length);
      var cvw = new DataView(ch.buffer);
      cvw.setUint32(0, 0x02014b50, true);
      cvw.setUint16(4, 20, true);
      cvw.setUint16(6, 20, true);
      cvw.setUint16(8, 0x0800, true);
      cvw.setUint32(16, sum, true);
      cvw.setUint32(20, db.length, true);
      cvw.setUint32(24, db.length, true);
      cvw.setUint16(28, nb.length, true);
      cvw.setUint32(42, offset, true);
      ch.set(nb, 46);
      centrals.push(ch);

      offset += lh.length + db.length;
    }

    var cSize = 0;
    for (var j = 0; j < centrals.length; j++) cSize += centrals[j].length;

    var end = new Uint8Array(22);
    var ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, cSize, true);
    ev.setUint32(16, offset, true);

    var parts = locals.concat(centrals, [end]);
    return new Blob(parts, { type: 'application/zip' });
  }

  function downloadBlob(blob, name) {
    var u = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = u;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(u);
  }

  function renderSimulation(steps) {
    var listEl = document.getElementById('simList');
    if (!listEl) return;
    listEl.innerHTML = '';
    for (var i = 0; i < steps.length; i++) {
      var st = steps[i];
      var row = document.createElement('div');
      row.className = 'sim-row';
      var left = document.createElement('div');
      left.className = 'sim-left';
      var timeSpan = document.createElement('span');
      timeSpan.className = 'sim-time';
      timeSpan.textContent = st.timeOffset;
      var textWrap = document.createElement('div');
      var titleEl = document.createElement('div');
      titleEl.className = 'sim-title';
      titleEl.textContent = (i + 1) + '. ' + st.title;
      var detailEl = document.createElement('div');
      detailEl.className = 'sim-detail';
      detailEl.textContent = st.detail;
      textWrap.appendChild(titleEl);
      textWrap.appendChild(detailEl);
      left.appendChild(timeSpan);
      left.appendChild(textWrap);

      var statusEl = document.createElement('span');
      statusEl.className = 'sim-status ' + st.status;
      statusEl.textContent =
        st.status === 'success' ? 'Tamamlandı' : st.status === 'running' ? 'İşleniyor' : 'Hazır';

      row.appendChild(left);
      row.appendChild(statusEl);
      listEl.appendChild(row);
    }
  }

  function getSimSteps() {
    var browserLabel = cfg.browser === 'chrome' ? 'Chrome' : 'Edge';
    var channels = [];
    if (cfg.notifyWindowsToast) channels.push('Windows Toast');
    if (cfg.notifyTelegram) channels.push('Telegram');
    if (cfg.notifyEmail) channels.push('E-posta');
    return [
      {
        timeOffset: cfg.scheduleTime,
        title: 'Zamanlayıcı Tetiklemesi',
        detail: 'Belirlenen saatte otomasyon betiği başlatıldı.',
        status: 'idle'
      },
      {
        timeOffset: '+03s',
        title: 'MEBBİS Girişi (' + browserLabel + ')',
        detail: '.env dosyasındaki bilgilerle mebbis.meb.gov.tr/Default.aspx oturumu açılıyor.',
        status: 'idle'
      },
      {
        timeOffset: '+07s',
        title: 'EBYS Modülüne Geçiş',
        detail: 'Portal menüsünden EBYS bağlantısı açıldı.',
        status: 'idle'
      },
      {
        timeOffset: '+11s',
        title: 'Gelen Yazı Taraması',
        detail: 'Gelen yazılar gorulen_yazilar.json ile karşılaştırılıyor.',
        status: 'idle'
      },
      {
        timeOffset: '+13s',
        title: 'Bildirim Gönderimi',
        detail: channels.length
          ? 'Yeni yazılar şu kanallara iletildi: ' + channels.join(', ') + '.'
          : 'Yalnızca günlük kaydı tutuldu.',
        status: 'idle'
      }
    ];
  }

  function render() {
    document.getElementById('scheduleTime').value = cfg.scheduleTime;
    document.getElementById('scheduleMode').value = cfg.scheduleMode;
    document.getElementById('browserSelect').value = cfg.browser;
    document.getElementById('captchaWait').value = cfg.captchaWaitSeconds;
    document.getElementById('keepOpen').checked = !!cfg.keepBrowserOpen;
    document.getElementById('keepOpen').disabled = !!cfg.headless;
    document.getElementById('headlessMode').checked = !!cfg.headless;
    document.getElementById('notifyToast').checked = !!cfg.notifyWindowsToast;
    document.getElementById('notifyTelegram').checked = !!cfg.notifyTelegram;
    document.getElementById('notifyEmail').checked = !!cfg.notifyEmail;
    document.getElementById('notifyEmpty').checked = !!cfg.notifyEvenIfEmpty;
    document.getElementById('ebysKeywords').value = cfg.ebysKeywords || '';
    document.getElementById('selectorHint').value = cfg.incomingSelectorHint || '';

    document.getElementById('heroTitle').textContent =
      'Hafta İçi ' + cfg.scheduleTime + ' MEBBİS EBYS Tarayıcı Otomasyonu';
    var dText = cfg.weekdays.map(function (d) {
      var info = findDay(d);
      return info ? info.short : d;
    }).join(', ');
    document.getElementById('summaryLine').textContent =
      dText + ' ' + cfg.scheduleTime + ' · ' + (cfg.browser === 'chrome' ? 'Google Chrome' : 'Microsoft Edge');

    var daysGrid = document.getElementById('daysGrid');
    daysGrid.innerHTML = '';
    DAY_META.forEach(function (d) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'day-btn' + (cfg.weekdays.indexOf(d.code) !== -1 ? ' active' : '');
      btn.textContent = d.short;
      btn.onclick = function () {
        var exists = cfg.weekdays.indexOf(d.code) !== -1;
        if (exists && cfg.weekdays.length === 1) return;
        cfg.weekdays = DAY_META
          .map(function (x) { return x.code; })
          .filter(function (code) {
            return exists ? (code !== d.code && cfg.weekdays.indexOf(code) !== -1) : (code === d.code || cfg.weekdays.indexOf(code) !== -1);
          });
        saveCfg();
        render();
      };
      daysGrid.appendChild(btn);
    });

    var files = buildFiles();
    var tabsEl = document.getElementById('fileTabs');
    tabsEl.innerHTML = '';
    Object.keys(files).forEach(function (k) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'tab-btn' + (activeTab === k ? ' active' : '');
      b.textContent = files[k].label;
      b.onclick = function () {
        activeTab = k;
        render();
      };
      tabsEl.appendChild(b);
    });

    var cur = files[activeTab];
    document.getElementById('fileMetaName').textContent =
      cur.name + ' · ' + cur.content.split('\n').length + ' satır';
    document.getElementById('codeViewer').textContent = cur.content;

    if (!simRunning) {
      renderSimulation(getSimSteps());
    }
  }

  document.getElementById('scheduleTime').onchange = function (e) { cfg.scheduleTime = e.target.value || '08:30'; saveCfg(); render(); };
  document.getElementById('scheduleMode').onchange = function (e) { cfg.scheduleMode = e.target.value; saveCfg(); render(); };
  document.getElementById('browserSelect').onchange = function (e) { cfg.browser = e.target.value; saveCfg(); render(); };
  document.getElementById('captchaWait').onchange = function (e) { cfg.captchaWaitSeconds = Math.max(15, parseInt(e.target.value, 10) || 90); saveCfg(); render(); };
  document.getElementById('keepOpen').onchange = function (e) { cfg.keepBrowserOpen = e.target.checked; saveCfg(); render(); };
  document.getElementById('headlessMode').onchange = function (e) { cfg.headless = e.target.checked; if (cfg.headless) cfg.keepBrowserOpen = false; saveCfg(); render(); };
  document.getElementById('notifyToast').onchange = function (e) { cfg.notifyWindowsToast = e.target.checked; saveCfg(); render(); };
  document.getElementById('notifyTelegram').onchange = function (e) { cfg.notifyTelegram = e.target.checked; saveCfg(); render(); };
  document.getElementById('notifyEmail').onchange = function (e) { cfg.notifyEmail = e.target.checked; saveCfg(); render(); };
  document.getElementById('notifyEmpty').onchange = function (e) { cfg.notifyEvenIfEmpty = e.target.checked; saveCfg(); render(); };
  document.getElementById('ebysKeywords').oninput = function (e) { cfg.ebysKeywords = e.target.value; saveCfg(); render(); };
  document.getElementById('selectorHint').oninput = function (e) { cfg.incomingSelectorHint = e.target.value; saveCfg(); render(); };

  document.getElementById('btnReset').onclick = function () {
    cfg = Object.assign({}, DEFAULT_CFG);
    saveCfg();
    render();
  };

  document.getElementById('btnSim').onclick = function () {
    for (var i = 0; i < simTimers.length; i++) clearTimeout(simTimers[i]);
    simTimers = [];
    var steps = getSimSteps();
    steps[0].status = 'running';
    simRunning = true;
    renderSimulation(steps);

    steps.forEach(function (_, idx) {
      var t = setTimeout(function () {
        for (var j = 0; j < steps.length; j++) {
          if (j <= idx) steps[j].status = 'success';
          else if (j === idx + 1) steps[j].status = 'running';
          else steps[j].status = 'idle';
        }
        if (idx === steps.length - 1) simRunning = false;
        renderSimulation(steps);
      }, (idx + 1) * 400);
      simTimers.push(t);
    });
  };

  document.getElementById('btnCopy').onclick = function () {
    var cur = buildFiles()[activeTab];
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(cur.content);
    }
    var btn = document.getElementById('btnCopy');
    btn.textContent = 'Kopyalandı';
    setTimeout(function () { btn.textContent = 'Kopyala'; }, 1500);
  };

  document.getElementById('btnDownloadOne').onclick = function () {
    var cur = buildFiles()[activeTab];
    downloadBlob(new Blob([cur.content], { type: 'text/plain;charset=utf-8' }), cur.name);
  };

  document.getElementById('btnDownloadZip').onclick = function () {
    var files = buildFiles();
    var list = Object.keys(files).map(function (k) {
      return { name: files[k].name, content: files[k].content };
    });
    downloadBlob(makeZip(list), 'mebbis_ebys_otomasyon.zip');
  };

  render();
})();`;

export function generateStandaloneHtml(initialConfig: AutomationConfig): string {
  const safeJson = JSON.stringify(initialConfig).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>MEBBİS EBYS Otomasyon Stüdyosu</title>
  <meta name="description" content="Hafta içi her gün 08.30'da MEBBİS üzerinden EBYS modülünü açan, yeni gelen yazıları kontrol edip bildirim gönderen Python Selenium otomasyon üreticisi." />
  <style>
    :root {
      --bg: #f8fafc;
      --surface: #ffffff;
      --border: #e2e8f0;
      --text: #0f172a;
      --muted: #64748b;
      --accent: #1d4ed8;
      --accent-hover: #1e40af;
      --code-bg: #020617;
      --code-text: #f1f5f9;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    header {
      background: var(--surface);
      border-bottom: 1px solid var(--border);
    }
    .header-inner {
      max-width: 1320px;
      margin: 0 auto;
      padding: 0 24px;
      height: 64px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 24px;
    }
    .brand {
      font-weight: 700;
      font-size: 16px;
      color: var(--text);
      text-decoration: none;
      white-space: nowrap;
    }
    nav {
      display: flex;
      gap: 24px;
      font-size: 14px;
      font-weight: 500;
    }
    nav a {
      color: var(--muted);
      text-decoration: none;
      white-space: nowrap;
    }
    nav a:hover { color: var(--text); }
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 9px 16px;
      font-size: 12px;
      font-weight: 600;
      border-radius: 8px;
      border: 1px solid transparent;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.15s ease, border-color 0.15s ease;
    }
    .btn-primary { background: var(--accent); color: #fff; }
    .btn-primary:hover { background: var(--accent-hover); }
    .btn-dark { background: #0f172a; color: #fff; }
    .btn-dark:hover { background: #1e293b; }
    .btn-outline { background: #fff; color: #334155; border-color: var(--border); }
    .btn-outline:hover { background: #f8fafc; }
    main {
      max-width: 1320px;
      margin: 0 auto;
      padding: 32px 24px 48px;
    }
    .hero {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
      padding-bottom: 24px;
      border-bottom: 1px solid var(--border);
      margin-bottom: 24px;
    }
    .hero h1 {
      margin: 0;
      font-size: 26px;
      font-weight: 700;
      letter-spacing: -0.02em;
    }
    .hero p {
      margin: 8px 0 0;
      font-size: 14px;
      color: var(--muted);
      max-width: 680px;
    }
    .meta-line {
      font-size: 12px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }
    .grid {
      display: grid;
      grid-template-columns: 380px minmax(0, 1fr);
      gap: 24px;
      align-items: start;
    }
    @media (max-width: 960px) {
      .grid { grid-template-columns: 1fr; }
      nav { display: none; }
    }
    .panel {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      overflow: hidden;
    }
    .panel-head {
      padding: 16px 20px;
      border-bottom: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .panel-head h2 {
      margin: 0;
      font-size: 15px;
      font-weight: 600;
    }
    .panel-head p {
      margin: 2px 0 0;
      font-size: 12px;
      color: var(--muted);
    }
    .section {
      padding: 18px 20px;
      border-bottom: 1px solid var(--border);
    }
    .section:last-child { border-bottom: 0; }
    .section h3 {
      margin: 0 0 12px;
      font-size: 13px;
      font-weight: 600;
    }
    .field { margin-bottom: 12px; }
    .field:last-child { margin-bottom: 0; }
    .field label {
      display: block;
      font-size: 12px;
      font-weight: 500;
      color: #334155;
      margin-bottom: 6px;
    }
    input[type="text"], input[type="time"], input[type="number"], select {
      width: 100%;
      height: 38px;
      padding: 0 10px;
      font-size: 13px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      background: #fff;
      color: var(--text);
    }
    .row-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    .days-grid {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      gap: 6px;
    }
    .day-btn {
      height: 34px;
      font-size: 12px;
      font-weight: 500;
      border-radius: 7px;
      border: 1px solid var(--border);
      background: #fff;
      color: #475569;
      cursor: pointer;
    }
    .day-btn.active {
      background: var(--accent);
      border-color: var(--accent);
      color: #fff;
    }
    .check-row {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      margin-bottom: 10px;
      font-size: 12px;
      color: #334155;
      cursor: pointer;
    }
    .check-row:last-child { margin-bottom: 0; }
    .check-row input { margin-top: 3px; }
    .tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      padding: 4px;
      background: #f1f5f9;
      border-radius: 8px;
    }
    .tab-btn {
      padding: 6px 12px;
      font-size: 12px;
      font-weight: 500;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: #475569;
      cursor: pointer;
    }
    .tab-btn.active {
      background: #fff;
      color: var(--text);
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
    }
    .file-meta {
      padding: 10px 20px;
      background: #f8fafc;
      border-bottom: 1px solid var(--border);
      font-size: 12px;
      color: var(--muted);
      display: flex;
      justify-content: space-between;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    pre.code-box {
      margin: 0;
      padding: 16px 20px;
      background: var(--code-bg);
      color: var(--code-text);
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12px;
      line-height: 1.65;
      overflow: auto;
      max-height: 580px;
      tab-size: 4;
    }
    .sim-row {
      padding: 12px 20px;
      border-bottom: 1px solid #f1f5f9;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      font-size: 12px;
    }
    .sim-row:last-child { border-bottom: 0; }
    .sim-left { display: flex; align-items: flex-start; gap: 16px; }
    .sim-time { font-family: ui-monospace, Menlo, monospace; color: #94a3b8; width: 42px; flex-shrink: 0; }
    .sim-title { font-weight: 600; color: #0f172a; }
    .sim-detail { color: #64748b; margin-top: 2px; }
    .sim-status { font-weight: 600; white-space: nowrap; }
    .sim-status.idle { color: #94a3b8; }
    .sim-status.running { color: #1d4ed8; }
    .sim-status.success { color: #15803d; }
    footer {
      border-top: 1px solid var(--border);
      background: var(--surface);
      padding: 16px 24px;
      font-size: 12px;
      color: var(--muted);
    }
    .footer-inner {
      max-width: 1320px;
      margin: 0 auto;
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
    }
  </style>
</head>
<body>
  <header>
    <div class="header-inner">
      <a href="#top" class="brand">MEBBİS Otomasyon Stüdyosu</a>
      <nav>
        <a href="#yapilandirma">Yapılandırma</a>
        <a href="#akis-simulasyonu">Akış Önizleme</a>
        <a href="#uretilen-dosyalar">Üretilen Dosyalar</a>
        <a href="#kurulum-bilgi">Kurulum</a>
      </nav>
      <button type="button" class="btn btn-primary" id="btnDownloadZip">Paketi İndir (.zip)</button>
    </div>
  </header>

  <main id="top">
    <div class="hero">
      <div>
        <h1 id="heroTitle">Hafta İçi 08:30 MEBBİS EBYS Tarayıcı Otomasyonu</h1>
        <p>Python ve Selenium kullanarak belirlenen saatte MEBBİS oturumunu açar, EBYS modülüne geçer ve yeni gelen yazıları tespit ettiğinde bildirim gönderir.</p>
      </div>
      <div class="meta-line" id="summaryLine"></div>
    </div>

    <div class="grid">
      <aside class="panel" id="yapilandirma">
        <div class="panel-head">
          <div>
            <h2>01. Otomasyon Yapılandırması</h2>
            <p>Değişiklikler betiğe anında yansır.</p>
          </div>
          <button type="button" class="btn btn-outline" id="btnReset">Sıfırla</button>
        </div>

        <div class="section">
          <h3>Zamanlama ve Günler</h3>
          <div class="row-2 field">
            <div>
              <label for="scheduleTime">Başlatma Saati</label>
              <input type="time" id="scheduleTime" />
            </div>
            <div>
              <label for="scheduleMode">Zamanlayıcı Türü</label>
              <select id="scheduleMode">
                <option value="windows_task">Windows Görev Zamanlayıcı</option>
                <option value="python_service">Python Sürekli Servis</option>
                <option value="unix_cron">macOS / Linux Cron</option>
              </select>
            </div>
          </div>
          <div class="field">
            <label>Çalışma Günleri</label>
            <div class="days-grid" id="daysGrid"></div>
          </div>
        </div>

        <div class="section">
          <h3>Tarayıcı ve Giriş</h3>
          <div class="row-2 field">
            <div>
              <label for="browserSelect">Tarayıcı</label>
              <select id="browserSelect">
                <option value="chrome">Google Chrome</option>
                <option value="edge">Microsoft Edge</option>
              </select>
            </div>
            <div>
              <label for="captchaWait">CAPTCHA Bekleme (sn)</label>
              <input type="number" id="captchaWait" min="15" max="300" step="15" />
            </div>
          </div>
          <label class="check-row">
            <input type="checkbox" id="keepOpen" />
            <span><strong>EBYS açıldıktan sonra tarayıcıyı açık bırak</strong></span>
          </label>
          <label class="check-row">
            <input type="checkbox" id="headlessMode" />
            <span><strong>Arka planda çalıştır (Headless)</strong></span>
          </label>
        </div>

        <div class="section">
          <h3>Bildirim Kanalları</h3>
          <label class="check-row">
            <input type="checkbox" id="notifyToast" />
            <span><strong>Windows Masaüstü Bildirimi (Toast)</strong></span>
          </label>
          <label class="check-row">
            <input type="checkbox" id="notifyTelegram" />
            <span><strong>Telegram Bot Mesajı</strong></span>
          </label>
          <label class="check-row">
            <input type="checkbox" id="notifyEmail" />
            <span><strong>E-posta Bildirimi (SMTP)</strong></span>
          </label>
          <label class="check-row">
            <input type="checkbox" id="notifyEmpty" />
            <span><strong>Yeni yazı yoksa da özet bildirimi gönder</strong></span>
          </label>
        </div>

        <div class="section">
          <h3>EBYS Seçicileri</h3>
          <div class="field">
            <label for="ebysKeywords">Sayaç Anahtar Kelimeleri</label>
            <input type="text" id="ebysKeywords" />
          </div>
          <div class="field">
            <label for="selectorHint">Özel CSS Satır Seçicisi</label>
            <input type="text" id="selectorHint" placeholder="Örn: #tblGelenEvrak tbody tr" />
          </div>
        </div>
      </aside>

      <div style="display:flex;flex-direction:column;gap:24px;">
        <section class="panel" id="akis-simulasyonu">
          <div class="panel-head">
            <div>
              <h2>02. Çalışma Akışı Önizlemesi</h2>
              <p>Adım sırasını ve bildirim akışını test edin.</p>
            </div>
            <button type="button" class="btn btn-outline" id="btnSim">Akışı Test Et</button>
          </div>
          <div id="simList"></div>
        </section>

        <section class="panel" id="uretilen-dosyalar">
          <div class="panel-head" style="flex-wrap:wrap;">
            <div class="tabs" id="fileTabs"></div>
            <div style="display:flex;gap:8px;">
              <button type="button" class="btn btn-outline" id="btnCopy">Kopyala</button>
              <button type="button" class="btn btn-dark" id="btnDownloadOne">Dosyayı İndir</button>
            </div>
          </div>
          <div class="file-meta">
            <span id="fileMetaName"></span>
            <span>UTF-8</span>
          </div>
          <pre class="code-box" id="codeViewer"></pre>
        </section>

        <section class="panel" id="kurulum-bilgi">
          <div class="panel-head">
            <div>
              <h2>03. Kurulum Adımları</h2>
              <p>İndirilen .zip paketini yerel bir klasöre çıkarıp aşağıdaki adımları uygulayın.</p>
            </div>
          </div>
          <div class="section" style="font-size:13px;color:#334155;">
            <p style="margin-top:0;">1. <code>.env.example</code> dosyasının adını <code>.env</code> yapın ve T.C. Kimlik / MEBBİS şifrenizi girin.</p>
            <p>2. Komut satırında <code>pip install -r requirements.txt</code> ile Selenium ve gerekli paketleri kurun.</p>
            <p style="margin-bottom:0;">3. Windows üzerinde <code>gorev_kur.bat</code> dosyasını yönetici olarak çalıştırarak hafta içi 08:30 görevini tanımlayın.</p>
          </div>
        </section>
      </div>
    </div>
  </main>

  <footer>
    <div class="footer-inner">
      <span>Hedef: https://mebbis.meb.gov.tr/Default.aspx</span>
      <span>GitHub Pages uyumlu statik HTML uygulaması</span>
    </div>
  </footer>

  <script id="default-cfg" type="application/json">${safeJson}</script>
  <script>${STANDALONE_INLINE_SCRIPT}</script>
</body>
</html>
`;
}

export function generateGithubPagesReadme(): string {
  return `# MEBBİS EBYS Otomasyon Stüdyosu

Bu klasör, herhangi bir derleme aracı gerektirmeden doğrudan **GitHub Pages** üzerinde çalışacak şekilde hazırlanmış \`index.html\` uygulamasını içerir.

## GitHub Pages'te Yayınlama Adımları

1. GitHub'da yeni bir depo (repository) oluşturun.
2. Bu paketin içindeki \`index.html\` ve \`.nojekyll\` dosyalarını deponun ana dizinine yükleyin (veya \`git push\` ile gönderin).
3. Depo sayfasında **Settings → Pages** menüsüne girin.
4. **Build and deployment → Source** altında **Deploy from a branch** seçeneğini belirleyin.
5. Dal olarak \`main\`, klasör olarak \`/ (root)\` seçip **Save** düğmesine tıklayın.
6. 1-2 dakika içinde sayfanız \`https://<kullanici-adiniz>.github.io/<depo-adiniz>/\` adresinde yayına alınacaktır.
`;
}
