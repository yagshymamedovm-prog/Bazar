/* =====================================================================
 * SARGA REALTIME BRIDGE (sarga-bridge.js)
 * Tüm portallara (index.html, kurye.html, sarga-admin.html, dukan-v30.html)
 * tek satırla eklenir: <script src="./sarga-bridge.js"></script>
 * HQ'dan yapılan ayarları, duyuruları, zorunlu hukuki sürümleri ve
 * Force Update sinyallerini Supabase üzerinden tüm cihazlara canlı iletir.
 * ===================================================================== */
(function () {
  'use strict';

  const SUPABASE_URL = 'https://zkypuqmwovjuuplirzig.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_Rhlt7E7dYumty3PpE6Sp6Q_AzkHOp-l';

  // Hangi portalda çalıştığını dosya adından veya başlıktan otomatik algıla
  const path = (location.pathname + ' ' + document.title).toLowerCase();
  const PORTAL = path.includes('admin') || path.includes('hq') ? 'admin'
    : (path.includes('kurye') || path.includes('kurýer') ? 'courier'
    : (path.includes('dukan') || path.includes('dükkan') ? 'store' : 'customer'));

  const KEY_MAP = {
    sarga_hq_flags_v4: 'flags',
    sarga_hq_legal_v4: 'legal',
    sarga_hq_closed_zones_v4: 'closed_zones',
    sarga_hq_cms_v4: 'cms',
    sarga_hq_pricing_v4: 'pricing',
    sarga_hq_flash_sched_v4: 'flash_sched',
    sarga_hq_cross_sell_v4: 'cross_sell',
    sarga_hq_couriers_v4: 'couriers_cfg'
  };

  let sbClient = null;
  function getClient() {
    if (sbClient) return Promise.resolve(sbClient);
    if (!navigator.onLine) return Promise.resolve(null);
    if (window.supabase) {
      sbClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
      return Promise.resolve(sbClient);
    }
    return new Promise(resolve => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.1/dist/umd/supabase.min.js';
      s.crossOrigin = 'anonymous';
      s.async = true;
      s.onload = () => {
        if (window.supabase && !sbClient) sbClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
        resolve(sbClient);
      };
      s.onerror = () => resolve(null);
      document.head.appendChild(s);
      setTimeout(() => resolve(sbClient), 7000);
    });
  }

  // 1) ADMIN PANELİNDEN YAPILAN AYAR KAYITLARINI OTOMATİK SUPABASE sarga_config'E YAZ
  if (PORTAL === 'admin') {
    const origSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      origSetItem.apply(this, arguments);
      if (this === localStorage && KEY_MAP[k]) {
        const cfgKey = KEY_MAP[k];
        try {
          const parsed = JSON.parse(v);
          getClient().then(c => {
            if (!c) return;
            c.from('sarga_config').upsert([{ key: cfgKey, value: parsed, updated_at: new Date().toISOString() }]).catch(() => {});
          });
        } catch {}
      }
    };

    // Force Update düğmesine basıldığında tüm cihazlara canlı sinyal gönder
    document.addEventListener('click', e => {
      if (e.target && e.target.closest && e.target.closest('#forceUpdateBtn')) {
        getClient().then(c => {
          if (!c) return;
          c.from('sarga_config').upsert([{ key: 'force_update', value: { version: 'v' + Date.now(), ts: Date.now() }, updated_at: new Date().toISOString() }]).catch(() => {});
        });
      }
    }, true);
  }

  // 2) TÜM CİHAZLARA CANLI DUYURU BANDI & ZORUNLU HUKUKİ ONAY EKRANI
  function showTopBanner(id, text, bg) {
    let el = document.getElementById(id);
    if (!text) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement('div');
      el.id = id;
      el.style.cssText = 'position:sticky;top:0;z-index:9990;padding:8px 14px;text-align:center;font-size:12.5px;font-weight:700;color:#fff;font-family:inherit;background:' + bg;
      document.body.prepend(el);
    }
    el.textContent = text;
  }

  function checkMandatoryLegal(legalObj) {
    if (PORTAL === 'admin' || !legalObj) return;
    const docKey = PORTAL === 'store' ? 'merchantAgr' : 'userTerms';
    const doc = legalObj[docKey];
    if (!doc || !doc.ver) return;
    const accKey = 'sarga_legal_ok_' + docKey;
    const acceptedVer = localStorage.getItem(accKey);
    if (acceptedVer === doc.ver) return;

    if (!doc.mandatory) {
      showTopBanner('sargaLegalInfo', 'Sözleşme güncellendi (' + doc.ver + '): ' + doc.text, '#2563eb');
      return;
    }

    if (document.getElementById('sargaLegalGate')) return;
    const ov = document.createElement('div');
    ov.id = 'sargaLegalGate';
    ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(10,12,18,.78);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:18px;';
    ov.innerHTML =
      '<div style="width:100%;max-width:440px;background:#fff;color:#11141c;border-radius:20px;padding:22px;box-shadow:0 24px 60px rgba(0,0,0,.35);display:flex;flex-direction:column;gap:12px;font-family:inherit;">' +
        '<div style="font-size:11px;font-weight:800;color:#dc2626;text-transform:uppercase;">Zorunlu Hukuki Güncelleme • ' + doc.ver + '</div>' +
        '<h3 style="margin:0;font-size:17px;font-weight:800;">Devam Etmek İçin Onaylayın</h3>' +
        '<div style="font-size:13px;line-height:1.5;background:#f4f6f9;padding:12px;border-radius:12px;max-height:190px;overflow:auto;">' + String(doc.text || '').replace(/</g, '&lt;') + '</div>' +
        '<button id="sargaLegalAcceptBtn" type="button" style="height:44px;border:none;border-radius:12px;background:#11141c;color:#fff;font-size:13.5px;font-weight:800;cursor:pointer;">Okudum ve Kabul Ediyorum</button>' +
      '</div>';
    document.body.appendChild(ov);
    document.getElementById('sargaLegalAcceptBtn').addEventListener('click', () => {
      localStorage.setItem(accKey, doc.ver);
      ov.remove();
      getClient().then(c => {
        if (!c) return;
        const prof = localStorage.getItem('sm_kurye_prof_v4') || localStorage.getItem('sm_profile_v1') || '{}';
        let actor = PORTAL;
        try { const p = JSON.parse(prof); actor = (p.name || PORTAL) + (p.phone ? (' (' + p.phone + ')') : ''); } catch {}
        c.from('legal_acceptances').insert([{ actor, portal: PORTAL, doc_key: docKey, version: doc.ver }]).catch(() => {});
      });
    });
  }

  function applyConfigRow(row) {
    if (!row || !row.key) return;
    const k = row.key, val = row.value;

    // 1) Local mirror so existing modules immediately see updated config
    const reverseKey = Object.keys(KEY_MAP).find(lk => KEY_MAP[lk] === k);
    if (reverseKey && PORTAL !== 'admin') {
      try { localStorage.setItem(reverseKey, JSON.stringify(val)); } catch {}
    }

    // 2) Live announcements per portal
    if (k === 'cms' && val) {
      if (PORTAL === 'courier') showTopBanner('sargaFleetNotice', val.fleetNotice ? ('Operasyon Duyurusu: ' + val.fleetNotice) : '', '#2563eb');
      if (PORTAL === 'store')   showTopBanner('sargaStoreNotice', val.storeNotice ? ('Sarga Merkez: ' + val.storeNotice) : '', '#4f46e5');
    }

    // 3) Legal gate
    if (k === 'legal') checkMandatoryLegal(val);

    // 4) Force Update trigger
    if (k === 'force_update' && val && val.ts && PORTAL !== 'admin') {
      const seenTs = Number(sessionStorage.getItem('sarga_fu_seen') || 0);
      if (seenTs && val.ts > seenTs) {
        showTopBanner('sargaForceUpd', 'Yeni Sarga sürümü yayınlandı — sayfa güncelleniyor...', '#059669');
        setTimeout(() => location.reload(), 1600);
      }
      sessionStorage.setItem('sarga_fu_seen', String(val.ts));
    }
  }

  // 3) DÜKKAN PANELİ CANLI ÇEVRİMİÇİ KALP ATIŞI (HEARTBEAT)
  function startStoreHeartbeat(client) {
    if (PORTAL !== 'store') return;
    const ping = () => {
      const sid = localStorage.getItem('sm_active_store_id') || localStorage.getItem('dukan_store_id');
      if (sid && navigator.onLine) {
        client.from('stores').update({ last_ping_at: new Date().toISOString() }).eq('id', sid).catch(() => {});
      }
    };
    ping();
    setInterval(ping, 60000);
  }

  // 4) BAŞLAT & SUPABASE REALTIME DİNLE
  getClient().then(async client => {
    if (!client) return;
    window.SARGA_SB = client;
    window.SARGA_PORTAL = PORTAL;

    try {
      const { data } = await client.from('sarga_config').select('*');
      if (Array.isArray(data)) data.forEach(applyConfigRow);
    } catch {}

    try {
      client.channel('sarga_global_bridge_' + PORTAL)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'sarga_config' }, payload => {
          if (payload && payload.new) applyConfigRow(payload.new);
        })
        .subscribe();
    } catch {}

    startStoreHeartbeat(client);
  });
})();
