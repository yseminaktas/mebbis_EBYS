import type { AutomationConfig, GeneratedBundle, WeekdayCode } from '../types/automation';

const DAY_LABELS_TR: Record<WeekdayCode, string> = {
  MON: 'Pazartesi',
  TUE: 'Salı',
  WED: 'Çarşamba',
  THU: 'Perşembe',
  FRI: 'Cuma',
  SAT: 'Cumartesi',
  SUN: 'Pazar',
};

const CRON_DAY_MAP: Record<WeekdayCode, string> = {
  SUN: '0',
  MON: '1',
  TUE: '2',
  WED: '3',
  THU: '4',
  FRI: '5',
  SAT: '6',
};

const SCHEDULE_PY_MAP: Record<WeekdayCode, string> = {
  MON: 'monday',
  TUE: 'tuesday',
  WED: 'wednesday',
  THU: 'thursday',
  FRI: 'friday',
  SAT: 'saturday',
  SUN: 'sunday',
};

export function generateAutomationBundle(config: AutomationConfig): GeneratedBundle {
  const [hourStr, minStr] = config.scheduleTime.split(':');
  const hour = Number.parseInt(hourStr || '8', 10);
  const minute = Number.parseInt(minStr || '30', 10);
  const activeDays = config.weekdays.length > 0 ? config.weekdays : (['MON', 'TUE', 'WED', 'THU', 'FRI'] as WeekdayCode[]);

  const pyDayRegistrations = activeDays
    .map((day) => `    schedule.every().${SCHEDULE_PY_MAP[day]}.at("${config.scheduleTime}").do(gorevi_calistir)`)
    .join('\n');

  const keywordsList = config.ebysKeywords
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
  const keywordsPythonLiteral = JSON.stringify(
    keywordsList.length > 0 ? keywordsList : ['Gelen Evrak', 'Gelen Yazılar', 'Okunmamış', 'İmza Bekleyen']
  );

  const pythonScript = `#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
MEBBİS -> EBYS Otomatik Giriş ve Yeni Gelen Yazı Bildirim Otomasyonu
Hedef URL: https://mebbis.meb.gov.tr/Default.aspx
Tarayıcı : ${config.browser === 'chrome' ? 'Google Chrome' : 'Microsoft Edge'} (Selenium 4+)
Zamanlama: ${activeDays.map((d) => DAY_LABELS_TR[d]).join(', ')} saat ${config.scheduleTime}
"""

import argparse
import hashlib
import json
import logging
import os
import platform
import smtplib
import subprocess
import sys
import time
from datetime import datetime
from email.message import EmailMessage
from pathlib import Path
from typing import Dict, List, Tuple

from dotenv import load_dotenv
import requests
${config.scheduleMode === 'python_service' ? 'import schedule\n' : ''}from selenium import webdriver
from selenium.common.exceptions import (
    NoSuchElementException,
    TimeoutException,
    WebDriverException,
)
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

${
  config.browser === 'chrome'
    ? `from selenium.webdriver.chrome.options import Options as BrowserOptions`
    : `from selenium.webdriver.edge.options import Options as BrowserOptions`
}

# ---------------------------------------------------------------------------
# Yapılandırma Sabitleri
# ---------------------------------------------------------------------------
BASE_DIR = Path(__file__).resolve().parent
ENV_PATH = BASE_DIR / ".env"
STATE_PATH = BASE_DIR / "gorulen_yazilar.json"
LOG_PATH = BASE_DIR / "mebbis_otomasyon.log"

MEBBIS_URL = "https://mebbis.meb.gov.tr/Default.aspx"
SAYFA_ZAMAN_ASIMI = ${config.pageTimeoutSeconds}
CAPTCHA_BEKLEME_SURESI = ${config.captchaWaitSeconds}
TARAYICI_ACIK_KALSIN = ${config.keepBrowserOpen ? 'True' : 'False'}
ARKA_PLAN_MODU = ${config.headless ? 'True' : 'False'}
BOS_ISE_DE_BILDIR = ${config.notifyEvenIfEmpty ? 'True' : 'False'}

GELEN_YAZI_ANAHTARLARI = ${keywordsPythonLiteral}
OZEL_SATIR_SECICISI = ${JSON.stringify(config.incomingSelectorHint.trim())}

load_dotenv(dotenv_path=ENV_PATH)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[
        logging.FileHandler(LOG_PATH, encoding="utf-8"),
        logging.StreamHandler(sys.stdout),
    ],
)
logger = logging.getLogger("mebbis_ebys")


# ---------------------------------------------------------------------------
# Bildirim Fonksiyonları
# ---------------------------------------------------------------------------
def windows_masaustu_bildirimi(baslik: str, mesaj: str) -> None:
    """Windows üzerinde winotify veya PowerShell Toast ile masaüstü bildirimi gösterir."""
    if platform.system() != "Windows":
        logger.info("Masaüstü bildirimi (non-Windows): %s - %s", baslik, mesaj)
        return

    try:
        from winotify import Notification, audio

        toast = Notification(
            app_id="MEBBIS EBYS Otomasyon",
            title=baslik,
            msg=mesaj[:240],
            duration="long",
        )
        toast.set_audio(audio.Default, loop=False)
        toast.show()
        return
    except ImportError:
        pass
    except Exception as exc:
        logger.warning("winotify bildirimi başarısız oldu, PowerShell deneniyor: %s", exc)

    # Ek kütüphane olmadan Windows PowerShell balon/toast yedeği
    ps_script = f'''
    Add-Type -AssemblyName System.Windows.Forms
    $notify = New-Object System.Windows.Forms.NotifyIcon
    $notify.Icon = [System.Drawing.SystemIcons]::Information
    $notify.Visible = $true
    $notify.ShowBalloonTip(10000, "{baslik.replace('"', "'")}", "{mesaj[:220].replace('"', "'")}", [System.Windows.Forms.ToolTipIcon]::Info)
    Start-Sleep -Seconds 3
    $notify.Dispose()
    '''
    try:
        subprocess.run(
            ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps_script],
            check=False,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except Exception as exc:
        logger.error("PowerShell bildirimi gönderilemedi: %s", exc)


def telegram_bildirimi_gonder(baslik: str, mesaj: str) -> None:
    """Telegram Bot API üzerinden bildirim gönderir."""
    token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    chat_id = os.getenv("TELEGRAM_CHAT_ID", "").strip()
    if not token or not chat_id:
        logger.warning("Telegram bilgileri (.env) eksik olduğu için gönderim atlandı.")
        return

    url = f"https://api.telegram.org/bot{token}/sendMessage"
    payload = {
        "chat_id": chat_id,
        "text": f"*{baslik}*\\n\\n{mesaj}",
        "parse_mode": "Markdown",
    }
    try:
        resp = requests.post(url, json=payload, timeout=15)
        resp.raise_for_status()
        logger.info("Telegram bildirimi gönderildi.")
    except Exception as exc:
        logger.error("Telegram bildirimi hatası: %s", exc)


def eposta_bildirimi_gonder(baslik: str, mesaj: str) -> None:
    """SMTP üzerinden e-posta bildirimi gönderir."""
    host = os.getenv("SMTP_HOST", "").strip()
    port = int(os.getenv("SMTP_PORT", "465"))
    sender = os.getenv("SMTP_USER", "").strip()
    password = os.getenv("SMTP_PASS", "").strip()
    recipient = os.getenv("NOTIFY_EMAIL_TO", sender).strip()

    if not all([host, sender, password, recipient]):
        logger.warning("SMTP e-posta ayarları (.env) eksik olduğu için gönderim atlandı.")
        return

    email_msg = EmailMessage()
    email_msg["Subject"] = baslik
    email_msg["From"] = sender
    email_msg["To"] = recipient
    email_msg.set_content(mesaj)

    try:
        if port == 465:
            with smtplib.SMTP_SSL(host, port, timeout=20) as server:
                server.login(sender, password)
                server.send_message(email_msg)
        else:
            with smtplib.SMTP(host, port, timeout=20) as server:
                server.starttls()
                server.login(sender, password)
                server.send_message(email_msg)
        logger.info("E-posta bildirimi gönderildi: %s", recipient)
    except Exception as exc:
        logger.error("E-posta gönderim hatası: %s", exc)


def bildirim_gonder(baslik: str, mesaj: str) -> None:
    """Aktif seçilen tüm kanallardan bildirim iletir."""
    logger.info("BİLDİRİM -> %s | %s", baslik, mesaj.replace("\\n", " "))
${config.notifyWindowsToast ? '    windows_masaustu_bildirimi(baslik, mesaj)\n' : ''}${config.notifyTelegram ? '    telegram_bildirimi_gonder(baslik, mesaj)\n' : ''}${config.notifyEmail ? '    eposta_bildirimi_gonder(baslik, mesaj)\n' : ''}

# ---------------------------------------------------------------------------
# Durum Takibi (Aynı Yazı İçin Tekrar Bildirim Önleme)
# ---------------------------------------------------------------------------
def gorulenleri_yukle() -> Dict[str, str]:
    if not STATE_PATH.exists():
        return {}
    try:
        return json.loads(STATE_PATH.read_text(encoding="utf-8"))
    except Exception:
        return {}


def gorulenleri_kaydet(kayitlar: Dict[str, str]) -> None:
    STATE_PATH.write_text(
        json.dumps(kayitlar, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def yazi_anahtari_uret(metin: str) -> str:
    return hashlib.sha256(metin.strip().encode("utf-8")).hexdigest()[:16]


# ---------------------------------------------------------------------------
# Tarayıcı Başlatma ve MEBBİS / EBYS Otomasyonu
# ---------------------------------------------------------------------------
def tarayici_olustur() -> webdriver.Remote:
    options = BrowserOptions()
    if ARKA_PLAN_MODU:
        options.add_argument("--headless=new")
    options.add_argument("--start-maximized")
    options.add_argument("--disable-notifications")
    options.add_argument("--lang=tr-TR")

    if TARAYICI_ACIK_KALSIN and not ARKA_PLAN_MODU:
        options.add_experimental_option("detach", True)

    # Selenium 4.6+ Selenium Manager sayesinde sürücüyü otomatik yönetir
    ${
      config.browser === 'chrome'
        ? 'driver = webdriver.Chrome(options=options)'
        : 'driver = webdriver.Edge(options=options)'
    }
    driver.set_page_load_timeout(SAYFA_ZAMAN_ASIMI)
    return driver


def ilk_bulunan_eleman(driver: webdriver.Remote, seciciler: List[Tuple[str, str]], timeout: int = 8):
    wait = WebDriverWait(driver, timeout)
    for by, value in seciciler:
        try:
            el = wait.until(EC.presence_of_element_located((by, value)))
            if el.is_displayed():
                return el
        except TimeoutException:
            continue
    return None


def mebbis_giris_yap(driver: webdriver.Remote) -> bool:
    kullanici = os.getenv("MEBBIS_KULLANICI", "").strip()
    sifre = os.getenv("MEBBIS_SIFRE", "").strip()

    if not kullanici or not sifre:
        raise RuntimeError(
            "MEBBIS_KULLANICI ve MEBBIS_SIFRE değişkenleri .env dosyasında tanımlı olmalıdır."
        )

    logger.info("MEBBİS açılıyor: %s", MEBBIS_URL)
    driver.get(MEBBIS_URL)

    kullanici_input = ilk_bulunan_eleman(
        driver,
        [
            (By.ID, "txtKullaniciAd"),
            (By.NAME, "txtKullaniciAd"),
            (By.CSS_SELECTOR, "input[type='text'][id*='Kullanici']"),
            (By.CSS_SELECTOR, "input[placeholder*='Kullanıcı'], input[placeholder*='T.C.']"),
        ],
        timeout=SAYFA_ZAMAN_ASIMI,
    )
    sifre_input = ilk_bulunan_eleman(
        driver,
        [
            (By.ID, "txtSifre"),
            (By.NAME, "txtSifre"),
            (By.CSS_SELECTOR, "input[type='password']"),
        ],
        timeout=10,
    )

    if not kullanici_input or not sifre_input:
        logger.error("Giriş alanları bulunamadı. Sayfa yapısı değişmiş olabilir.")
        return False

    kullanici_input.clear()
    kullanici_input.send_keys(kullanici)
    sifre_input.clear()
    sifre_input.send_keys(sifre)

    # Güvenlik kodu (CAPTCHA) kontrolü
    captcha_input = ilk_bulunan_eleman(
        driver,
        [
            (By.ID, "txtGuvenlikKod"),
            (By.NAME, "txtGuvenlikKod"),
            (By.CSS_SELECTOR, "input[id*='Guvenlik'], input[id*='Captcha']"),
        ],
        timeout=3,
    )

    if captcha_input is not None:
        logger.warning(
            "Güvenlik kodu alanı algılandı. Kullanıcının kodu girmesi için %s sn bekleniyor...",
            CAPTCHA_BEKLEME_SURESI,
        )
        captcha_input.click()
        bildirim_gonder(
            "MEBBİS Güvenlik Kodu Bekleniyor",
            f"Otomatik giriş için tarayıcıdaki güvenlik kodunu {CAPTCHA_BEKLEME_SURESI} saniye içinde giriniz.",
        )
        baslangic = time.time()
        while time.time() - baslangic < CAPTCHA_BEKLEME_SURESI:
            if "Default.aspx" not in driver.current_url or ilk_bulunan_eleman(
                driver,
                [(By.XPATH, "//*[contains(translate(., 'ebys', 'EBYS'), 'EBYS')]")],
                timeout=2,
            ):
                logger.info("Giriş başarıyla tamamlandı.")
                return True
            time.sleep(2)
        logger.error("Güvenlik kodu bekleme süresi doldu.")
        return False

    giris_butonu = ilk_bulunan_eleman(
        driver,
        [
            (By.ID, "btnGiris"),
            (By.NAME, "btnGiris"),
            (By.CSS_SELECTOR, "input[type='submit'], button[type='submit']"),
        ],
        timeout=8,
    )
    if giris_butonu:
        giris_butonu.click()
    else:
        sifre_input.submit()

    # Portal ana sayfasının yüklenmesini bekle
    try:
        WebDriverWait(driver, SAYFA_ZAMAN_ASIMI).until(
            lambda d: "Default.aspx" not in d.current_url
            or len(d.find_elements(By.XPATH, "//*[contains(translate(., 'ebys', 'EBYS'), 'EBYS')]")) > 0
        )
        logger.info("MEBBİS oturumu açıldı.")
        return True
    except TimeoutException:
        logger.error("MEBBİS girişi zaman aşımına uğradı. Şifre veya doğrulama hatası olabilir.")
        return False


def ebys_modulunu_ac(driver: webdriver.Remote) -> bool:
    """MEBBİS portalı içinden EBYS modülünü bulup açar ve sekmeye odaklanır."""
    mevcut_sekmeler = set(driver.window_handles)

    ebys_seciciler = [
        (By.XPATH, "//a[contains(translate(., 'ebys', 'EBYS'), 'EBYS')]"),
        (By.XPATH, "//*[@title[contains(translate(., 'ebys', 'EBYS'), 'EBYS')]]"),
        (By.XPATH, "//img[contains(translate(@alt, 'ebys', 'EBYS'), 'EBYS')]/ancestor::a[1]"),
        (By.XPATH, "//*[contains(@onclick, 'EBYS') or contains(@href, 'EBYS') or contains(@href, 'ebys')]"),
    ]

    ebys_ogesi = ilk_bulunan_eleman(driver, ebys_seciciler, timeout=SAYFA_ZAMAN_ASIMI)
    if not ebys_ogesi:
        logger.error("MEBBİS ekranında EBYS modülü bağlantısı bulunamadı.")
        return False

    driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", ebys_ogesi)
    time.sleep(0.5)
    ebys_ogesi.click()
    logger.info("EBYS modülüne tıklandı, sayfanın açılması bekleniyor...")

    # Yeni sekme açıldıysa odaklan
    try:
        WebDriverWait(driver, 10).until(lambda d: len(d.window_handles) > len(mevcut_sekmeler))
        yeni_sekmeler = [h for h in driver.window_handles if h not in mevcut_sekmeler]
        if yeni_sekmeler:
            driver.switch_to.window(yeni_sekmeler[-1])
            logger.info("Yeni açılan EBYS sekmesine geçildi.")
    except TimeoutException:
        logger.info("EBYS aynı sekmede açılıyor.")

    time.sleep(4)
    return True


def _cercevelerde_yazilari_tara(driver: webdriver.Remote) -> Tuple[int, List[str]]:
    """Ana DOM ve alt iframe'lerde okunmamış sayaçları ve gelen evrak satırlarını tarar."""
    okunmamis_sayisi = 0
    bulunan_satirlar: List[str] = []

    def sayfa_icini_tara() -> None:
        nonlocal okunmamis_sayisi
        # 1) Gelen Evrak / Okunmamış sayı rozetlerini ara
        for anahtar in GELEN_YAZI_ANAHTARLARI:
            xpath = (
                f"//*[contains(text(), '{anahtar}')]"
                "/ancestor-or-self::*[self::a or self::li or self::div or self::span][1]"
            )
            for el in driver.find_elements(By.XPATH, xpath)[:10]:
                metin = " ".join(el.text.split())
                if not metin:
                    continue
                for parca in metin.replace("(", " ").replace(")", " ").split():
                    if parca.isdigit():
                        sayi = int(parca)
                        if 0 < sayi < 10000:
                            okunmamis_sayisi = max(okunmamis_sayisi, sayi)

        # 2) Gelen yazı tablo satırlarını tara
        satir_seciciler = []
        if OZEL_SATIR_SECICISI:
            satir_seciciler.append(OZEL_SATIR_SECICISI)
        satir_seciciler.extend([
            "tr.unread, tr.okunmamis, tr[class*='unread'], tr[class*='bold']",
            ".k-grid-content tbody tr, .dx-data-row, table tbody tr",
        ])

        for css in satir_seciciler:
            try:
                satirlar = driver.find_elements(By.CSS_SELECTOR, css)
                for row in satirlar[:25]:
                    satir_metni = " ".join(row.text.split())
                    if len(satir_metni) > 12 and any(
                        kelime in satir_metni.lower()
                        for kelime in ["evrak", "yazı", "sayı", "konu", "müdür", "202", "/"]
                    ) or "unread" in (row.get_attribute("class") or "").lower():
                        if satir_metni not in bulunan_satirlar:
                            bulunan_satirlar.append(satir_metni[:160])
                if bulunan_satirlar:
                    break
            except Exception:
                continue

    sayfa_icini_tara()

    # Alt iframe'leri kontrol et (EBYS ekranları sıklıkla iframe içinde açılır)
    iframe_sayisi = len(driver.find_elements(By.TAG_NAME, "iframe"))
    for idx in range(iframe_sayisi):
        try:
            driver.switch_to.frame(idx)
            sayfa_icini_tara()
            driver.switch_to.default_content()
        except Exception:
            driver.switch_to.default_content()

    return okunmamis_sayisi, bulunan_satirlar


def yeni_gelen_yazilari_kontrol_et(driver: webdriver.Remote) -> None:
    """Gelen evrakları kontrol eder ve yeni yazı varsa bildirim gönderir."""
    okunmamis_sayisi, satirlar = _cercevelerde_yazilari_tara(driver)
    onceki_kayitlar = gorulenleri_yukle()
    yeni_yazilar: List[str] = []

    simdi = datetime.now().strftime("%Y-%m-%d %H:%M")
    for satir in satirlar:
        anahtar = yazi_anahtari_uret(satir)
        if anahtar not in onceki_kayitlar:
            yeni_yazilar.append(satir)
            onceki_kayitlar[anahtar] = simdi

    if yeni_yazilar or okunmamis_sayisi > 0:
        gorulenleri_kaydet(onceki_kayitlar)
        baslik = f"EBYS: {max(len(yeni_yazilar), okunmamis_sayisi)} Yeni / Okunmamış Yazı"
        ozet_satirlar = "\\n".join(f"- {s}" for s in yeni_yazilar[:5])
        mesaj = (
            f"Tarih: {simdi}\\n"
            f"Okunmamış sayaç: {okunmamis_sayisi}\\n"
            f"Yeni tespit edilen kayıt: {len(yeni_yazilar)}"
        )
        if ozet_satirlar:
            mesaj += f"\\n\\nSon Yazılar:\\n{ozet_satirlar}"
        bildirim_gonder(baslik, mesaj)
    elif BOS_ISE_DE_BILDIR:
        bildirim_gonder(
            "EBYS Kontrolü Tamamlandı",
            f"{simdi} itibarıyla yeni gelen veya okunmamış yazı tespit edilmedi.",
        )
    else:
        logger.info("Yeni gelen yazı tespit edilmedi.")


def gorevi_calistir() -> None:
    logger.info("=== MEBBİS EBYS Kontrol Görevi Başlatılıyor ===")
    driver = None
    try:
        driver = tarayici_olustur()
        if not mebbis_giris_yap(driver):
            bildirim_gonder(
                "MEBBİS Giriş Hatası",
                "MEBBİS oturumu açılamadı. Kullanıcı bilgilerini veya log dosyasını kontrol edin.",
            )
            return

        if not ebys_modulunu_ac(driver):
            bildirim_gonder(
                "EBYS Modülü Açılamadı",
                "MEBBİS girişi yapıldı ancak EBYS modülü bulunamadı.",
            )
            return

        yeni_gelen_yazilari_kontrol_et(driver)
        logger.info("Otomasyon akışı başarıyla tamamlandı.")
    except WebDriverException as exc:
        logger.exception("Tarayıcı hatası: %s", exc)
        bildirim_gonder("EBYS Otomasyon Hatası", f"Tarayıcı başlatılamadı: {exc}")
    except Exception as exc:
        logger.exception("Beklenmeyen hata: %s", exc)
        bildirim_gonder("EBYS Otomasyon Hatası", str(exc))
    finally:
        if driver is not None and (not TARAYICI_ACIK_KALSIN or ARKA_PLAN_MODU):
            driver.quit()
            logger.info("Tarayıcı kapatıldı.")


def main() -> None:
    parser = argparse.ArgumentParser(description="MEBBİS EBYS Tarayıcı Otomasyonu")
    parser.add_argument(
        "--test-bildirim",
        action="store_true",
        help="Tarayıcıyı açmadan yalnızca bildirim kanallarını test eder.",
    )
${
  config.scheduleMode === 'python_service'
    ? `    parser.add_argument(
        "--simdi",
        action="store_true",
        help="Zamanlayıcıyı beklemeden otomasyonu hemen bir kez çalıştırır.",
    )
    args = parser.parse_args()

    if args.test_bildirim:
        bildirim_gonder("Test Bildirimi", "MEBBİS EBYS bildirim kanalı aktif.")
        return

    if args.simdi:
        gorevi_calistir()
        return

    # Hafta içi zamanlama döngüsü (${config.scheduleTime})
${pyDayRegistrations}
    logger.info("Zamanlayıcı servis aktif: Hafta içi saat ${config.scheduleTime} bekleniyor...")
    while True:
        schedule.run_pending()
        time.sleep(20)`
    : `    args = parser.parse_args()

    if args.test_bildirim:
        bildirim_gonder("Test Bildirimi", "MEBBİS EBYS bildirim kanalı aktif.")
        return

    gorevi_calistir()`
}


if __name__ == "__main__":
    main()
`;

  const envExample = `# MEBBİS Giriş Bilgileri (Bu dosyayı ".env" adıyla kopyalayıp kendi bilgilerinizi girin)
MEBBIS_KULLANICI="TC_KIMLIK_VEYA_KULLANICI_ADINIZ"
MEBBIS_SIFRE="MEBBIS_SIFRENIZ"
${
  config.notifyTelegram
    ? `
# Telegram Bot Bildirim Ayarları (@BotFather ile alınan token ve chat id)
TELEGRAM_BOT_TOKEN="123456789:ABCDEF_BOT_TOKEN"
TELEGRAM_CHAT_ID="987654321"
`
    : ''
}${
  config.notifyEmail
    ? `
# E-posta (SMTP) Bildirim Ayarları
SMTP_HOST="smtp.gmail.com"
SMTP_PORT="465"
SMTP_USER="ornek@gmail.com"
SMTP_PASS="uygulama_sifresi"
NOTIFY_EMAIL_TO="alici@meb.k12.tr"
`
    : ''
}`;

  const requirementsLines = ['selenium>=4.20.0', 'python-dotenv>=1.0.1', 'requests>=2.32.0'];
  if (config.notifyWindowsToast) {
    requirementsLines.push('winotify>=1.1.0');
  }
  if (config.scheduleMode === 'python_service') {
    requirementsLines.push('schedule>=1.2.2');
  }
  const requirementsTxt = requirementsLines.join('\n') + '\n';

  let schedulerFileName = 'gorev_kur.bat';
  let schedulerScript = '';

  if (config.scheduleMode === 'windows_task') {
    schedulerFileName = 'gorev_kur.bat';
    const schtasksDays = activeDays.join(',');
    schedulerScript = `@echo off
chcp 65001 >nul
setlocal

:: Betiğin bulunduğu klasördeki Python ve otomasyon dosyasını otomatik bulur
set "SCRIPT_DIR=%~dp0"
set "PY_FILE=%SCRIPT_DIR%mebbis_ebys_otomasyon.py"

where python >nul 2>&1
if errorlevel 1 (
    echo [HATA] Python PATH icinde bulunamadi. Python 3.10+ kurulu oldugundan emin olun.
    pause
    exit /b 1
)

for /f "delims=" %%i in ('where python') do set "PYTHON_EXE=%%i" & goto :found_py
:found_py

echo Zamanlanmis gorev olusturuluyor...
echo Gunler : ${schtasksDays}
echo Saat   : ${config.scheduleTime}
echo Betik  : %PY_FILE%
echo.

schtasks /Create ^
  /TN "MEBBIS_EBYS_Gunluk_Kontrol" ^
  /TR "\\"%PYTHON_EXE%\\" \\"%PY_FILE%\\"" ^
  /SC WEEKLY ^
  /D ${schtasksDays} ^
  /ST ${config.scheduleTime} ^
  /F

if errorlevel 1 (
    echo [UYARI] Gorev olusturulamadi. Bu dosyayi "Yonetici olarak calistir" ile acmayi deneyin.
) else (
    echo [BASARILI] MEBBIS_EBYS_Gunluk_Kontrol gorevi her ${activeDays.map((d) => DAY_LABELS_TR[d]).join(', ')} saat ${config.scheduleTime} icin kuruldu.
)
pause
`;
  } else if (config.scheduleMode === 'unix_cron') {
    schedulerFileName = 'cron_kur.sh';
    const cronDays = activeDays.map((d) => CRON_DAY_MAP[d]).join(',');
    schedulerScript = `#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
PYTHON_BIN="$(command -v python3)"
TARGET_SCRIPT="\${SCRIPT_DIR}/mebbis_ebys_otomasyon.py"
CRON_LINE="${minute} ${hour} * * ${cronDays} DISPLAY=:0 \${PYTHON_BIN} \${TARGET_SCRIPT} >> \${SCRIPT_DIR}/cron.log 2>&1"

(crontab -l 2>/dev/null | grep -v "mebbis_ebys_otomasyon.py" || true; echo "\${CRON_LINE}") | crontab -
echo "Crontab güncellendi:"
echo "\${CRON_LINE}"
`;
  } else {
    schedulerFileName = 'servis_baslat.bat';
    schedulerScript = `@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo MEBBIS EBYS Zamanlayici Servisi baslatiliyor (${config.scheduleTime})...
python mebbis_ebys_otomasyon.py
pause
`;
  }

  const setupGuide = `MEBBİS EBYS OTOMASYON KURULUM REHBERİ
=======================================

1. GEREKSİNİMLER
   - Bilgisayarınızda Python 3.10 veya üzeri kurulu olmalıdır.
   - ${config.browser === 'chrome' ? 'Google Chrome' : 'Microsoft Edge'} tarayıcısı kurulu olmalıdır (Selenium 4+ sürücüyü otomatik indirir).

2. DOSYALARI HAZIRLAMA
   - İndirdiğiniz klasörün içine girin.
   - ".env.example" dosyasının adını ".env" olarak değiştirin ve T.C. Kimlik / MEBBİS şifrenizi yazın.
   - Bu dosyayı kimseyle paylaşmayın.

3. BAĞIMLILIKLARI YÜKLEME
   Terminal / Komut İstemi (CMD) içinde şu komutu çalıştırın:
   pip install -r requirements.txt

4. İLK TEST (TARAYICI + BİLDİRİM)
   Önce bildirimleri test edin:
   python mebbis_ebys_otomasyon.py --test-bildirim

   Ardından otomasyonu bir kez manuel çalıştırın:
   python mebbis_ebys_otomasyon.py${config.scheduleMode === 'python_service' ? ' --simdi' : ''}

5. HAFTA İÇİ ${config.scheduleTime} OTOMATİK ÇALIŞMA
   ${
     config.scheduleMode === 'windows_task'
       ? '- "gorev_kur.bat" dosyasına sağ tıklayıp "Yönetici olarak çalıştır" seçin.\n   - Windows Görev Zamanlayıcı otomatik olarak Pazartesi–Cuma ' +
         config.scheduleTime +
         ' görevini ekler.'
       : config.scheduleMode === 'unix_cron'
         ? '- Terminalde "chmod +x cron_kur.sh && ./cron_kur.sh" komutunu çalıştırın.'
         : '- "servis_baslat.bat" dosyasını Başlangıç (shell:startup) klasörüne koyarak arka planda çalışmasını sağlayabilirsiniz.'
   }

6. GÜVENLİK KODU (CAPTCHA) VE SEÇİCİ NOTU
   - MEBBİS girişinde güvenlik kodu çıkarsa betik size bildirim gönderir ve ${config.captchaWaitSeconds} saniye boyunca kodu girmenizi bekler.
   - EBYS içindeki "Gelen Evrak" tablo yapısı kurum/güncelleme bazlı farklılık gösterirse, tarayıcıda F12 ile satır CSS sınıfını kontrol edip soldaki "Özel Satır Seçicisi" alanına yazabilirsiniz.
`;

  return {
    pythonScript,
    envExample,
    requirementsTxt,
    schedulerFileName,
    schedulerScript,
    setupGuide,
  };
}
