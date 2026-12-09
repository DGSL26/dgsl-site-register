// ============================================================
// DGSL SITE REGISTER
// Supabase Database + Storage + Live Updates
// Photos + Signatures + PDF + Backup
// ============================================================

const SUPABASE_URL =
  'https://mgxbsxqgjxpdvdjsixqi.supabase.co';

const SUPABASE_KEY =
  'sb_publishable_XWLtSyttiEMQA86unKN37A_ZC9OY19j';

// ------------------------------------------------------------
// SITE CONFIGURATION
// ------------------------------------------------------------
// One shared database structure is used for all sites. The site is
// selected from the URL (?site=SITE2) and its display settings are loaded
// from sites.
const DEFAULT_FIRST_FIX_KEYWORDS = ['First Fix', '1st Fix'];
const DEFAULT_FIRST_FIX_TITLE_KEYWORDS = [];
const DEFAULT_CONDITIONAL_FIELDS = [{
  id: 'pressure_gauge_check',
  label: 'Has the plumbing pressure gauge been checked and verified?',
  type: 'yes_no',
  keywords: [],
  generateVariants: true,
  placements: ['handover_after_description', 'takeback_after_snag']
}, {
  id: 'builtin_first_fix',
  kind: 'first_fix',
  label: 'First-Fix records fields',
  type: 'first_fix',
  keywords: [...DEFAULT_FIRST_FIX_KEYWORDS],
  generateVariants: true,
  titleKeywords: [],
  placements: ['takeback_after_snag']
}];

const DEFAULT_SITE = {
  id: 'SITE1',
  name: 'Knocksedan, PH3',
  handoversTable: 'handovers',
  bugReportsTable: 'bug_reports',
  notificationsTable: 'site_notifications',
  notificationReadsTable: 'site_notification_device_reads',
  photoBucket: 'handover-photos'
};

let SITE = { ...DEFAULT_SITE };
let PHOTO_BUCKET = SITE.photoBucket;
let FIRST_FIX_KEYWORDS = [...DEFAULT_FIRST_FIX_KEYWORDS];
let FIRST_FIX_TITLE_KEYWORDS = [...DEFAULT_FIRST_FIX_TITLE_KEYWORDS];
let FIRST_FIX_GENERATE_VARIANTS = true;
let CONDITIONAL_FIELDS = DEFAULT_CONDITIONAL_FIELDS.map(field => ({ ...field }));
let conditionalFieldAnswersDraft = {};

const DGSL_PENDING_EMAIL_KEY = 'dgsl-open-permit-email-pending';
const DGSL_MAIL_SCOPES = ['User.Read', 'Mail.Send'];
let overviewEmailOptionsLoading = false;
let overviewEmailScrollLockY = null;
let overviewEmailBodyStyleSnapshot = null;

function lockOverviewEmailBackground() {
  if (overviewEmailScrollLockY !== null) return;
  const body = document.body;
  overviewEmailScrollLockY = window.scrollY || window.pageYOffset || 0;
  overviewEmailBodyStyleSnapshot = {
    position: body.style.position,
    top: body.style.top,
    left: body.style.left,
    right: body.style.right,
    width: body.style.width
  };
  document.documentElement.classList.add('overview-email-scroll-locked');
  body.classList.add('overview-email-scroll-locked');
  body.style.position = 'fixed';
  body.style.top = `-${overviewEmailScrollLockY}px`;
  body.style.left = '0';
  body.style.right = '0';
  body.style.width = '100%';
}

function unlockOverviewEmailBackground() {
  if (overviewEmailScrollLockY === null) return;
  const body = document.body;
  const scrollY = overviewEmailScrollLockY;
  const saved = overviewEmailBodyStyleSnapshot || {};
  document.documentElement.classList.remove('overview-email-scroll-locked');
  body.classList.remove('overview-email-scroll-locked');
  body.style.position = saved.position || '';
  body.style.top = saved.top || '';
  body.style.left = saved.left || '';
  body.style.right = saved.right || '';
  body.style.width = saved.width || '';
  overviewEmailScrollLockY = null;
  overviewEmailBodyStyleSnapshot = null;
  window.scrollTo(0, scrollY);
}

function readPendingPermitEmail() {
  try {
    return JSON.parse(sessionStorage.getItem(DGSL_PENDING_EMAIL_KEY) || 'null');
  } catch (_) {
    return null;
  }
}

const pendingPermitEmailAtStart = readPendingPermitEmail();
const requestedSite =
  new URLSearchParams(window.location.search).get('site')?.trim().toUpperCase() ||
  String(pendingPermitEmailAtStart?.siteId || 'SITE1').trim().toUpperCase();

let dgslMailRedirectResult = null;
let dgslMailRedirectError = null;

async function loadSiteConfiguration() {
  if (!supabaseClient) return;

  const { data, error } = await supabaseClient
    .from('sites')
    .select('site_id,site_name,address,active,photo_bucket,first_fix_keywords,first_fix_title_keywords,conditional_fields')
    .eq('site_id', requestedSite)
    .maybeSingle();

  if (error) {
    console.warn('Could not load site configuration; using default Swords configuration.', error);
    return;
  }

  if (!data || data.active === false) {
    console.warn('Requested site is not configured or is inactive; using Swords configuration.');
    return;
  }

  SITE = {
    ...DEFAULT_SITE,
    id: data.site_id,
    name: data.site_name || data.site_id,
    address: data.address || '',
    photoBucket: data.photo_bucket || DEFAULT_SITE.photoBucket
  };

  FIRST_FIX_KEYWORDS = Array.isArray(data.first_fix_keywords) && data.first_fix_keywords.length
    ? data.first_fix_keywords.map(value => String(value || '').trim()).filter(Boolean)
    : [...DEFAULT_FIRST_FIX_KEYWORDS];

  FIRST_FIX_TITLE_KEYWORDS = Array.isArray(data.first_fix_title_keywords)
    ? data.first_fix_title_keywords.map(value => String(value || '').trim()).filter(Boolean)
    : [...DEFAULT_FIRST_FIX_TITLE_KEYWORDS];

  let configuredFields = data.conditional_fields;
  if (typeof configuredFields === 'string') {
    try { configuredFields = JSON.parse(configuredFields); } catch (_) { configuredFields = null; }
  }
  CONDITIONAL_FIELDS = normaliseConditionalFields(configuredFields);
  const builtInFirstFix = CONDITIONAL_FIELDS.find(field => field.kind === 'first_fix');
  const hasSavedFirstFixField = Array.isArray(configuredFields) && configuredFields.some(field => field?.kind === 'first_fix' || field?.id === 'builtin_first_fix');
  if (builtInFirstFix && hasSavedFirstFixField) {
    FIRST_FIX_KEYWORDS = builtInFirstFix.keywords.length ? [...builtInFirstFix.keywords] : [...DEFAULT_FIRST_FIX_KEYWORDS];
    FIRST_FIX_TITLE_KEYWORDS = [...builtInFirstFix.titleKeywords];
    FIRST_FIX_GENERATE_VARIANTS = true;
  }

  PHOTO_BUCKET = SITE.photoBucket;

  document.title = `DGSL Site Register — ${SITE.name}`;
  document.querySelectorAll('[data-site-name]').forEach(el => {
    el.textContent = SITE.name;
  });
}

const LOGO_FILE =
  'dgsl-logo.png';

let supabaseClient = null;
let records = [];
let editing = null;
let filter = 'All';
let overviewMissingRecipientAlertTimer = null;

const SITE_VERSION = '1.3.6';
let NOTIFICATIONS_TABLE = SITE.notificationsTable;

// Single source of truth for the website version.
function applySiteVersion() {
  document.querySelectorAll('[data-site-version]').forEach(element => {
    element.textContent = SITE_VERSION;
  });
}

applySiteVersion();
document.addEventListener('DOMContentLoaded', applySiteVersion);

const $ = s => document.querySelector(s);

const rows = $('#rows');
const dlg = $('#formDialog');
const form = $('#handoverForm');

function resizeHandoverNotesField() {
  const field = form.elements.handoverNotes;
  if (!field) return;

  field.style.height = 'auto';
  field.style.height = `${Math.max(96, field.scrollHeight + 2)}px`;
}

form.elements.handoverNotes?.addEventListener('input', resizeHandoverNotesField);

let currentUser = null;
let authDialog = null;
let notificationPollTimer = null;
let sitePasswordVerified = false;
let dgslMsalClient = null;

function initializeMicrosoftMailClient(clientId) {
  if (!dgslMsalClient) {
    dgslMsalClient = new window.msal.PublicClientApplication({
      auth: {
        clientId,
        authority: 'https://login.microsoftonline.com/organizations',
        redirectUri: new URL('.', window.location.href).href
      },
      cache: { cacheLocation: 'sessionStorage' }
    });
  }
  return dgslMsalClient;
}

function sitePasswordStorageKey() {
  return `dgsl-site-password:${SITE.id}`;
}

function showSitePasswordDialog() {
  return new Promise(resolve => {
    let dialog = document.getElementById('dgslSitePasswordDialog');
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.id = 'dgslSitePasswordDialog';
      dialog.style.padding = '0';
      dialog.style.border = '0';
      dialog.style.borderRadius = '12px';
      dialog.style.maxWidth = '380px';
      dialog.style.width = 'calc(100% - 32px)';
      dialog.innerHTML = `
        <div style="padding:22px;">
          <div style="font-size:20px;font-weight:700;margin-bottom:6px;">${SITE.name.replace(/</g,'&lt;').replace(/>/g,'&gt;')}</div>
          <div style="font-size:14px;margin-bottom:16px;color:#555;">Enter the password for this site.</div>
          <label style="display:block;margin-bottom:6px;font-weight:600;">Site password</label>
          <input id="dgslSitePasswordInput" type="password" autocomplete="current-password" style="width:100%;box-sizing:border-box;margin-bottom:10px;">
          <div id="dgslSitePasswordStatus" style="min-height:20px;margin-bottom:12px;font-size:14px;"></div>
          <div style="display:flex;gap:10px;justify-content:flex-end;">
            <button type="button" id="dgslSitePasswordSubmit" style="background:#008e39;color:#fff;border-color:#008e39;">Login</button>
          </div>
        </div>`;
      document.body.appendChild(dialog);
    }
    const input = dialog.querySelector('#dgslSitePasswordInput');
    const status = dialog.querySelector('#dgslSitePasswordStatus');
    const submit = dialog.querySelector('#dgslSitePasswordSubmit');
    const finish = async () => {
      const password = input.value;
      status.textContent = '';
      if (!password) { status.textContent = 'Please enter the site password.'; return; }
      submit.disabled = true;
      submit.textContent = 'Checking…';
      const { data, error } = await supabaseClient.rpc('verify_site_password', { p_site_id: SITE.id, p_password: password });
      submit.disabled = false;
      submit.textContent = 'Login';
      if (error || data !== true) {
        status.textContent = error ? 'Could not verify the site password.' : 'Incorrect site password.';
        input.focus();
        return;
      }
      localStorage.setItem(sitePasswordStorageKey(), '1');
      sitePasswordVerified = true;
      dialog.close();
      resolve(true);
    };
    submit.onclick = finish;
    input.onkeydown = e => { if (e.key === 'Enter') finish(); };
    input.value = '';
    status.textContent = '';
    dialog.showModal();
    setTimeout(() => input.focus(), 50);
  });
}

async function requireSitePassword() {
  if (localStorage.getItem(sitePasswordStorageKey()) === '1') {
    sitePasswordVerified = true;
    return true;
  }
  return showSitePasswordDialog();
}

const today = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

// ============================================================
// AUTHENTICATION UI
// ============================================================

function ensureAuthUi() {
  const headerActions = document.getElementById('headerActions');
  if (!headerActions) return;

  let button = document.getElementById('dgslAuthButton');
  if (!button) {
    button = document.createElement('button');
    button.id = 'dgslAuthButton';
    button.type = 'button';
    button.textContent = 'Login';
    button.className = 'auth-button';
    button.onclick = async () => {
      if (currentUser) {
        openSettingsDialog();
      } else {
        showAuthDialog();
      }
    };
    headerActions.appendChild(button);
  }

  const notificationsButton = document.getElementById('notificationsButton');
  const settingsButton = document.getElementById('settingsButton');

  if (notificationsButton) {
    notificationsButton.onclick = () => openNotificationsDialog();
  }
  if (settingsButton) {
    settingsButton.onclick = () => openSettingsDialog();
  }

  updateAuthUi();
}

function updateAuthUi() {
  const button = document.getElementById('dgslAuthButton');
  const newButton = document.getElementById('newZone');
  const notificationsButton = document.getElementById('notificationsButton');
  const settingsButton = document.getElementById('settingsButton');

  if (button) {
    button.textContent = currentUser ? 'Login' : 'Login';
    button.style.display = currentUser ? 'none' : '';
  }

  if (newButton) newButton.style.display = currentUser ? '' : 'none';
  if (notificationsButton) notificationsButton.style.display = currentUser ? '' : 'none';
  if (settingsButton) settingsButton.style.display = currentUser ? '' : 'none';


  const editHeader = document.getElementById('editHeader');
  if (editHeader) editHeader.style.display = currentUser ? '' : 'none';

  document.querySelectorAll('[data-edit]').forEach(button => {
    button.style.display = currentUser ? '' : 'none';
  });

  const deleteButton = document.getElementById('delete');
  if (deleteButton) {
    deleteButton.style.display = currentUser ? '' : 'none';
  }

  document.querySelectorAll('.week-change').forEach(element => {
    element.style.display = currentUser ? '' : 'none';
  });
}

function openSettingsDialog() {
  let dialog = document.getElementById('dgslSettingsDialog');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'dgslSettingsDialog';
    dialog.className = 'header-settings-dialog';
    dialog.innerHTML = `
      <div class="header-dialog-inner">
        <div class="header-dialog-head">
          <div>
            <p class="eyebrow">DGSL SITE REGISTER</p>
            <h2>Settings</h2>
          </div>
          <button type="button" class="icon" id="closeSettings" aria-label="Close">×</button>
        </div>
        <div class="settings-options">
          <button type="button" id="settingsWorkPermitOverview" class="settings-option">Open Permit Summary</button>
          <button type="button" id="settingsChangeLog" class="settings-option">Change Log</button>
          <button type="button" id="settingsBugReport" class="settings-option">Report a Bug</button>
          <button type="button" id="settingsLogout" class="settings-option settings-logout">Log out</button>
        </div>
      </div>
    `;
    document.body.appendChild(dialog);

    dialog.querySelector('#closeSettings').onclick = () => dialog.close();
    dialog.querySelector('#settingsWorkPermitOverview').onclick = () => {
      dialog.close();
      openWorkPermitOverviewDialog();
    };
    dialog.querySelector('#settingsChangeLog').onclick = () => {
      dialog.close();
      openChangeLogDialog();
    };
    dialog.querySelector('#settingsBugReport').onclick = () => {
      dialog.close();
      openBugReportDialog();
    };
    dialog.querySelector('#settingsLogout').onclick = () => {
      dialog.close();
      showLogoutConfirmDialog();
    };
  }
  if (!dialog.open) dialog.showModal();
}


function openWorkPermitOverviewDialog() {
  if (!currentUser) return;
  const mailClientId = String(window.DGSL_MAIL_CONFIG?.clientId || '').trim();
  if (mailClientId && window.msal?.PublicClientApplication) {
    try {
      initializeMicrosoftMailClient(mailClientId);
    } catch (error) {
      console.warn('Microsoft mail setup could not initialise:', error);
    }
  }

  let dialog = document.getElementById('dgslWorkPermitOverviewDialog');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'dgslWorkPermitOverviewDialog';
    dialog.className = 'header-settings-dialog work-permit-overview-dialog';
    dialog.innerHTML = `
      <div class="header-dialog-inner">
        <div class="header-dialog-head">
          <div>
            <p class="eyebrow">DGSL SITE REGISTER</p>
            <h2>Open Permit Summary</h2>
          </div>
          <button type="button" class="icon" id="closeWorkPermitOverview" aria-label="Close">×</button>
        </div>

        <div class="overview-mode-tabs" role="tablist" aria-label="Choose what to do">
          <button type="button" id="overviewTabDownload" class="overview-mode-tab" role="tab" aria-selected="true" aria-controls="overviewDownloadPanel">
            <span class="overview-mode-tab-title">Download a PDF</span>
          </button>
          <button type="button" id="overviewTabEmail" class="overview-mode-tab" role="tab" aria-selected="false" aria-controls="overviewEmailPanel">
            <span class="overview-mode-tab-title">Email summaries</span>
          </button>
        </div>

        <section id="overviewDownloadPanel" class="overview-mode-panel overview-download-panel" role="tabpanel" aria-labelledby="overviewTabDownload">
          <div class="overview-download-heading">
            <h3>Choose a subcontractor to download their summary</h3>
            <p>Open and on-hold permits only.</p>
          </div>
          <div class="overview-download-controls">
            <div class="overview-form">
              <label for="overviewContractor">Sub-contractor</label>
              <select id="overviewContractor">
                <option value="">Select a sub-contractor</option>
              </select>
            </div>
            <button type="button" id="overviewDownloadPdf" class="primary overview-primary">Download PDF</button>
          </div>
          <p id="overviewCount" class="overview-count">Select a sub-contractor to continue.</p>
        </section>

        <section id="overviewEmailPanel" class="overview-mode-panel overview-email-panel" role="tabpanel" aria-labelledby="overviewTabEmail" hidden>
          <div class="overview-missing-recipient-alert" id="overviewMissingRecipientAlert" role="alert" hidden>
            <div class="overview-missing-recipient-copy">
              <strong>Recipient email missing</strong>
              <p id="overviewMissingRecipientText"></p>
            </div>
            <div class="overview-missing-recipient-actions">
              <button type="button" id="overviewMissingRecipientRemind" class="overview-reminder-button">Remind me later</button>
              <button type="button" id="overviewMissingRecipientDismiss" class="overview-dismiss-button">Dismiss</button>
            </div>
          </div>
          <div class="overview-email-scroll">
            <p class="overview-email-intro">Choose who should receive the summaries. Each selected recipient gets their subcontractor's summary.</p>
            <section class="overview-bulk-email" aria-label="Email recipients">
          <div class="overview-list-heading">
            <div><h3>To recipients</h3><p>Everyone starts selected. Each person gets the summary for their sub-contractor.</p></div>
            <div class="overview-list-controls">
              <button type="button" id="overviewToAll" class="overview-link-button">Select all</button>
              <button type="button" id="overviewToNone" class="overview-link-button">Clear</button>
            </div>
          </div>
          <div id="overviewEmailRecipients" class="overview-check-list">Loading recipients…</div>

          <div class="overview-list-heading overview-cc-heading">
            <div><h3>CC people</h3><p>Selected CC contacts will be copied on each email.</p></div>
            <div class="overview-list-controls">
              <button type="button" id="overviewCcAll" class="overview-link-button">Select all</button>
              <button type="button" id="overviewCcNone" class="overview-link-button">Clear</button>
            </div>
          </div>
          <div id="overviewEmailCc" class="overview-check-list">Loading CC contacts…</div>

          <div class="overview-list-heading overview-bcc-heading">
            <div><h3>BCC people</h3><p>Selected BCC contacts are hidden from the other recipients.</p></div>
            <div class="overview-list-controls">
              <button type="button" id="overviewBccAll" class="overview-link-button">Select all</button>
              <button type="button" id="overviewBccNone" class="overview-link-button">Clear</button>
            </div>
          </div>
          <div id="overviewEmailBcc" class="overview-check-list">Loading BCC contacts…</div>
            </section>
          </div>
          <div class="overview-email-footer">
            <button type="button" id="overviewEmailPdf" class="primary overview-primary">Send selected emails</button>
            <p id="overviewEmailStatus" class="overview-help" role="status" aria-live="polite"></p>
          </div>
        </section>
      </div>
    `;
    document.body.appendChild(dialog);

    dialog.querySelector('#closeWorkPermitOverview').onclick = () => dialog.close();
    dialog.querySelector('#overviewContractor').addEventListener('change', updateWorkPermitOverviewDialog);
    dialog.querySelector('#overviewDownloadPdf').onclick = () => downloadWorkPermitOverview('pdf');
    dialog.querySelector('#overviewEmailPdf').onclick = () => emailWorkPermitOverview();
    dialog.querySelector('#overviewTabDownload').onclick = () => setWorkPermitOverviewMode(dialog, 'download');
    dialog.querySelector('#overviewTabEmail').onclick = () => setWorkPermitOverviewMode(dialog, 'email');
    dialog.querySelector('#overviewMissingRecipientDismiss').onclick = dismissMissingRecipientAlert;
    dialog.querySelector('#overviewMissingRecipientRemind').onclick = snoozeMissingRecipientAlert;
    dialog.querySelector('#overviewToAll').onclick = () => setOverviewCheckboxes('.overview-to-choice', true);
    dialog.querySelector('#overviewToNone').onclick = () => setOverviewCheckboxes('.overview-to-choice', false);
    dialog.querySelector('#overviewCcAll').onclick = () => setOverviewCheckboxes('.overview-cc-choice', true);
    dialog.querySelector('#overviewCcNone').onclick = () => setOverviewCheckboxes('.overview-cc-choice', false);
    dialog.querySelector('#overviewBccAll').onclick = () => setOverviewCheckboxes('.overview-bcc-choice', true);
    dialog.querySelector('#overviewBccNone').onclick = () => setOverviewCheckboxes('.overview-bcc-choice', false);
    dialog.addEventListener('close', unlockOverviewEmailBackground);
  }

  populateWorkPermitOverviewContractors(dialog.querySelector('#overviewContractor'));
  updateWorkPermitOverviewDialog();
  setWorkPermitOverviewMode(dialog, 'download');
  if (!dialog.open) {
    lockOverviewEmailBackground();
    dialog.showModal();
  }
  loadPermitEmailOptions();
}

function setWorkPermitOverviewMode(dialog, mode) {
  if (!dialog) return;
  const isDownload = mode === 'download';
  const downloadTab = dialog.querySelector('#overviewTabDownload');
  const emailTab = dialog.querySelector('#overviewTabEmail');
  const downloadPanel = dialog.querySelector('#overviewDownloadPanel');
  const emailPanel = dialog.querySelector('#overviewEmailPanel');
  downloadTab.setAttribute('aria-selected', String(isDownload));
  emailTab.setAttribute('aria-selected', String(!isDownload));
  downloadPanel.hidden = !isDownload;
  emailPanel.hidden = isDownload;
}

function getOpenWorkPermitsForContractor(contractor) {
  const selected = String(contractor || '').trim();
  return records
    .filter(record => {
      const open =
        record.status === 'Work Permit Open' ||
        record.status === 'Work Permit on Hold';
      return open && (!selected || String(record.contractor || '').trim() === selected);
    })
    .sort((a, b) => {
      const aDate = String(a.handoverDate || '');
      const bDate = String(b.handoverDate || '');
      if (aDate !== bDate) {
        if (!aDate) return 1;
        if (!bDate) return -1;
        return aDate.localeCompare(bDate);
      }
      return (Date.parse(a.createdAt || '') || 0) - (Date.parse(b.createdAt || '') || 0);
    });
}

function populateWorkPermitOverviewContractors(select) {
  if (!select) return;
  const current = select.value;
  const contractors = [...new Set(
    records
      .filter(record => record.status === 'Work Permit Open' || record.status === 'Work Permit on Hold')
      .map(record => String(record.contractor || '').trim())
      .filter(Boolean)
  )].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));

  select.innerHTML = '<option value="">Select a sub-contractor</option>' +
    contractors.map(contractor => `<option value="${esc(contractor)}">${esc(contractor)}</option>`).join('');

  if (contractors.includes(current)) select.value = current;
}

function updateWorkPermitOverviewDialog() {
  const dialog = document.getElementById('dgslWorkPermitOverviewDialog');
  if (!dialog) return;
  const select = dialog.querySelector('#overviewContractor');
  const pdfButton = dialog.querySelector('#overviewDownloadPdf');
  const emailButton = dialog.querySelector('#overviewEmailPdf');
  const count = dialog.querySelector('#overviewCount');
  const contractor = select?.value || '';
  const permits = contractor ? getOpenWorkPermitsForContractor(contractor) : [];

  if (!contractor) {
    count.textContent = 'Select a sub-contractor to continue.';
  } else {
    count.textContent = `${permits.length} outstanding work permit${permits.length === 1 ? '' : 's'} found.`;
  }

  pdfButton.disabled = !contractor || permits.length === 0;
  updateOverviewEmailSendButton(emailButton);
}

function overviewSafeFilePart(value) {
  return String(value || 'Overview')
    .replace(/[^a-z0-9-_ ]/gi, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || 'Overview';
}

function overviewDate(value) {
  return value ? formatTableDate(value) : '—';
}

function overviewStatusClass(status) {
  if (status === 'Work Permit Open') return 'status-open';
  if (status === 'Work Permit on Hold') return 'status-hold';
  return '';
}

function normalizedContractorName(value) {
  return String(value || '').trim().toLocaleLowerCase();
}

function getMissingPermitEmailContractors(options = window.dgslPermitEmailOptions || {}) {
  const activeContractors = new Set(
    (Array.isArray(options.recipients) ? options.recipients : [])
      .filter(row => row?.is_active !== false && String(row?.email || '').trim())
      .map(row => normalizedContractorName(row?.contractor))
      .filter(Boolean)
  );
  return [...new Set(
    records
      .filter(record => record.status === 'Work Permit Open' || record.status === 'Work Permit on Hold')
      .map(record => String(record.contractor || '').trim())
      .filter(contractor => contractor && !activeContractors.has(normalizedContractorName(contractor)))
  )].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

function missingRecipientAlertStorageKeys() {
  const siteKey = String(SITE.id || 'site').replace(/[^a-z0-9_-]/gi, '_');
  return {
    dismissed: `dgsl-missing-recipient-dismissed-${siteKey}`,
    remindAt: `dgsl-missing-recipient-remind-${siteKey}`
  };
}

function updateMissingRecipientAlert() {
  const dialog = document.getElementById('dgslWorkPermitOverviewDialog');
  const alert = dialog?.querySelector('#overviewMissingRecipientAlert');
  const message = dialog?.querySelector('#overviewMissingRecipientText');
  if (!alert || !message) return;
  const missing = getMissingPermitEmailContractors();
  if (!missing.length) {
    alert.hidden = true;
    const keys = missingRecipientAlertStorageKeys();
    try { localStorage.removeItem(keys.dismissed); localStorage.removeItem(keys.remindAt); } catch (_) {}
    if (overviewMissingRecipientAlertTimer) clearTimeout(overviewMissingRecipientAlertTimer);
    overviewMissingRecipientAlertTimer = null;
    return;
  }

  const signature = missing.map(normalizedContractorName).join('|');
  const keys = missingRecipientAlertStorageKeys();
  let dismissedSignature = '';
  let remindAt = 0;
  try {
    dismissedSignature = localStorage.getItem(keys.dismissed) || '';
    remindAt = Number(localStorage.getItem(keys.remindAt) || 0);
  } catch (_) {}
  const hiddenByDismiss = dismissedSignature === signature;
  const hiddenBySnooze = remindAt > Date.now();
  alert.hidden = hiddenByDismiss || hiddenBySnooze;
  message.textContent = `${missing.join(', ')} ${missing.length === 1 ? 'has' : 'have'} open or on-hold permits in this summary but no recipient email address.`;

  if (overviewMissingRecipientAlertTimer) clearTimeout(overviewMissingRecipientAlertTimer);
  overviewMissingRecipientAlertTimer = null;
  if (hiddenBySnooze) {
    overviewMissingRecipientAlertTimer = setTimeout(() => {
      overviewMissingRecipientAlertTimer = null;
      updateMissingRecipientAlert();
    }, Math.min(remindAt - Date.now() + 100, 2147483000));
  }
}

function dismissMissingRecipientAlert() {
  const missing = getMissingPermitEmailContractors();
  const keys = missingRecipientAlertStorageKeys();
  try {
    localStorage.setItem(keys.dismissed, missing.map(normalizedContractorName).join('|'));
    localStorage.removeItem(keys.remindAt);
  } catch (_) {}
  updateMissingRecipientAlert();
}

function snoozeMissingRecipientAlert() {
  const keys = missingRecipientAlertStorageKeys();
  try { localStorage.setItem(keys.remindAt, String(Date.now() + 30 * 60 * 1000)); } catch (_) {}
  updateMissingRecipientAlert();
}

function setOverviewCheckboxes(selector, checked) {
  const dialog = document.getElementById('dgslWorkPermitOverviewDialog');
  if (!dialog) return;
  dialog.querySelectorAll(`${selector}:not(:disabled)`).forEach(input => { input.checked = checked; });
  updateOverviewEmailSendButton();
}

function updateOverviewEmailSendButton(button) {
  const dialog = document.getElementById('dgslWorkPermitOverviewDialog');
  const sendButton = button || dialog?.querySelector('#overviewEmailPdf');
  if (!dialog || !sendButton) return;
  const checkedCount = dialog.querySelectorAll('.overview-to-choice:checked:not(:disabled)').length;
  sendButton.disabled = overviewEmailOptionsLoading || checkedCount === 0;
  sendButton.textContent = checkedCount
    ? `Send ${checkedCount} selected email${checkedCount === 1 ? '' : 's'}`
    : 'Send selected emails';
}

function renderPermitEmailOptions(options) {
  const dialog = document.getElementById('dgslWorkPermitOverviewDialog');
  if (!dialog) return;
  const recipientsBox = dialog.querySelector('#overviewEmailRecipients');
  const ccBox = dialog.querySelector('#overviewEmailCc');
  const bccBox = dialog.querySelector('#overviewEmailBcc');
  const recipients = Array.isArray(options?.recipients) ? options.recipients : [];
  const ccRecipients = Array.isArray(options?.ccRecipients) ? options.ccRecipients : [];
  const bccRecipients = Array.isArray(options?.bccRecipients) ? options.bccRecipients : [];

  const recipientRows = recipients.length ? recipients.map(row => {
    const hasOpenPermits = getOpenWorkPermitsForContractor(row.contractor).length > 0;
    return `<label class="overview-check-row${hasOpenPermits ? '' : ' overview-check-disabled'}">
      <input class="overview-to-choice" type="checkbox" value="${esc(row.id)}" ${hasOpenPermits ? 'checked' : 'disabled'}>
      <span><strong>${esc(row.email)}</strong><small>${esc(row.contractor)}${hasOpenPermits ? '' : ' — no open permits'}</small></span>
    </label>`;
  }).join('') : '<p class="overview-list-empty">No active To recipients are set up for this site.</p>';
  const missingContractors = getMissingPermitEmailContractors(options);
  const missingRows = missingContractors.map(contractor => `<div class="overview-check-row overview-check-missing" role="note" aria-label="${esc(contractor)} is missing a recipient email address">
    <span class="overview-missing-icon" aria-hidden="true">!</span>
    <span><strong>${esc(contractor)}</strong><small>Missing recipient email address</small></span>
  </div>`).join('');
  recipientsBox.innerHTML = `${recipients.length ? recipientRows : (missingRows ? '' : recipientRows)}${missingRows}`;

  ccBox.innerHTML = ccRecipients.length ? ccRecipients.map(row => `<label class="overview-check-row">
    <input class="overview-cc-choice" type="checkbox" value="${esc(row.id)}" checked>
    <span><strong>${esc(row.displayName || row.email)}</strong><small>${esc(row.email)}</small></span>
  </label>`).join('') : '<p class="overview-list-empty">No CC contacts are set up for this site.</p>';

  bccBox.innerHTML = bccRecipients.length ? bccRecipients.map(row => `<label class="overview-check-row">
    <input class="overview-bcc-choice" type="checkbox" value="${esc(row.id)}" checked>
    <span><strong>${esc(row.displayName || row.email)}</strong><small>${esc(row.email)}</small></span>
  </label>`).join('') : '<p class="overview-list-empty">No BCC contacts are set up for this site.</p>';

  dialog.querySelectorAll('.overview-to-choice,.overview-cc-choice,.overview-bcc-choice').forEach(input => {
    input.addEventListener('change', () => updateOverviewEmailSendButton());
  });
  updateMissingRecipientAlert();
  updateOverviewEmailSendButton();
}

async function loadPermitEmailOptions() {
  const dialog = document.getElementById('dgslWorkPermitOverviewDialog');
  if (!dialog || !currentUser || !supabaseClient) return;
  const status = dialog.querySelector('#overviewEmailStatus');
  const recipientsBox = dialog.querySelector('#overviewEmailRecipients');
  const ccBox = dialog.querySelector('#overviewEmailCc');
  const bccBox = dialog.querySelector('#overviewEmailBcc');
  overviewEmailOptionsLoading = true;
  updateOverviewEmailSendButton();
  recipientsBox.textContent = 'Loading recipients…';
  ccBox.textContent = 'Loading CC contacts…';
  bccBox.textContent = 'Loading BCC contacts…';
  status.textContent = '';
  try {
    const { data, error } = await supabaseClient.functions.invoke('clever-api', {
      body: { action: 'options', siteId: SITE.id }
    });
    if (error) throw new Error(error.message || 'Could not load email recipients.');
    window.dgslPermitEmailOptions = data || {};
    renderPermitEmailOptions(data || {});
  } catch (error) {
    recipientsBox.textContent = 'Could not load the recipient list.';
    ccBox.textContent = 'Could not load the CC list.';
    bccBox.textContent = 'Could not load the BCC list.';
    status.textContent = error.message || 'Could not load the email lists.';
  } finally {
    overviewEmailOptionsLoading = false;
    updateOverviewEmailSendButton();
  }
}

async function emailWorkPermitOverview() {
  const dialog = document.getElementById('dgslWorkPermitOverviewDialog');
  const status = dialog?.querySelector('#overviewEmailStatus');
  const button = dialog?.querySelector('#overviewEmailPdf');
  if (!dialog || !currentUser || !button) return;
  if (sessionStorage.getItem(DGSL_PENDING_EMAIL_KEY)) {
    status.textContent = 'An email send is already in progress. Please wait for its confirmation before trying again.';
    return;
  }
  const chosenIds = [...dialog.querySelectorAll('.overview-to-choice:checked:not(:disabled)')].map(input => input.value);
  const chosenCcIds = [...dialog.querySelectorAll('.overview-cc-choice:checked')].map(input => input.value);
  const chosenBccIds = [...dialog.querySelectorAll('.overview-bcc-choice:checked')].map(input => input.value);
  const chosenRecipients = (window.dgslPermitEmailOptions?.recipients || [])
    .filter(row => chosenIds.includes(row.id) && getOpenWorkPermitsForContractor(row.contractor).length);
  if (!chosenRecipients.length) {
    status.textContent = 'Select at least one recipient with open permits.';
    return;
  }
  if (!window.DGSL_MAIL_CONFIG?.clientId || !window.msal?.PublicClientApplication) {
    status.textContent = 'Outlook sending is not configured yet.';
    return;
  }

  const grouped = new Map();
  for (const recipient of chosenRecipients) {
    const contractor = String(recipient.contractor || '').trim();
    if (!grouped.has(contractor)) grouped.set(contractor, []);
    grouped.get(contractor).push(recipient.id);
  }
  const groups = [...grouped.entries()].map(([contractor, recipientIds]) => ({
    contractor,
    recipientIds,
    requestId: crypto.randomUUID()
  }));
  const pending = { siteId: SITE.id, groups, ccIds: chosenCcIds, bccIds: chosenBccIds };

  button.disabled = true;
  status.textContent = 'Saving your choices and opening Microsoft sign-in…';
  try {
    sessionStorage.setItem(DGSL_PENDING_EMAIL_KEY, JSON.stringify(pending));
    const msalApp = initializeMicrosoftMailClient(String(window.DGSL_MAIL_CONFIG.clientId).trim());
    await msalApp.loginRedirect({
      scopes: DGSL_MAIL_SCOPES,
      prompt: 'select_account',
      redirectUri: new URL('.', window.location.href).href
    });
  } catch (error) {
    sessionStorage.removeItem(DGSL_PENDING_EMAIL_KEY);
    console.error('Open permit summary email sign-in error:', error);
    status.textContent = error.message || 'Unable to start Microsoft sign-in. Please try again.';
    button.disabled = false;
  }
}

function showPermitEmailResult(pending, message) {
  if (!currentUser) {
    alert(message);
    return;
  }
  openWorkPermitOverviewDialog();
  const dialog = document.getElementById('dgslWorkPermitOverviewDialog');
  const firstContractor = pending?.groups?.[0]?.contractor;
  const select = dialog?.querySelector('#overviewContractor');
  if (select && firstContractor) {
    select.value = firstContractor;
    updateWorkPermitOverviewDialog();
  }
  const status = dialog?.querySelector('#overviewEmailStatus');
  if (status) status.textContent = message;
}

async function finishPermitEmailAfterRedirect() {
  const pending = readPendingPermitEmail();
  if (!pending) return;

  if (dgslMailRedirectError) {
    sessionStorage.removeItem(DGSL_PENDING_EMAIL_KEY);
    showPermitEmailResult(pending, `Microsoft sign-in did not complete: ${dgslMailRedirectError.message || 'please try again.'}`);
    return;
  }
  if (!dgslMailRedirectResult?.account) {
    sessionStorage.removeItem(DGSL_PENDING_EMAIL_KEY);
    showPermitEmailResult(pending, 'Microsoft sign-in was cancelled. Click Send selected emails to try again.');
    return;
  }
  if (pending.siteId !== SITE.id) {
    sessionStorage.removeItem(DGSL_PENDING_EMAIL_KEY);
    showPermitEmailResult(pending, 'The site changed during sign-in. Please choose recipients again and retry.');
    return;
  }

  try {
    if (!currentUser) throw new Error('Your register session has ended. Sign in to the register and try again.');
    const msalApp = initializeMicrosoftMailClient(String(window.DGSL_MAIL_CONFIG.clientId).trim());
    let tokenResponse = dgslMailRedirectResult;
    if (!tokenResponse.accessToken) {
      try {
        tokenResponse = await msalApp.acquireTokenSilent({ scopes: DGSL_MAIL_SCOPES, account: dgslMailRedirectResult.account });
      } catch (error) {
        if (error?.name !== 'InteractionRequiredAuthError') throw error;
        await msalApp.acquireTokenRedirect({
          scopes: DGSL_MAIL_SCOPES,
          account: dgslMailRedirectResult.account,
          redirectUri: new URL('.', window.location.href).href
        });
        return;
      }
    }

    const profileResponse = await fetch('https://graph.microsoft.com/v1.0/me?$select=displayName,mail,userPrincipalName', {
      headers: { Authorization: `Bearer ${tokenResponse.accessToken}` }
    });
    if (!profileResponse.ok) throw new Error('Microsoft could not confirm the selected sender account.');
    const profile = await profileResponse.json();
    const sender = profile.mail || profile.userPrincipalName || dgslMailRedirectResult.account.username;
    if (!sender) throw new Error('Microsoft did not return an email address for the selected sender.');

    const groupsWithPdfs = [];
    for (let index = 0; index < pending.groups.length; index++) {
      const group = pending.groups[index];
      const permits = getOpenWorkPermitsForContractor(group.contractor);
      if (!permits.length) continue;
      const status = document.getElementById('dgslWorkPermitOverviewDialog')?.querySelector('#overviewEmailStatus');
      if (status) status.textContent = `Preparing summary ${index + 1} of ${pending.groups.length}…`;
      const pdf = await generateWorkPermitOverviewPdf(group.contractor, permits);
      const dataUri = pdf.output('datauristring');
      groupsWithPdfs.push({
        ...group,
        fileName: `DGSL-${overviewSafeFilePart(SITE.name || SITE.id)}-${overviewSafeFilePart(group.contractor)}-Open-Work-Permits-${today()}.pdf`,
        pdfBase64: dataUri.slice(dataUri.indexOf(',') + 1)
      });
    }
    if (!groupsWithPdfs.length) throw new Error('There are no open permits for the selected recipients.');

    const emailLogoData = await loadLogoForPdf();
    if (!emailLogoData || !emailLogoData.includes(',')) {
      throw new Error('The DGSL logo could not be loaded, so the emails were not sent.');
    }
    const emailLogoBase64 = emailLogoData.slice(emailLogoData.indexOf(',') + 1);

    const { data, error } = await supabaseClient.functions.invoke('clever-api', {
      body: { action: 'send', siteId: pending.siteId, groups: groupsWithPdfs, ccIds: pending.ccIds || [], bccIds: pending.bccIds || [], logoBase64: emailLogoBase64 },
      headers: { 'x-ms-graph-token': tokenResponse.accessToken }
    });
    if (error) throw new Error(error.message || 'The email could not be sent.');
    if (!data?.sentCount && data?.failedCount) {
      throw new Error(`Email sending failed for ${data.failedCount} recipient${data.failedCount === 1 ? '' : 's'}.`);
    }
    if (!data?.sentCount) throw new Error(data?.message || 'No selected recipients could be emailed.');

    sessionStorage.removeItem(DGSL_PENDING_EMAIL_KEY);
    const message = data.failedCount
      ? `Sent ${data.sentCount} email${data.sentCount === 1 ? '' : 's'}; ${data.failedCount} recipient${data.failedCount === 1 ? '' : 's'} could not be emailed.`
      : `Sent! Outlook accepted ${data.sentCount} email${data.sentCount === 1 ? '' : 's'} for ${SITE.name || SITE.id} from ${sender}.`;
    showPermitEmailResult(pending, message);
    if (currentUser) alert(message);
  } catch (error) {
    console.error('Open permit summary email error:', error);
    sessionStorage.removeItem(DGSL_PENDING_EMAIL_KEY);
    showPermitEmailResult(pending, error.message || 'Unable to send the emails. Please try again.');
  }
}

async function generateWorkPermitOverviewPdf(contractor, permits) {
  if (!window.jspdf?.jsPDF) throw new Error('PDF tools are not available.');

  const { jsPDF } = window.jspdf;
  const margin = 14;
  const pageWidth = 210;
  const contentWidth = pageWidth - margin * 2;
  const descWidth = 72;
  const noteWidth = contentWidth - 12;
  const measurePdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const layoutRows = permits.map(record => {
    measurePdf.setFont('helvetica', 'normal');
    measurePdf.setFontSize(9);
    const description = measurePdf.splitTextToSize(String(record.description || '—'), descWidth);
    const rowHeight = Math.max(9, description.length * 4.5 + 4);
    const overdue = record.status === 'Work Permit Open' && isHandoverOlderThanOneWeek(record.handoverDate);
    const showOutstandingCallout = overdue || record.status === 'Work Permit on Hold';
    const conditionalEntries = getConditionalFieldPdfEntries(
      record.description,
      record.takeBackChecklist?.conditionalFieldAnswers,
      'handover'
    ).map(entry => ({ ...entry, label: `${entry.label} (Handover)` })).concat(getConditionalFieldPdfEntries(
      record.description,
      record.takeBackChecklist?.conditionalFieldAnswers,
      'takeback'
    ).map(entry => ({ ...entry, label: `${entry.label} (Take Back)` })));
    let conditionalLines = [];
    let conditionalBoxHeight = 0;
    if (conditionalEntries.length) {
      measurePdf.setFont('helvetica', 'normal');
      measurePdf.setFontSize(8);
      conditionalLines = conditionalEntries.map(entry => {
        const labelLines = measurePdf.splitTextToSize(`${entry.label}:`, noteWidth - 4);
        const valueLines = measurePdf.splitTextToSize(entry.value, noteWidth - 4);
        return { label: labelLines, value: valueLines };
      });
      const lineHeight = conditionalLines.reduce((height, entry) => height + entry.label.length * 3.6 + entry.value.length * 3.6 + 1.5, 0);
      conditionalBoxHeight = Math.max(16, lineHeight + 11);
    }
    let noteLines = [];
    let noteBoxHeight = 0;

    if (showOutstandingCallout) {
      const savedNotes = record.takeBackChecklist?.handoverNotes;
      const noteText = String(savedNotes || '').trim() || 'No outstanding items have been recorded for this handover.';
      measurePdf.setFont('helvetica', 'normal');
      measurePdf.setFontSize(8);
      noteLines = measurePdf.splitTextToSize(noteText, noteWidth);
      noteBoxHeight = Math.max(13, 10 + noteLines.length * 3.8);
    }

    return { record, description, rowHeight, overdue, showOutstandingCallout, noteLines, noteBoxHeight, conditionalLines, conditionalBoxHeight };
  });
  let layoutY = 71;
  layoutRows.forEach(row => {
    layoutY += row.rowHeight;
    if (row.showOutstandingCallout) layoutY += 1.5 + row.noteBoxHeight + 2;
    if (row.conditionalBoxHeight) layoutY += 1.5 + row.conditionalBoxHeight + 2;
  });
  const pageHeight = Math.max(297, layoutY + 8 + 14);
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [pageWidth, pageHeight] });
  let y = 18;

  // Use the same DGSL logo and proportions as the standard handover/work permit PDFs.
  const logoData = await loadLogoForPdf();
  if (logoData) {
    pdf.addImage(logoData, 'PNG', pageWidth - 69, 10, 55, 11.1);
  }

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.text('DGSL SITE REGISTER', margin, y);
  y += 7;
  pdf.setFontSize(18);
  pdf.setTextColor(31, 78, 120);
  pdf.text('OPEN WORK PERMITS', margin, y);
  y += 8;
  pdf.setTextColor(0, 0, 0);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.text(SITE.name || SITE.id, margin, y);
  y += 5;
  pdf.text(`Sub-Contractor: ${contractor}`, margin, y);
  y += 5;
  pdf.text(`Generated: ${formatTableDate(today())}`, margin, y);
  y += 9;

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  const explanationLead = 'PERMITS IN ';
  pdf.setTextColor(0, 0, 0);
  pdf.text(explanationLead, margin, y);
  const redWordX = margin + pdf.getTextWidth(explanationLead);
  pdf.setTextColor(198, 40, 40);
  pdf.text('RED', redWordX, y);
  const explanationTailX = redWordX + pdf.getTextWidth('RED');
  pdf.setTextColor(0, 0, 0);
  pdf.text(' HAVE BEEN OPEN FOR MORE THAN 1 WEEK AND MUST BE CLOSED OUT IN ORDER TO CLAIM.', explanationTailX, y);
  y += 9;

  pdf.setFillColor(31, 78, 120);
  pdf.rect(margin, y, pageWidth - margin * 2, 9, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.text('Zone / Area', margin + 3, y + 6);
  pdf.text('Work Description', margin + 40, y + 6);
  pdf.text('Handover Date', pageWidth - 77, y + 6);
  pdf.text('Status', pageWidth - margin - 31, y + 6);
  y += 9;
  pdf.setTextColor(0, 0, 0);
  pdf.setFont('helvetica', 'normal');

  const zoneX = margin + 3;
  const descX = margin + 40;
  const dateX = pageWidth - 77;
  const statusX = pageWidth - margin - 31;
  layoutRows.forEach((row, index) => {
    const { record, description, rowHeight, overdue, showOutstandingCallout } = row;

    if (index % 2 === 0) {
      pdf.setFillColor(247, 249, 251);
      pdf.rect(margin, y, pageWidth - margin * 2, rowHeight, 'F');
    }

    pdf.setFontSize(9);
    if (overdue) pdf.setTextColor(198, 40, 40);
    pdf.text(String(record.zone || '—'), zoneX, y + 6);
    pdf.text(description, descX, y + 5.5);
    pdf.text(overviewDate(record.handoverDate), dateX, y + 6);
    pdf.setTextColor(0, 0, 0);

    const status = String(record.status || '');
    const pillClass = overviewStatusClass(status);
    const pillWidth = status === 'Work Permit on Hold' ? 30 : 25;
    if (pillClass === 'status-open') pdf.setFillColor(246, 196, 83);
    if (pillClass === 'status-hold') pdf.setFillColor(239, 119, 119);
    pdf.roundedRect(statusX, y + 2, pillWidth, 6, 3, 3, 'F');
    pdf.setTextColor(34, 34, 34);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7);
    pdf.text(status === 'Work Permit on Hold' ? 'On Hold' : 'Open', statusX + pillWidth / 2, y + 5.9, { align: 'center' });
    pdf.setFont('helvetica', 'normal');
    y += rowHeight;

    if (showOutstandingCallout) {
      y += 1.5;
      pdf.setFillColor(255, 247, 247);
      pdf.setDrawColor(198, 40, 40);
      pdf.setLineWidth(0.45);
      pdf.roundedRect(margin, y, contentWidth, row.noteBoxHeight, 1.5, 1.5, 'FD');
      pdf.setFillColor(198, 40, 40);
      pdf.roundedRect(margin, y, 2.2, row.noteBoxHeight, 1, 1, 'F');

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7);
      pdf.setTextColor(198, 40, 40);
      pdf.text('OUTSTANDING ITEMS', margin + 6, y + 4.5);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.setTextColor(48, 48, 48);
      pdf.text(row.noteLines, margin + 6, y + 9);
      pdf.setTextColor(0, 0, 0);
      y += row.noteBoxHeight + 2;
    }

    if (row.conditionalBoxHeight) {
      y += 1.5;
      pdf.setFillColor(245, 249, 253);
      pdf.setDrawColor(77, 117, 154);
      pdf.setLineWidth(0.35);
      pdf.roundedRect(margin, y, contentWidth, row.conditionalBoxHeight, 1.5, 1.5, 'FD');
      pdf.setFillColor(31, 78, 120);
      pdf.roundedRect(margin, y, 2.2, row.conditionalBoxHeight, 1, 1, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7);
      pdf.setTextColor(31, 78, 120);
      pdf.text('ADDITIONAL CHECKS', margin + 6, y + 4.5);
      let checkY = y + 9;
      row.conditionalLines.forEach(entry => {
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8);
        pdf.setTextColor(48, 48, 48);
        pdf.text(entry.label, margin + 6, checkY);
        checkY += entry.label.length * 3.6;
        pdf.setFont('helvetica', 'normal');
        pdf.text(entry.value, margin + 6, checkY);
        checkY += entry.value.length * 3.6 + 1.5;
      });
      pdf.setTextColor(0, 0, 0);
      y += row.conditionalBoxHeight + 2;
    }
  });

  y += 6;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text(`Total outstanding: ${permits.length}`, margin, y);
  pdf.setFont('helvetica', 'normal');

  return pdf;
}

async function loadExcelJs() {
  if (window.ExcelJS) return window.ExcelJS;

  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-dgsl-exceljs]');
    if (existing) {
      existing.addEventListener('load', () => resolve(window.ExcelJS));
      existing.addEventListener('error', () => reject(new Error('Excel tools could not be loaded.')));
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
    script.async = true;
    script.dataset.dgslExceljs = 'true';
    script.onload = () => window.ExcelJS ? resolve(window.ExcelJS) : reject(new Error('Excel tools could not be loaded.'));
    script.onerror = () => reject(new Error('Excel tools could not be loaded.'));
    document.head.appendChild(script);
  });
}

async function generateWorkPermitOverviewExcel(contractor, permits) {
  const ExcelJS = await loadExcelJs();
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'DGSL Site Register';
  workbook.created = new Date();
  workbook.modified = new Date();

  const sheet = workbook.addWorksheet('Open Permits', {
    pageSetup: {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      paperSize: 9
    }
  });

  sheet.columns = [
    { header: 'Zone / Area', key: 'zone', width: 28 },
    { header: 'Work Description', key: 'description', width: 58 },
    { header: 'Handover Date', key: 'handoverDate', width: 18 },
    { header: 'Status', key: 'status', width: 18 }
  ];

  // Add the same DGSL logo used by the PDF as a real embedded Excel image.
  const logoData = await loadLogoForPdf();
  if (logoData) {
    const imageId = workbook.addImage({
      base64: logoData,
      extension: 'png'
    });
    sheet.addImage(imageId, {
      tl: { col: 0, row: 0 },
      ext: { width: 250, height: 50 }
    });
  }

  sheet.mergeCells('A6:D6');
  sheet.getCell('A6').value = 'DGSL SITE REGISTER';
  sheet.getCell('A6').font = { bold: true, size: 16, color: { argb: '1F4E78' } };

  sheet.mergeCells('A7:D7');
  sheet.getCell('A7').value = 'OPEN WORK PERMITS';
  sheet.getCell('A7').font = { bold: true, size: 14, color: { argb: '1F4E78' } };

  sheet.mergeCells('A8:D8');
  sheet.getCell('A8').value = SITE.name || SITE.id;
  sheet.getCell('A9').value = 'Sub-Contractor:';
  sheet.getCell('B9').value = contractor;
  sheet.getCell('A10').value = 'Generated:';
  sheet.getCell('B10').value = formatTableDate(today());
  sheet.getCell('A9').font = { bold: true };
  sheet.getCell('A10').font = { bold: true };

  // Leave room for the heading information before the table.
  const headerRow = 12;
  sheet.getRow(headerRow).values = ['Zone / Area', 'Work Description', 'Handover Date', 'Status'];
  const header = sheet.getRow(headerRow);
  header.height = 22;
  header.eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '1F4E78' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'D7DDE2' } },
      bottom: { style: 'thin', color: { argb: 'D7DDE2' } },
      left: { style: 'thin', color: { argb: 'D7DDE2' } },
      right: { style: 'thin', color: { argb: 'D7DDE2' } }
    };
  });

  permits.forEach(record => {
    const row = sheet.addRow([
      record.zone || '—',
      record.description || '—',
      overviewDate(record.handoverDate),
      record.status === 'Work Permit on Hold' ? 'On Hold' : 'Open'
    ]);
    row.height = 20;
    row.eachCell(cell => {
      cell.alignment = { vertical: 'middle', wrapText: true };
      cell.border = {
        top: { style: 'thin', color: { argb: 'E1E5E8' } },
        bottom: { style: 'thin', color: { argb: 'E1E5E8' } },
        left: { style: 'thin', color: { argb: 'E1E5E8' } },
        right: { style: 'thin', color: { argb: 'E1E5E8' } }
      };
    });

    const statusCell = row.getCell(4);
    statusCell.font = { bold: true };
    statusCell.alignment = { horizontal: 'center', vertical: 'middle' };
    statusCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: record.status === 'Work Permit on Hold' ? 'EF7777' : 'F6C453' }
    };
  });

  const totalRow = sheet.addRow([]);
  totalRow.getCell(1).value = `Total outstanding: ${permits.length}`;
  totalRow.getCell(1).font = { bold: true, size: 12 };
  sheet.mergeCells(`A${totalRow.number}:D${totalRow.number}`);

  sheet.freezePanes = 'A13';
  sheet.autoFilter = {
    from: 'A12',
    to: `D${12 + permits.length}`
  };

  return workbook.xlsx.writeBuffer();
}

async function downloadWorkPermitOverview(type) {
  const dialog = document.getElementById('dgslWorkPermitOverviewDialog');
  if (!dialog || !currentUser) return;

  const contractor = dialog.querySelector('#overviewContractor')?.value || '';
  if (!contractor) return;
  const permits = getOpenWorkPermitsForContractor(contractor);
  if (!permits.length) return;

  try {
    const safeContractor = overviewSafeFilePart(contractor);
    if (type === 'pdf') {
      const pdf = await generateWorkPermitOverviewPdf(contractor, permits);
      pdf.save(`DGSL-${safeContractor}-Open-Work-Permits-${today()}.pdf`);
    } else {
      const buffer = await generateWorkPermitOverviewExcel(contractor, permits);
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `DGSL-${safeContractor}-Open-Work-Permits-${today()}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }
  } catch (error) {
    console.error('Work permit overview error:', error);
    alert(`Unable to create the ${type === 'pdf' ? 'PDF' : 'Excel file'}.`);
  }
}




const BUG_REPORTS_TABLE = SITE.bugReportsTable;

function isBugReportAdmin() {
  // Bug Reports are available to any logged-in user.
  return !!currentUser;
}

function bugReportEscape(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
}

function openBugReportDialog() {
  let dialog = document.getElementById('dgslBugReportDialog');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'dgslBugReportDialog';
    dialog.className = 'header-settings-dialog';
    dialog.innerHTML = `
      <div class="header-dialog-inner">
        <div class="header-dialog-head">
          <div>
            <p class="eyebrow">DGSL SITE REGISTER</p>
            <h2>Report a Bug</h2>
          </div>
          <button type="button" class="icon" id="closeBugReport" aria-label="Close">×</button>
        </div>
        <div class="settings-form">
          <label for="bugReportName">Your name</label>
          <input id="bugReportName" type="text" autocomplete="name" maxlength="120">
          <label for="bugReportTask">What were you trying to do?</label>
          <textarea id="bugReportTask" rows="3" maxlength="2000"></textarea>
          <label for="bugReportDescription">What went wrong / what would you like to report?</label>
          <textarea id="bugReportDescription" rows="5" maxlength="5000"></textarea>
          <p id="bugReportStatus" class="form-status" aria-live="polite"></p>
          <button type="button" id="submitBugReport" class="primary">Submit</button>
        </div>
      </div>
    `;
    document.body.appendChild(dialog);
    dialog.querySelector('#closeBugReport').onclick = () => dialog.close();
    dialog.querySelector('#submitBugReport').onclick = submitBugReport;
    dialog.addEventListener('close', () => {
      document.body.classList.remove('form-dialog-open');
    });
  }
  dialog.querySelector('#bugReportStatus').textContent = '';
  document.body.classList.add('form-dialog-open');
  if (!dialog.open) dialog.showModal();
}

async function submitBugReport() {
  const dialog = document.getElementById('dgslBugReportDialog');
  if (!dialog || !supabaseClient || !currentUser) return;

  const name = dialog.querySelector('#bugReportName').value.trim();
  const task = dialog.querySelector('#bugReportTask').value.trim();
  const description = dialog.querySelector('#bugReportDescription').value.trim();
  const status = dialog.querySelector('#bugReportStatus');
  const button = dialog.querySelector('#submitBugReport');

  if (!name || !task || !description) {
    status.textContent = 'Please complete all three fields.';
    return;
  }

  button.disabled = true;
  status.textContent = 'Submitting...';

  try {
    const { error } = await supabaseClient.from(BUG_REPORTS_TABLE).insert({
      name,
      trying_to_do: task,
      report: description,
      website_version: SITE_VERSION,
      page_url: window.location.href,
      account_id: currentUser.id,
      site_id: SITE.id,
      status: 'New',
      is_read: false
    });
    if (error) throw error;

    dialog.querySelector('#bugReportName').value = '';
    dialog.querySelector('#bugReportTask').value = '';
    dialog.querySelector('#bugReportDescription').value = '';
    status.textContent = 'Bug report submitted. Thank you.';
    setTimeout(() => { if (dialog.open) dialog.close(); }, 900);
  } catch (error) {
    console.error('Bug report error:', error);
    status.textContent = 'Unable to submit the bug report. Please try again.';
  } finally {
    button.disabled = false;
  }
}

function formatBugReportDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value || '') : date.toLocaleString();
}

async function openBugReportDetail(item, parentDialog) {
  if (!item.is_read) {
    const { error } = await supabaseClient
      .from(BUG_REPORTS_TABLE)
      .update({ is_read: true })
      .eq('id', item.id)
      .eq('site_id', SITE.id);

    if (error) {
      console.error('Bug report read error:', error);
      alert('Unable to mark this bug report as read. Please try again.');
      return;
    }

    item.is_read = true;
  }

  let detail = document.getElementById('dgslBugReportDetailDialog');

  if (!detail) {
    detail = document.createElement('dialog');
    detail.id = 'dgslBugReportDetailDialog';
    detail.className = 'header-settings-dialog';

    detail.style.setProperty('width', 'min(950px, 94vw)', 'important');
    detail.style.setProperty('max-width', '950px', 'important');
    detail.style.setProperty('height', '82vh', 'important');
    detail.style.setProperty('max-height', '82vh', 'important');
    detail.style.setProperty('min-height', '0', 'important');
    detail.style.setProperty('padding', '0', 'important');
    detail.style.setProperty('overflow', 'hidden', 'important');
    detail.style.setProperty('box-sizing', 'border-box', 'important');
    detail.style.setProperty('margin', 'auto', 'important');

    detail.innerHTML = `
      <div class="header-dialog-inner" style="height:100%; max-height:none; overflow:hidden; box-sizing:border-box; display:flex; flex-direction:column;">
        <div class="header-dialog-head">
          <div>
            <p class="eyebrow">DGSL SITE REGISTER</p>
            <h2>Bug Report</h2>
          </div>
          <button type="button" class="icon" id="closeBugReportDetail" aria-label="Close">×</button>
        </div>
        <div id="bugReportDetailContent" class="settings-form" style="flex:1 1 auto; min-height:0; overflow:auto;"></div>
        <div style="display:flex; justify-content:flex-end; align-items:center; padding:12px 22px 22px; margin-top:auto; flex:0 0 auto;">
          <button type="button" id="deleteBugReport" class="danger" style="background:#c62828 !important; color:#fff !important; border-color:#c62828 !important; width:auto; min-width:150px; padding:9px 14px; font-size:.9em;">Delete Bug Report</button>
        </div>
      </div>
    `;

    document.body.appendChild(detail);



    detail.querySelector('#closeBugReportDetail').onclick = () => {
      if (detail.open) detail.close();
      if (parentDialog?.open) {
        document.body.classList.add('form-dialog-open');
      }
    };

    detail.addEventListener('close', () => {
      if (parentDialog?.open) {
        document.body.classList.add('form-dialog-open');
      } else {
        document.body.classList.remove('form-dialog-open');
      }
    });
  }

  const content = detail.querySelector('#bugReportDetailContent');

  content.innerHTML = `
    <div style="font-size:.95em; margin-bottom:14px;"><strong>${bugReportEscape(item.name)}</strong></div>
    <div style="margin-bottom:14px;"><strong>What they were trying to do</strong><br>${bugReportEscape(item.trying_to_do).replace(/\n/g, '<br>')}</div>
    <div style="margin-bottom:14px;"><strong>Report</strong><br>${bugReportEscape(item.report).replace(/\n/g, '<br>')}</div>
    <div style="margin-bottom:14px;"><strong>Date / time</strong><br>${bugReportEscape(formatBugReportDate(item.created_at))}</div>
    <div style="margin-bottom:14px;"><strong>Version</strong><br>${bugReportEscape(item.website_version || '')}</div>
    ${item.page_url ? `<div style="margin-bottom:14px;"><strong>Page</strong><br><span style="overflow-wrap:anywhere">${bugReportEscape(item.page_url)}</span></div>` : ''}
  `;

  // Re-bind the delete button every time a report is opened so it always
  // targets the currently selected report (not the first report ever opened).
  const deleteButton = detail.querySelector('#deleteBugReport');
  deleteButton.disabled = false;
  deleteButton.textContent = 'Delete Bug Report';
  deleteButton.onclick = async () => {
    if (!item?.id || !supabaseClient) return;
    if (!confirm('Delete this bug report? This cannot be undone.')) return;

    deleteButton.disabled = true;
    deleteButton.textContent = 'Deleting...';

    try {
      const { error } = await supabaseClient
        .from(BUG_REPORTS_TABLE)
        .delete()
        .eq('id', item.id)
        .eq('site_id', SITE.id);
      if (error) throw error;

      // Remove the deleted report from the visible list immediately.
      const list = parentDialog?.querySelector('#bugReportsList');
      const listItem = list?.querySelector(`[data-bug-report-id="${CSS.escape(String(item.id))}"]`);
      if (listItem) listItem.remove();

      if (detail.open) detail.close();

      // Reload the list from Supabase so all devices and the current window
      // agree on the actual server state.
      if (parentDialog?.open) {
        await openBugReportsDialog();
      }
    } catch (error) {
      console.error('Bug report delete error:', error);
      alert('Unable to delete this bug report. Please check the Supabase DELETE policy.');
      deleteButton.disabled = false;
      deleteButton.textContent = 'Delete Bug Report';
    }
  };

  if (!detail.open) detail.showModal();
}

async function openBugReportsDialog() {
  if (!currentUser) return;

  let dialog = document.getElementById('dgslBugReportsDialog');

  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'dgslBugReportsDialog';
    dialog.className = 'header-settings-dialog';

    dialog.style.setProperty('width', 'min(950px, 94vw)', 'important');
    dialog.style.setProperty('max-width', '950px', 'important');
    dialog.style.setProperty('height', '82vh', 'important');
    dialog.style.setProperty('max-height', '82vh', 'important');
    dialog.style.setProperty('min-height', '0', 'important');
    dialog.style.setProperty('padding', '0', 'important');
    dialog.style.setProperty('overflow', 'hidden', 'important');
    dialog.style.setProperty('box-sizing', 'border-box', 'important');
    dialog.style.setProperty('margin', 'auto', 'important');

    dialog.innerHTML = `
      <div class="header-dialog-inner" style="height:100%; max-height:none; overflow:auto; box-sizing:border-box;">
        <div class="header-dialog-head">
          <div>
            <p class="eyebrow">DGSL SITE REGISTER</p>
            <h2>Bug Reports</h2>
          </div>
          <button type="button" class="icon" id="closeBugReports" aria-label="Close">×</button>
        </div>
        <div id="bugReportsList" class="settings-form"></div>
      </div>
    `;

    document.body.appendChild(dialog);

    dialog.querySelector('#closeBugReports').onclick = () => {
      if (dialog.open) dialog.close();
      document.body.classList.remove('form-dialog-open');
    };

    dialog.addEventListener('close', () => {
      document.body.classList.remove('form-dialog-open');
    });
  }

  const list = dialog.querySelector('#bugReportsList');
  list.innerHTML = '<p>Loading reports...</p>';

  document.body.classList.add('form-dialog-open');

  if (!dialog.open) dialog.showModal();

  try {
    const { data, error } = await supabaseClient
      .from(BUG_REPORTS_TABLE)
      .select('id,name,trying_to_do,report,created_at,website_version,page_url,is_read')
      .eq('site_id', SITE.id)
      .order('created_at', { ascending: false });

    if (error) throw error;

    if (!data?.length) {
      list.innerHTML = '<p>No bug reports have been submitted.</p>';
      return;
    }

    const unreadCount = data.filter(item => !item.is_read).length;

    list.innerHTML = data.map((item, index) => `
      <button type="button" class="bug-report-list-item" data-bug-report-index="${index}" data-bug-report-id="${bugReportEscape(item.id)}"
        style="display:block; width:100%; text-align:left; border:1px solid #d9e1ea; border-radius:12px; background:#fff; padding:14px 16px; margin:0 0 10px; cursor:pointer;">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:6px;">
          <strong>${bugReportEscape(item.name)}</strong>
          ${!item.is_read ? '<span data-bug-report-new style="flex:none; background:#2f80ed; color:#fff; border-radius:999px; padding:3px 8px; font-size:.72em; font-weight:800;">NEW</span>' : ''}
        </div>
        <div style="font-size:.9em; opacity:.8; margin-bottom:7px;">
          ${bugReportEscape(formatBugReportDate(item.created_at))} · Version ${bugReportEscape(item.website_version || '')}
        </div>
        <div style="margin-top:5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
          <strong>Report:</strong> ${bugReportEscape(item.report)}
        </div>
      </button>
    `).join('');

    list.querySelectorAll('[data-bug-report-index]').forEach(button => {
      button.onclick = async () => {
        const item = data[Number(button.dataset.bugReportIndex)];
        await openBugReportDetail(item, dialog);

        // Remove the NEW marker from this row immediately after it is opened.
        const newLabel = button.querySelector('[data-bug-report-new]');
        if (newLabel) newLabel.remove();
        button.dataset.bugReportRead = 'true';

        const remainingUnread = Array.from(list.querySelectorAll('[data-bug-report-index]'))
          .filter(row => !row.dataset.bugReportRead && row.querySelector('[data-bug-report-new]')).length;
      };
    });
  } catch (error) {
    console.error('Bug reports error:', error);
    list.innerHTML = '<p>Unable to load bug reports. Please check the Supabase table and policies.</p>';
  }
}

const NOTIFICATION_DEVICE_READS_TABLE = SITE.notificationReadsTable;

function getNotificationDeviceKey() {
  const values = [
    navigator.userAgent || '',
    navigator.platform || '',
    navigator.language || '',
    navigator.languages ? navigator.languages.join(',') : '',
    Intl.DateTimeFormat().resolvedOptions().timeZone || '',
    String(screen.width || ''),
    String(screen.height || ''),
    String(screen.colorDepth || ''),
    String(window.devicePixelRatio || ''),
    String(navigator.hardwareConcurrency || ''),
    String(navigator.maxTouchPoints || ''),
    String(navigator.deviceMemory || '')
  ];

  return values.join('|');
}

async function getSeenNotificationIds() {
  if (!supabaseClient || !currentUser) return [];

  try {
    const deviceKey = getNotificationDeviceKey();
    const { data, error } = await supabaseClient
      .from(NOTIFICATION_DEVICE_READS_TABLE)
      .select('notification_id')
      .eq('user_id', currentUser.id)
      .eq('device_key', deviceKey)
      .eq('site_id', SITE.id);

    if (error) throw error;

    return Array.isArray(data)
      ? data.map(row => String(row.notification_id))
      : [];
  } catch (error) {
    console.warn('Notification read state could not be loaded:', error);
    return [];
  }
}

async function markNotificationsSeen(notifications) {
  if (!supabaseClient || !currentUser || !notifications.length) return;

  try {
    const deviceKey = getNotificationDeviceKey();
    const rows = notifications.map(notification => ({
      user_id: currentUser.id,
      device_key: deviceKey,
      notification_id: String(notification.id),
      site_id: SITE.id
    }));

    const { error } = await supabaseClient
      .from(NOTIFICATION_DEVICE_READS_TABLE)
      .upsert(rows, {
        onConflict: 'user_id,device_key,notification_id',
        ignoreDuplicates: true
      });

    if (error) throw error;

    updateNotificationBadge(0);
  } catch (error) {
    console.warn('Notification read state could not be saved:', error);
  }
}

function notificationMessageHtml(notification) {
  const version = String(notification.version || '').replace(/[<>&"']/g, '');
  const title = String(notification.title || 'Website updated').replace(/[<>&"']/g, '');
  const message = String(notification.message || '').replace(/[<>&"']/g, '');
  return `
    <article class="site-notification-card">
      <div class="site-notification-title">${title}</div>
      ${version ? `<div class="site-notification-version">Version ${version}</div>` : ''}
      <div class="site-notification-message">${message}</div>
      <button type="button" class="primary site-notification-refresh">Refresh Website</button>
    </article>
  `;
}

async function loadSiteNotifications() {
  if (!supabaseClient || !currentUser) {
    updateNotificationBadge(0);
    return [];
  }

  try {
    const { data, error } = await supabaseClient
      .from(NOTIFICATIONS_TABLE)
      .select('id,version,title,message,created_at')
      .eq('site_id', SITE.id)
      .order('created_at', { ascending: false })
      .limit(25);

    if (error) throw error;

    const notifications = Array.isArray(data) ? data : [];
    const seen = new Set(await getSeenNotificationIds());
    const unseen = notifications.filter(n => !seen.has(String(n.id)));
    updateNotificationBadge(unseen.length);
    return unseen;
  } catch (error) {
    console.warn('Notifications could not be loaded:', error);
    updateNotificationBadge(0);
    return [];
  }
}

async function openNotificationsDialog() {
  let dialog = document.getElementById('dgslNotificationsDialog');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'dgslNotificationsDialog';
    dialog.className = 'header-settings-dialog notifications-dialog';
    dialog.innerHTML = `
      <div class="header-dialog-inner">
        <div class="header-dialog-head">
          <div>
            <p class="eyebrow">DGSL SITE REGISTER</p>
            <h2>Notifications</h2>
          </div>
          <button type="button" class="icon" id="closeNotifications" aria-label="Close">×</button>
        </div>
        <div id="notificationsContent" class="notifications-content">
          <div class="notifications-empty">Loading notifications...</div>
        </div>
      </div>
    `;
    document.body.appendChild(dialog);
    dialog.querySelector('#closeNotifications').onclick = () => dialog.close();
  }

  const content = dialog.querySelector('#notificationsContent');
  content.innerHTML = '<div class="notifications-empty">Loading notifications...</div>';
  if (!dialog.open) dialog.showModal();

  const notifications = await loadSiteNotifications();

  if (!notifications.length) {
    content.innerHTML = '<div class="notifications-empty">No new notifications.</div>';
    return;
  }

  content.innerHTML = notifications.map(notificationMessageHtml).join('');
  content.querySelectorAll('.site-notification-refresh').forEach((button, index) => {
    button.addEventListener('click', async () => {
      await markNotificationsSeen([notifications[index]]);
      dialog.close();
      const url = new URL(window.location.href);
      url.searchParams.set('refresh', String(Date.now()));
      window.location.replace(url.toString());
    });
  });

}

function updateNotificationBadge(count = 0) {
  const badge = document.getElementById('notificationBadge');
  if (!badge) return;
  const safeCount = Math.max(0, Number(count) || 0);
  badge.textContent = safeCount > 99 ? '99+' : String(safeCount);
  badge.hidden = safeCount === 0;
}

async function refreshNotificationState() {
  if (!currentUser) {
    updateNotificationBadge(0);
    if (notificationPollTimer) {
      clearInterval(notificationPollTimer);
      notificationPollTimer = null;
    }
    return;
  }

  await loadSiteNotifications();

  if (!notificationPollTimer) {
    notificationPollTimer = setInterval(() => {
      if (currentUser && document.visibilityState === 'visible') {
        refreshNotificationState();
      }
    }, 60000);
  }
}

function openChangeLogDialog() {
  const dialog = document.getElementById('changeLogDialog');
  const close = document.getElementById('closeChangeLog');
  if (!dialog) return;
  const shut = () => {
    if (dialog.open) dialog.close();
    document.documentElement.classList.remove('change-log-open');
    document.body.classList.remove('change-log-open');
  };
  if (close && !close.dataset.bound) {
    close.dataset.bound = '1';
    close.addEventListener('click', shut);
  }
  if (!dialog.open) {
    document.documentElement.classList.add('change-log-open');
    document.body.classList.add('change-log-open');
    dialog.showModal();
  }
}

function showLogoutConfirmDialog() {
  let dialog = document.getElementById('dgslLogoutDialog');

  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'dgslLogoutDialog';
    dialog.style.padding = '0';
    dialog.style.border = '0';
    dialog.style.borderRadius = '12px';
    dialog.style.width = 'min(360px, calc(100% - 32px))';
    dialog.style.maxWidth = '360px';
    dialog.style.boxSizing = 'border-box';
    dialog.style.margin = 'auto';
    dialog.style.overflow = 'hidden';

    dialog.innerHTML = `
      <div style="padding:22px;text-align:center;box-sizing:border-box;">
        <div style="font-size:20px;font-weight:700;margin-bottom:10px;">
          Log out?
        </div>
        <div style="font-size:16px;margin-bottom:20px;">
          Are you sure you want to log out?
        </div>
        <div style="display:flex;gap:10px;justify-content:center;">
          <button type="button" id="dgslLogoutCancel" class="settings-cancel">Cancel</button>
          <button type="button" id="dgslLogoutConfirm" style="background:#008e39;color:#fff;border-color:#008e39;">Log out</button>
        </div>
      </div>
    `;

    document.body.appendChild(dialog);

    dialog.querySelector('#dgslLogoutCancel').onclick = () => {
      dialog.close();
    };

    dialog.querySelector('#dgslLogoutConfirm').onclick = async () => {
      const confirmButton = dialog.querySelector('#dgslLogoutConfirm');
      confirmButton.disabled = true;
      confirmButton.textContent = 'Logging out...';

      const { error } = await supabaseClient.auth.signOut();

      if (error) {
        console.error('Logout error:', error);
        confirmButton.disabled = false;
        confirmButton.textContent = 'Log out';
        alert('Unable to log out. Please try again.');
        return;
      }

      dialog.close();
    };
  }

  if (!dialog.open) {
    dialog.showModal();
  }
}


function siteAuthEmail(siteId = SITE.id) {
  const safe = String(siteId || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (!safe) throw new Error('Invalid site ID');
  return `site-${safe}-login@dgsl.ie`;
}

function showAuthDialog() {
  if (!authDialog) {
    authDialog = document.createElement('dialog');
    authDialog.id = 'dgslAuthDialog';
    authDialog.style.padding = '0';
    authDialog.style.border = '0';
    authDialog.style.borderRadius = '14px';
    authDialog.style.maxWidth = '500px';
    authDialog.style.width = 'calc(100% - 32px)';
    authDialog.style.boxShadow = '0 20px 50px rgba(0,0,0,0.25)';

    authDialog.innerHTML = `
      <div style="background:#fff;overflow:hidden;">

        <div style="padding:24px 28px 20px;text-align:center;">
          <img
            src="${LOGO_FILE}"
            alt="DGSL Building Ltd"
            style="display:block;width:170px;max-width:65%;height:auto;margin:0 auto 16px;"
          >
        </div>

        <div style="background:#1f4e78;color:#fff;padding:10px 20px;display:flex;align-items:center;gap:12px;">
          <div style="flex:0 0 auto;width:27px;height:32px;display:flex;align-items:center;justify-content:center;">
            <svg width="27" height="32" viewBox="0 0 24 28" aria-hidden="true" style="display:block;">
              <path d="M12 1.5C6.5 1.5 2 6 2 11.5C2 18.2 12 26.5 12 26.5C12 26.5 22 18.2 22 11.5C22 6 17.5 1.5 12 1.5Z"
                    fill="none" stroke="currentColor" stroke-width="2.2"/>
              <circle cx="12" cy="11.5" r="3.3" fill="none" stroke="currentColor" stroke-width="2.2"/>
            </svg>
          </div>
          <div style="min-width:0;">
            <div style="font-size:10px;font-weight:700;letter-spacing:.6px;opacity:.9;margin-bottom:1px;">
              SITE REGISTER
            </div>
            <div style="font-size:17px;font-weight:700;line-height:1.15;">
              ${String(SITE.name || SITE.id).replace(/</g,'&lt;').replace(/>/g,'&gt;')}
            </div>
          </div>
        </div>

        <div style="padding:26px 28px 24px;">
          <label
            for="dgslLoginPassword"
            style="display:block;margin-bottom:8px;font-size:18px;font-weight:700;color:#111;"
          >
            Password
          </label>

          <div style="position:relative;">
            <input
              id="dgslLoginPassword"
              type="password"
              autocomplete="current-password"
              style="width:100%;box-sizing:border-box;height:48px;padding:10px 46px 10px 13px;font-size:17px;border:1px solid #9aa9b8;border-radius:7px;background:#f8fbff;"
            >
            <button type="button" id="dgslLoginPasswordToggle" aria-label="Show password" title="Show password"
              style="position:absolute;right:8px;top:50%;transform:translateY(-50%);width:32px;height:32px;padding:0;border:0;background:transparent;color:#555;cursor:pointer;display:flex;align-items:center;justify-content:center;">
              <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A10.8 10.8 0 0 0 3 12c1.8 3.5 5 5.5 9 5.5 1.4 0 2.7-.3 3.9-.8M14.1 5.1C18.1 5.8 20.8 8.3 22 12c-.7 1.4-1.5 2.5-2.5 3.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
                <circle cx="12" cy="12" r="2.7" fill="none" stroke="currentColor" stroke-width="1.8"/>
              </svg>
            </button>
          </div>

          <div
            id="dgslAuthStatus"
            style="min-height:20px;margin:9px 0 16px;font-size:14px;"
          ></div>

          <div style="display:flex;gap:10px;justify-content:flex-end;">
            <button
              type="button"
              id="dgslLoginCancel"
              class="settings-cancel"
            >
              Cancel
            </button>

            <button
              type="button"
              id="dgslLoginSubmit"
              style="background:#008e39;color:#fff;border-color:#008e39;font-weight:600;"
            >
              Login
            </button>
          </div>
        </div>

      </div>
    `;

    document.body.appendChild(authDialog);

    const sitePasswordInput = authDialog.querySelector('#dgslLoginPassword');
    const sitePasswordToggle = authDialog.querySelector('#dgslLoginPasswordToggle');

    sitePasswordToggle.onclick = () => {
      sitePasswordInput.type = sitePasswordInput.type === 'password' ? 'text' : 'password';
      const visible = sitePasswordInput.type === 'text';

      sitePasswordToggle.innerHTML = visible
        ? '<svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="2.7" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>'
        : '<svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A10.8 10.8 0 0 0 3 12c1.8 3.5 5 5.5 9 5.5 1.4 0 2.7-.3 3.9-.8M14.1 5.1C18.1 5.8 20.8 8.3 22 12c-.7 1.4-1.5 2.5-2.5 3.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

      sitePasswordToggle.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
      sitePasswordToggle.title = visible ? 'Hide password' : 'Show password';
      sitePasswordInput.focus();
    };

    authDialog.querySelector('#dgslLoginCancel').onclick = () => authDialog.close();

    authDialog.querySelector('#dgslLoginSubmit').onclick = async () => {
      const password = authDialog.querySelector('#dgslLoginPassword').value;
      const status = authDialog.querySelector('#dgslAuthStatus');

      if (!password) {
        status.textContent = 'Please enter the site password.';
        return;
      }

      status.textContent = 'Logging in...';

      try {
        const { error } = await supabaseClient.auth.signInWithPassword({
          email: siteAuthEmail(),
          password
        });

        if (error) {
          status.textContent = error.message === 'Invalid login credentials'
            ? 'Incorrect site password.'
            : error.message;
          return;
        }

        status.textContent = '';
        authDialog.querySelector('#dgslLoginPassword').value = '';
        authDialog.close();
      } catch (error) {
        console.error('Site login error:', error);
        status.textContent = error.message || 'Unable to log in.';
      }
    };
  }

  const openingPasswordInput = authDialog.querySelector('#dgslLoginPassword');
  const openingPasswordToggle = authDialog.querySelector('#dgslLoginPasswordToggle');
  if (openingPasswordInput && openingPasswordToggle) {
    openingPasswordInput.type = 'password';
    openingPasswordToggle.innerHTML = '<svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A10.8 10.8 0 0 0 3 12c1.8 3.5 5 5.5 9 5.5 1.4 0 2.7-.3 3.9-.8M14.1 5.1C18.1 5.8 20.8 8.3 22 12c-.7 1.4-1.5 2.5-2.5 3.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    openingPasswordToggle.setAttribute('aria-label', 'Show password');
    openingPasswordToggle.title = 'Show password';
  }

  authDialog.showModal();
}


// ============================================================
// START SUPABASE
// ============================================================

async function loadSupabase() {

  if (!window.supabase) {

    await new Promise((resolve, reject) => {

      const script =
        document.createElement('script');

      script.src =
        'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';

      script.onload = resolve;
      script.onerror = reject;

      document.head.appendChild(script);

    });

  }

  const siteStorageKey = `dgsl-site-register-auth-${requestedSite.toLowerCase()}`;

  supabaseClient =
    window.supabase.createClient(
      SUPABASE_URL,
      SUPABASE_KEY,
      {
        auth: {
          storageKey: siteStorageKey,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false
        }
      }
    );

}


// ============================================================
// ADD LOGO TO HANDOVER FORM
// ============================================================

function addLogoToForm() {

  const formHead =
    form.querySelector('.form-head');

  if (!formHead) {
    return;
  }

  if (
    form.querySelector(
      '#handoverFormLogo'
    )
  ) {
    return;
  }

  const logo =
    document.createElement('img');

  logo.id =
    'handoverFormLogo';

  logo.src =
    LOGO_FILE;

  logo.alt =
    'DGSL Logo';

  logo.style.display =
    'block';

  logo.style.width =
    '220px';

  logo.style.maxWidth =
    '70%';

  logo.style.height =
    'auto';

  logo.style.objectFit =
    'contain';

  logo.style.margin =
    '0 auto 15px auto';

  formHead.parentNode.insertBefore(
    logo,
    formHead
  );

}


// ============================================================
// DATABASE → WEBSITE
// ============================================================

function fromDatabase(x) {

  let photos = [];

// Photos selected during the current New/Edit session.
// This must be kept separately from the file input because mobile
// browsers replace input.files when the camera/gallery is opened again.
let pendingPhotoFiles = [];
let photosToRemove = [];

  try {

    photos =
      x.photos
        ? JSON.parse(x.photos)
        : [];

  } catch {

    photos = [];

  }


  let takeBackChecklist = {};

  try {
    const savedChecklist = x.take_back_checklist;
    if (typeof savedChecklist === 'string') {
      takeBackChecklist = savedChecklist ? JSON.parse(savedChecklist) : {};
    } else if (savedChecklist && typeof savedChecklist === 'object' && !Array.isArray(savedChecklist)) {
      // Supabase returns json/jsonb columns as native objects. Older text
      // columns arrive as JSON strings, so accept both representations.
      takeBackChecklist = savedChecklist;
    }
  } catch {
    takeBackChecklist = {};
  }


  return {

    id:
      x.id,

    site_id:
      SITE.id,

    zone:
      x.zone || '',

    level:
      x.level || '',

    drawing:
      x.drawing || '',

    trade:
      x.trade || '',

    contractor:
      x.contractor || '',

    foreman:
      x.foreman || '',

    description:
      x.description || '',

    status:
      x.status || '',

    handover:
      x.handover || '',

    handoverDate:
      x.handover_date || '',

    createdAt:
      x.created_at || '',

    takeBackDate:
      x.take_back_date || '',
    
    closedDate:
      x.closed_date || '',

    notes:
      x.notes || '',

    contractorSigner:
      x.contractor_signer || '',

    dgslSigner:
      x.dgsl_signer || '',

    contractorSignature:
      x.contractor_signature || '',

    dgslSignature:
      x.dgsl_signature || '',

    photos:
      photos,

    healthSafetyScaffolding:
      x.health_safety_scaffolding || '',

    takeBackCompleteDrawings:
      x.take_back_complete_drawings || '',

    takeBackHousekeeping:
      x.take_back_housekeeping || '',

    takeBackSnagCompleted:
      x.take_back_snag_completed || '',

    firstFixRecordsStatus:
      takeBackChecklist.firstFixRecordsStatus || '',

    firstFixRecordsLocation:
      takeBackChecklist.firstFixRecordsLocation || '',

    takeBackChecklist:
      takeBackChecklist

  };

}


// ============================================================
// WEBSITE → DATABASE
// ============================================================

function toDatabase(x) {

  return {

    id:
      x.id,

    site_id:
      SITE.id,

    zone:
      x.zone || null,

    level:
      x.level || null,

    drawing:
      x.drawing || null,

    trade:
      x.trade || null,

    contractor:
      x.contractor || null,

    foreman:
      x.foreman || null,

    description:
      x.description || null,

    status:
      x.status || null,

    handover:
      x.handover || null,

    handover_date:
      x.handoverDate || null,

    take_back_date:
      x.takeBackDate || null,

    closed_date:
      null,

    notes:
      x.notes || null,

    contractor_signer:
      x.contractorSigner || null,

    dgsl_signer:
      x.dgslSigner || null,

    contractor_signature:
      x.contractorSignature || null,

    dgsl_signature:
      x.dgslSignature || null,

    photos:
      JSON.stringify(
        x.photos || []
      ),

    health_safety_scaffolding:
      x.healthSafetyScaffolding || null,

    take_back_complete_drawings:
      x.takeBackCompleteDrawings || null,

    take_back_housekeeping:
      x.takeBackHousekeeping || null,

    take_back_snag_completed:
      x.takeBackSnagCompleted || null,

    take_back_checklist:
      JSON.stringify(
        x.takeBackChecklist || {}
      )

  };

}


// ============================================================
// LOAD RECORDS
// ============================================================

async function loadRecords() {

  try {

    const {
      data,
      error
    } =
      await supabaseClient
        .from(SITE.handoversTable)
        .select('*')
        .eq('site_id', SITE.id);

    if (error) {
      throw error;
    }

    records =
      (data || [])
        .map(fromDatabase);

    render();

  } catch (error) {

    console.error(
      'Load error:',
      error
    );

    alert(
      'Could not load the handover register.'
    );

  }

}


// ============================================================
// REAL-TIME UPDATES
// ============================================================

let handoversRealtimeChannel = null;

async function setupRealtime() {

  // A desktop browser can keep an existing Supabase channel alive when a
  // page is refreshed/restored from cache. Remove that channel first so we
  // never try to add postgres_changes handlers to an already-subscribed
  // channel.
  if (handoversRealtimeChannel) {
    try {
      await supabaseClient.removeChannel(handoversRealtimeChannel);
    } catch (error) {
      console.warn('Could not remove previous realtime channel:', error);
    }
    handoversRealtimeChannel = null;
  }

  const existing = supabaseClient
    .getChannels()
    .find(channel => channel.topic === 'realtime:handovers-live');

  if (existing) {
    try {
      await supabaseClient.removeChannel(existing);
    } catch (error) {
      console.warn('Could not remove existing realtime channel:', error);
    }
  }

  handoversRealtimeChannel = supabaseClient
    .channel('handovers-live')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: SITE.handoversTable,
        filter: `site_id=eq.${SITE.id}`
      },
      async () => {
        await loadRecords();
      }
    );

  handoversRealtimeChannel.subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      console.log(`Supabase realtime connected: ${SITE.handoversTable} (${SITE.id})`);
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      console.warn('Supabase realtime status:', status);
    }
  });
}


// ============================================================
// HTML ESCAPE
// ============================================================

function formatTableDate(value) {
  if (!value) return '—';

  const text = String(value).slice(0, 10);
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  if (!match) return String(value);

  return `${match[3]}/${match[2]}/${match[1].slice(2)}`;
}


function isHandoverOlderThanOneWeek(value) {
  const text = String(value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;

  const handoverDate = new Date(`${text}T00:00:00`);
  if (Number.isNaN(handoverDate.getTime())) return false;

  const cutoff = new Date();
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() - 7);
  return handoverDate < cutoff;
}


function formatDate(value) {
  if (!value) return '';

  const text = String(value).slice(0, 10);

  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  if (!match) return String(value);

  return `${match[3]}-${match[2]}-${match[1]}`;
}


function isThisWeek(value) {

  if (!value) return false;

  const text = String(value).slice(0, 10);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;

  const date = new Date(`${text}T00:00:00`);

  if (Number.isNaN(date.getTime())) return false;

  const todayDate = new Date();
  todayDate.setHours(0, 0, 0, 0);

  const day = todayDate.getDay();
  const daysFromMonday = (day + 6) % 7;

  const startOfWeek = new Date(todayDate);
  startOfWeek.setDate(todayDate.getDate() - daysFromMonday);

  const endOfWeek = new Date(startOfWeek);
  endOfWeek.setDate(startOfWeek.getDate() + 7);

  return date >= startOfWeek && date < endOfWeek;
}


function updateWeekChange(id, count) {

  const element = $(`#${id}`);

  if (!element) return;

  element.textContent =
    count > 0
      ? `↑ ${count} this week`
      : 'No change';
}


function esc(x = '') {

  return String(x)
    .replace(
      /[&<>"']/g,
      c => ({

        '&':
          '&amp;',

        '<':
          '&lt;',

        '>':
          '&gt;',

        '"':
          '&quot;',

        "'":
          '&#39;'

      }[c])
    );

}


// ============================================================
// RENDER
// ============================================================

function updateSummaryCardSelection() {
  document.querySelectorAll('[data-filter-card]').forEach(card => {
    const selected = (card.dataset.filterCard || 'All') === filter;
    card.classList.toggle('summary-card-selected', selected);
    card.setAttribute('aria-pressed', selected ? 'true' : 'false');
  });

  const labelMap = {
    'All': 'Showing: All Work Permits',
    'Open/On Hold': 'Showing: Open/On Hold',
    'Open Longer Than 1 Week': 'Showing: Open Longer Than 1 Week',
    'Work Permit Open': 'Showing: Open Work Permits',
    'Work Permit Closed': 'Showing: Closed Work Permits',
    'Work Permit on Hold': 'Showing: Work Permits On Hold'
  };
  const label = labelMap[filter] || 'Showing: All Work Permits';

  const indicator = document.getElementById('activeFilterLabel');
  if (indicator) indicator.textContent = label;
}

function render() {

  updateSummaryCardSelection();

  const q =
    $('#search')
      ? $('#search')
          .value
          .toLowerCase()
      : '';

  const filtered =
    records
      .filter(x => {
        let matchesFilter = true;

        if (filter === 'Open/On Hold') {
          matchesFilter =
            x.status === 'Work Permit Open' ||
            x.status === 'Work Permit on Hold';
        } else if (filter === 'Open Longer Than 1 Week') {
          if (x.status !== 'Work Permit Open' || !x.handoverDate) {
            matchesFilter = false;
          } else {
            const handover = new Date(`${x.handoverDate}T00:00:00`);
            const cutoff = new Date();
            cutoff.setHours(0, 0, 0, 0);
            cutoff.setDate(cutoff.getDate() - 7);
            matchesFilter = handover < cutoff;
          }
        } else if (filter !== 'All') {
          matchesFilter = x.status === filter;
        }

        return matchesFilter &&
          Object.values(x)
            .join(' ')
            .toLowerCase()
            .includes(q);
      })
      .sort((a, b) => {
        // The main register is always ordered by Handover Date.
        // The Closed KPI/filter uses Take Back Date, while the On Hold
        // KPI/filter uses Take Back Date when available and Handover Date
        // when there is no Take Back Date.
        const getSortDate = record => {
          if (filter === 'Work Permit Closed') {
            return record.takeBackDate;
          }
          if (filter === 'Work Permit on Hold') {
            return record.takeBackDate || record.handoverDate;
          }
          return record.handoverDate;
        };

        const aDate = String(getSortDate(a) || '');
        const bDate = String(getSortDate(b) || '');

        if (aDate !== bDate) {
          if (!aDate) return 1;
          if (!bDate) return -1;
          return bDate.localeCompare(aDate);
        }

        // There is no separate handover-time field, so for handovers on the
        // same date use the database creation timestamp as the time order.
        const aTime = Date.parse(a.createdAt || '') || 0;
        const bTime = Date.parse(b.createdAt || '') || 0;
        return bTime - aTime;
      });


  $('#total').textContent =
    records.length;


  $('#progress').textContent =
    records.filter(
      x =>
        x.status ===
        'Work Permit Open'
    ).length;


  $('#closed').textContent =
    records.filter(
      x =>
        x.status ===
        'Work Permit Closed'
    ).length;


  $('#hold').textContent =
    records.filter(
      x =>
        x.status ===
        'Work Permit on Hold'
    ).length;


  const thisWeek =
    records.filter(x => isThisWeek(x.handoverDate));

  updateWeekChange('totalWeek', thisWeek.length);

  updateWeekChange(
    'progressWeek',
    thisWeek.filter(
      x => x.status === 'Work Permit Open'
    ).length
  );

  updateWeekChange(
    'closedWeek',
    records.filter(
      x =>
        x.status === 'Work Permit Closed' &&
        isThisWeek(x.takeBackDate)
    ).length
  );

  updateWeekChange(
    'holdWeek',
    records.filter(
      x =>
        x.status === 'Work Permit on Hold' &&
        isThisWeek(x.takeBackDate || x.handoverDate)
    ).length
  );


  rows.innerHTML =
    filtered
      .map(
        x => `

        <tr class="${x.handover === 'COPY' ? 'copied-handover-row ' : ''}${x.status === 'Work Permit Open' && isHandoverOlderThanOneWeek(x.handoverDate) ? 'overdue-open-handover-row ' : ''}${x.status === 'Work Permit Open' ? 'row-status-open' : x.status === 'Work Permit Closed' ? 'row-status-closed' : x.status === 'Work Permit on Hold' ? 'row-status-hold' : ''}" data-row-id="${esc(x.id)}">

          <td>
            <b>
              ${esc(x.zone)}
            </b>
          </td>

          <td>
            ${esc(x.contractor)}
          </td>

          <td>
            ${esc(x.description)}
          </td>

          <td>

  <span
    class="status ${
      x.status === 'Work Permit Open'
        ? 'status-open'
        : x.status === 'Work Permit Closed'
          ? 'status-closed'
          : x.status === 'Work Permit on Hold'
            ? 'status-hold'
            : ''
    }"
  >
    ${esc(x.status)}
  </span>

</td>

          <td class="table-date">
  ${esc(formatTableDate(x.handoverDate))}
</td>

          <td class="table-date">
  ${esc(formatTableDate(x.takeBackDate))}
</td>


${currentUser ? `
          <td>
            <button
              type="button"
              data-edit="${esc(x.id)}"
            >
              Edit
            </button>
          </td>
          ` : ''}

          <td>
            <button
              type="button"
              data-view="${esc(x.id)}"
            >
              View
            </button>
          </td>

        </tr>

        `
      )
      .join('');


  $('#empty')
    .classList
    .toggle(
      'hidden',
      filtered.length > 0
    );


  async function loadPdfJs() {

  if (window.pdfjsLib) {
    return window.pdfjsLib;
  }

  await new Promise(
    (resolve, reject) => {

      const script =
        document.createElement('script');

      script.src =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';

      script.onload =
        resolve;

      script.onerror =
        reject;

      document.head.appendChild(script);

    }
  );

  if (!window.pdfjsLib) {

    throw new Error(
      'PDF viewer library could not be loaded.'
    );

  }

  window.pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

  return window.pdfjsLib;

}


document
    .querySelectorAll(
      '[data-view]'
    )
    .forEach(
      button => {

        button.onclick =
          async function () {

            const id =
              this.getAttribute(
                'data-view'
              );

            const record =
              records.find(
                x => String(x.id) === String(id)
              );

            if (!record) return;

            try {

              open(record, false);

              const blob =
                await generatePdf(true);

              const arrayBuffer =
                await blob.arrayBuffer();

              const pdfjsLib =
                await loadPdfJs();

              const pdf =
                await pdfjsLib.getDocument({
                  data: new Uint8Array(arrayBuffer)
                }).promise;

              const viewer =
                $('#pdfViewer');

              viewer.innerHTML = '';

              for (
                let pageNumber = 1;
                pageNumber <= pdf.numPages;
                pageNumber++
              ) {

                const page =
                  await pdf.getPage(pageNumber);

                const viewport =
                  page.getViewport({
                    scale: 1.25
                  });

                const canvas =
                  document.createElement('canvas');

                const context =
                  canvas.getContext('2d');

                canvas.width =
                  viewport.width;

                canvas.height =
                  viewport.height;

                canvas.style.display =
                  'block';

                canvas.style.width =
                  '100%';

                canvas.style.height =
                  'auto';

                canvas.style.marginBottom =
                  '12px';

                canvas.style.background =
                  '#fff';

                viewer.appendChild(canvas);

                await page.render({
                  canvasContext: context,
                  viewport: viewport
                }).promise;

              }

              const pdfDialog = $('#pdfDialog');
              const pdfInner = pdfDialog.querySelector(':scope > div');

              // Match the handover form window exactly.
              pdfDialog.style.width = 'min(950px, 94vw)';
              pdfDialog.style.maxWidth = '950px';
              pdfDialog.style.height = '82vh';
              pdfDialog.style.maxHeight = '82vh';
              pdfDialog.style.minHeight = '0';
              pdfDialog.style.padding = '0';
              pdfDialog.style.overflow = 'hidden';
              pdfDialog.style.boxSizing = 'border-box';

              if (pdfInner) {
                pdfInner.style.height = '100%';
                pdfInner.style.maxHeight = 'none';
                pdfInner.style.minHeight = '0';
                pdfInner.style.overflow = 'hidden';
                pdfInner.style.boxSizing = 'border-box';
              }

              viewer.style.height = 'auto';
              viewer.style.minHeight = '0';
              viewer.style.overflowY = 'auto';
              viewer.style.overflowX = 'hidden';
              viewer.style.overscrollBehavior = 'contain';
              viewer.style.touchAction = 'pan-y';

              lockPdfDialogBackground();
              document.documentElement.classList.add('pdf-dialog-open');
              pdfDialog.showModal();

            } catch (error) {

              console.error(error);

              unlockPdfDialogBackground();

              alert(
                'Unable to generate the PDF.'
              );

            }

          };

      }
    );

  document
    .querySelectorAll(
      '[data-edit]'
    )
    .forEach(
      button => {

        button.onclick =
          function () {

            const id =
              this.getAttribute(
                'data-edit'
              );

            const record =
              records.find(
                x =>
                  String(x.id) ===
                  String(id)
              );

            if (record && currentUser) {
              open(record);
            }

          };

      }
    );


  // Make the whole handover row clickable.
  // Use event delegation on the table body so this also works
  // reliably after filtering/searching and on mobile browsers.
  rows.onclick =
    function (event) {

      let element = event.target;

      // Do not trigger the row action when an existing button is tapped.
      while (element && element !== rows) {

        if (element.tagName === 'BUTTON' || element.tagName === 'A') {
          return;
        }

        if (element.tagName === 'TR') {

          const id =
            element.getAttribute('data-row-id');

          if (id) {
            showRowActionDialog(id);
          }

          return;
        }

        element = element.parentElement;
      }

    };


}


// ============================================================
// WHOLE-ROW ACTION POPUP
// ============================================================

function lockFormDialogBackground() {
  document.body.classList.add('form-dialog-open');
}

function unlockFormDialogBackground() {
  document.body.classList.remove('form-dialog-open');
}

function lockPdfDialogBackground() {
  document.body.classList.add('pdf-dialog-open');
}

function unlockPdfDialogBackground() {
  document.body.classList.remove('pdf-dialog-open');
}

function showRowActionDialog(id) {

  const record = records.find(x => String(x.id) === String(id));
  if (!record) return;

  let dialog = document.getElementById('rowActionDialog');

  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'rowActionDialog';
    dialog.style.padding = '0';
    dialog.style.border = '0';
    dialog.style.borderRadius = '12px';
    dialog.style.maxWidth = '360px';
    dialog.style.width = 'calc(100% - 32px)';
    dialog.style.height = 'auto';
    dialog.style.minHeight = '0';
    dialog.style.maxHeight = 'none';
    dialog.style.margin = 'auto';
    dialog.style.boxSizing = 'border-box';
    dialog.style.overflow = 'hidden';
    dialog.style.setProperty('position', 'fixed', 'important');
    dialog.style.setProperty('top', '50%', 'important');
    dialog.style.setProperty('left', '50%', 'important');
    dialog.style.setProperty('right', 'auto', 'important');
    dialog.style.setProperty('bottom', 'auto', 'important');
    dialog.style.setProperty('transform', 'translate(-50%, -50%)', 'important');
    document.body.appendChild(dialog);
  }

  dialog.innerHTML = `
    <div style="padding:22px;text-align:center;box-sizing:border-box;">
      <div style="font-size:18px;font-weight:700;padding:6px 0 18px;">What would you like to do?</div>
      <div style="display:flex;gap:10px;justify-content:center;align-items:center;flex-wrap:wrap;">
        ${currentUser ? '<button type="button" id="rowActionEdit">Edit</button>' : ''}
        <button type="button" id="rowActionView">View PDF</button>
        <button type="button" id="rowActionMore">More</button>
      </div>
      <div style="margin-top:18px;">
        <button type="button" id="rowActionCancel">Cancel</button>
      </div>
    </div>
  `;

  const close = () => dialog.close();
  document.getElementById('rowActionCancel').onclick = close;

  const editButton = document.getElementById('rowActionEdit');
  if (editButton) {
    editButton.onclick = () => {
      if (!currentUser) return close();
      close();
      setTimeout(() => open(record), 0);
    };
  }

  document.getElementById('rowActionView').onclick = () => {
    close();
    setTimeout(() => {
      const viewButtons = document.querySelectorAll('[data-view]');
      for (const button of viewButtons) {
        if (String(button.getAttribute('data-view')) === String(id)) {
          button.click();
          break;
        }
      }
    }, 0);
  };

  const moreButton = document.getElementById('rowActionMore');
  if (moreButton) {
    moreButton.onclick = () => {
      close();
      setTimeout(() => showRowMoreDialog(record), 0);
    };
  }

  if (!dialog.open) dialog.showModal();
}

function showRowMoreDialog(record) {

  let dialog = document.getElementById('rowMoreDialog');

  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'rowMoreDialog';
    dialog.style.padding = '0';
    dialog.style.border = '0';
    dialog.style.borderRadius = '12px';
    dialog.style.width = 'min(360px, calc(100vw - 32px))';
    dialog.style.maxWidth = '360px';
    dialog.style.boxSizing = 'border-box';
    dialog.style.margin = 'auto';
    dialog.style.overflow = 'hidden';
    document.body.appendChild(dialog);
  }

  dialog.innerHTML = `
    <div style="padding:22px;text-align:center;box-sizing:border-box;">
      <div style="position:relative;min-height:38px;margin-bottom:12px;">
        <div style="font-size:18px;font-weight:700;padding:6px 58px 6px 58px;">More options</div>
      </div>
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
        ${currentUser ? '<button type="button" id="rowMoreCopy">Copy</button>' : '<button type="button" id="rowMoreDownload">Download PDF</button>'}
        <button type="button" id="rowMoreShare">Share</button>
        ${currentUser ? '<button type="button" id="rowMoreDelete">Delete</button>' : ''}
      </div>
      <div style="margin-top:18px;">
        <button type="button" id="rowMoreCancel">Cancel</button>
      </div>
    </div>
  `;

  dialog.querySelector('#rowMoreCancel').onclick = () => dialog.close();

  const moreDownloadButton = dialog.querySelector('#rowMoreDownload');
  if (moreDownloadButton) {
    moreDownloadButton.onclick = async () => {
      dialog.close();
      try {
        open(record, false);
        await generatePdf(false);
      } catch (error) {
        console.error('PDF download error:', error);
        alert('Unable to download the PDF.');
      }
    };
  }

  const moreCopyButton = dialog.querySelector('#rowMoreCopy');
  if (moreCopyButton) {
    moreCopyButton.onclick = () => {
      dialog.close();
      setTimeout(() => showCopyConfirmDialog(record), 0);
    };
  }

  dialog.querySelector('#rowMoreShare').onclick = () => {
    dialog.close();
    setTimeout(() => sharePdfToDevice(record), 0);
  };

  const moreDeleteButton = dialog.querySelector('#rowMoreDelete');
  if (moreDeleteButton) {
    moreDeleteButton.onclick = async () => {
      if (!confirm('Delete this handover record?')) return;
      dialog.close();
      try {
        if (Array.isArray(record.photos)) {
          for (const url of record.photos) {
            await deletePhoto(url);
          }
        }
        const { error } = await supabaseClient
          .from(SITE.handoversTable)
          .delete()
          .eq('id', record.id)
          .eq('site_id', SITE.id);
        if (error) throw error;
        if (editing?.id === record.id) editing = null;
        await loadRecords();
      } catch (error) {
        console.error('Delete handover error:', error);
        alert('Unable to delete the handover.');
      }
    };
  }

  if (!dialog.open) dialog.showModal();
}

async function buildSharePdf(record) {
  open(record, false);
  const blob = await generatePdf(true);
  if (!(blob instanceof Blob)) throw new Error('The PDF could not be created.');
  return blob;
}

function shareFileName(record) {
  const safeZone = String(record.zone || 'Handover').replace(/[^a-z0-9-_ ]/gi, '').replace(/\s+/g, '-');
  return `DGSL-${safeZone || 'Handover'}-Handover-${today()}.pdf`;
}

async function sharePdfToDevice(record) {
  try {
    const blob = await buildSharePdf(record);
    const buffer = await blob.arrayBuffer();
    const file = new File([buffer], shareFileName(record), {
      type: 'application/pdf',
      lastModified: Date.now()
    });

    // iPhone/iPad Web Share is more reliable when the PDF is rebuilt as a
    // File from an ArrayBuffer and the share payload contains files only.
    const canShareFile =
      navigator.share &&
      (!navigator.canShare || navigator.canShare({ files: [file] }));

    if (canShareFile) {
      await navigator.share({ files: [file] });
      return;
    }

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    alert('The PDF has been downloaded. You can now share it using your preferred app.');
  } catch (error) {
    if (error?.name === 'AbortError') return;
    console.error('Share PDF error:', error);
    alert('Unable to share the PDF.');
  }
}

// ============================================================
// CHECKLIST
// ============================================================

const COMMON_COMPOUND_WORD_PARTS = new Set(`
under floor over head fire stop stopping proof proving water tight weather board plaster dry lining line block brick ground roof wall ceiling concrete screed
insulation electrical mechanical heating cooling ventilation pipework ductwork drainage carpentry joinery flooring tiling painting decorating render rendering
seal sealing silicone mastic fireproof waterproof damp proofing cavity tray traywork steel metal timber door window frame framework skirting architrave
kitchen bathroom bedroom staircase handrail balustrade cable containment containmentwork cabletray cabletraywork
air conditioning conditioningwork underlay groundwork earthwork first second fix back fill
`.trim().toLowerCase().split(/\s+/));

function splitCamelAndSeparators(value) {
  return String(value || '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[\-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function possibleCompoundSplits(word) {
  const clean = String(word || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (clean.length < 5) return [];
  const results = [];
  for (let i = 2; i <= clean.length - 2; i++) {
    const left = clean.slice(0, i);
    const right = clean.slice(i);
    if (COMMON_COMPOUND_WORD_PARTS.has(left) && COMMON_COMPOUND_WORD_PARTS.has(right)) {
      results.push(`${left} ${right}`);
    }
  }
  return results;
}

const KEYWORD_NUMBER_WORDS={
  '1st':['first','1','one'],'first':['1st','1','one'],'1':['1st','first','one'],'one':['1','1st','first'],
  '2nd':['second','2','two'],'second':['2nd','2','two'],'2':['2nd','second','two'],'two':['2','2nd','second'],
  '3rd':['third','3','three'],'third':['3rd','3','three'],'3':['3rd','third','three'],'three':['3','3rd','third'],
  '4th':['fourth','4','four'],'fourth':['4th','4','four'],'4':['4th','fourth','four'],'four':['4','4th','fourth'],
  '5th':['fifth','5','five'],'fifth':['5th','5','five'],'5':['5th','fifth','five'],'five':['5','5th','fifth'],
  '6th':['sixth','6','six'],'sixth':['6th','6','six'],'6':['6th','sixth','six'],'six':['6','6th','sixth'],
  '7th':['seventh','7','seven'],'seventh':['7th','7','seven'],'7':['7th','seventh','seven'],'seven':['7','7th','seventh'],
  '8th':['eighth','8','eight'],'eighth':['8th','8','eight'],'8':['8th','eighth','eight'],'eight':['8','8th','eighth'],
  '9th':['ninth','9','nine'],'ninth':['9th','9','nine'],'9':['9th','ninth','nine'],'nine':['9','9th','ninth'],
  '10th':['tenth','10','ten'],'tenth':['10th','10','ten'],'10':['10th','tenth','ten'],'ten':['10','10th','tenth'],
  '11th':['eleventh','11','eleven'],'eleventh':['11th','11','eleven'],'11':['11th','eleventh','eleven'],'eleven':['11','11th','eleventh'],
  '12th':['twelfth','12','twelve'],'twelfth':['12th','12','twelve'],'12':['12th','twelfth','twelve'],'twelve':['12','12th','twelfth'],
  '13th':['thirteenth','13','thirteen'],'thirteenth':['13th','13','thirteen'],'13':['13th','thirteenth','thirteen'],'thirteen':['13','13th','thirteenth'],
  '14th':['fourteenth','14','fourteen'],'fourteenth':['14th','14','fourteen'],'14':['14th','fourteenth','fourteen'],'fourteen':['14','14th','fourteenth'],
  '15th':['fifteenth','15','fifteen'],'fifteenth':['15th','15','fifteen'],'15':['15th','fifteenth','fifteen'],'fifteen':['15','15th','fifteenth'],
  '16th':['sixteenth','16','sixteen'],'sixteenth':['16th','16','sixteen'],'16':['16th','sixteenth','sixteen'],'sixteen':['16','16th','sixteenth'],
  '17th':['seventeenth','17','seventeen'],'seventeenth':['17th','17','seventeen'],'17':['17th','seventeenth','seventeen'],'seventeen':['17','17th','seventeenth'],
  '18th':['eighteenth','18','eighteen'],'eighteenth':['18th','18','eighteen'],'18':['18th','eighteenth','eighteen'],'eighteen':['18','18th','eighteenth'],
  '19th':['nineteenth','19','nineteen'],'nineteenth':['19th','19','nineteen'],'19':['19th','nineteenth','nineteen'],'nineteen':['19','19th','nineteenth'],
  '20th':['twentieth','20','twenty'],'twentieth':['20th','20','twenty'],'20':['20th','twentieth','twenty'],'twenty':['20','20th','twentieth']
};

function generateFirstFixVariants(value){
  const raw=String(value||'').trim();
  if(!raw)return [];
  const words=splitCamelAndSeparators(raw).toLowerCase().split(' ').filter(Boolean);
  const variants=new Set();
  const add=value=>{const text=String(value||'').trim();if(text)variants.add(text);};
  const addSequence=parts=>{
    if(!parts.length)return;
    const lower=parts.map(word=>word.toLowerCase());
    const title=lower.map(word=>word.charAt(0).toUpperCase()+word.slice(1));
    const sentence=lower.map((word,index)=>index===0?word.charAt(0).toUpperCase()+word.slice(1):word);
    const upper=lower.map(word=>word.toUpperCase());
    const cases=[lower,title,sentence,upper];
    for(const separator of [' ','-','_',''])for(const casing of cases)add(casing.join(separator));
  };
  add(raw);
  const options=words.map(word=>[...new Set([word,...(KEYWORD_NUMBER_WORDS[word]||[]),...possibleCompoundSplits(word)])]);
  let visited=0;
  function combine(index,current){
    if(visited>=512)return;
    if(index>=options.length){visited++;addSequence(current.join(' ').split(' ').filter(Boolean));return;}
    options[index].forEach(option=>combine(index+1,current.concat(option.split(' '))));
  }
  if(words.length)combine(0,[]);
  return [...variants].filter(variant=>variant.toLowerCase()!==raw.toLowerCase());
}


function findFirstFixKeywordMatch(value) {
  const text = String(value || '');
  if (!text.trim()) return null;

  const lowerText = text.toLocaleLowerCase();
  const matches = [];

  FIRST_FIX_KEYWORDS.forEach(keyword => {
    const cleanKeyword = String(keyword || '').trim();
    if (!cleanKeyword) return;
    const variants = FIRST_FIX_GENERATE_VARIANTS
      ? [cleanKeyword, ...generateFirstFixVariants(cleanKeyword)]
      : [cleanKeyword];
    if (variants.some(variant => {
      const term = String(variant || '').trim().toLocaleLowerCase();
      return term && lowerText.includes(term);
    })) {
      matches.push(cleanKeyword);
    }
  });

  if (!matches.length) return null;

  // If more than one configured keyword matches, use the longest one.
  // This prevents a generic keyword such as "heating" from overriding a
  // more specific title keyword such as "underfloor heating".
  matches.sort((a, b) => b.length - a.length);
  return matches[0];
}

function isFirstFixWorkDescription(value) {
  const text = String(value || '');
  if (!text.trim()) return false;

  const builtInMatch = /(?:\b1\s*st\b|\bfirst\b)[\s\u00a0\-\u2010\u2011\u2012\u2013\u2014_\/\\.,:;()]*fix\b/i.test(text);
  if (builtInMatch) return true;

  return Boolean(findFirstFixKeywordMatch(text));
}

function getFirstFixTitleForDescription(value) {
  const matchedKeyword = findFirstFixKeywordMatch(value);
  if (!matchedKeyword) return 'First-Fix';

  const useCustomTitle = FIRST_FIX_TITLE_KEYWORDS.some(keyword =>
    String(keyword || '').trim().toLocaleLowerCase() === matchedKeyword.toLocaleLowerCase()
  );

  return useCustomTitle ? matchedKeyword : 'First-Fix';
}

const CONDITIONAL_ANSWER_OPTIONS = {
  yes_no: ['To be completed', 'Yes', 'No', 'N/A'],
  yes_no_other: ['To be completed', 'Yes', 'No', 'N/A', 'Other'],
  ok_bad: ['OK', 'Bad', 'N/A', 'Other'],
  good_bad: ['Good', 'Bad', 'N/A', 'Other'],
  complete_outstanding: ['Complete', 'Outstanding', 'N/A', 'Other'],
  takeback_complete: ['To be completed', 'Yes', 'No', 'N/A', 'Other'],
  takeback_housekeeping: ['To be completed', 'Good', 'Bad', '80%', '90%', 'N/A', 'Other'],
  takeback_snag: ['To be completed', 'Complete', 'Final snag to be done', 'N/A', 'Other'],
  firstfix_status: ['To be completed', 'Yes', 'No', 'Outstanding', 'Other'],
  work_permit_status: ['Work Permit Open', 'Work Permit on Hold', 'Work Permit Closed', 'Other']
};

function normaliseConditionalFields(value) {
  const parsed = Array.isArray(value) ? value : DEFAULT_CONDITIONAL_FIELDS;
  const validPlacements = new Set([
    'handover_after_contractor', 'handover_after_drawing', 'handover_after_zone',
    'handover_after_safety_documents', 'handover_after_housekeeping', 'handover_after_materials',
    'handover_after_health_safety', 'handover_after_description', 'handover_after_handover_date',
    'handover_after_checklist', 'takeback_after_complete_drawings', 'takeback_after_date',
    'takeback_after_housekeeping', 'takeback_after_snag', 'takeback_after_first_fix'
  ]);
  return parsed.map((field, index) => {
    const kind = field?.kind === 'first_fix' || field?.id === 'builtin_first_fix' ? 'first_fix' : 'custom';
    const legacyPlacements = Array.isArray(field?.sections)
      ? field.sections.map(section => section === 'handover' ? 'handover_after_description' : section === 'takeback' ? 'takeback_after_snag' : '')
      : [];
    const placements = [...new Set((Array.isArray(field?.placements) ? field.placements : legacyPlacements).filter(placement => validPlacements.has(placement)))];
    const keywords = Array.isArray(field?.keywords) ? field.keywords.map(item => String(item || '').trim()).filter(Boolean) : [];
    return {
      id: String(field?.id || (kind === 'first_fix' ? 'builtin_first_fix' : `conditional_field_${index + 1}`)),
      kind,
      label: String(field?.label || (kind === 'first_fix' ? 'First-Fix records fields' : '')).trim(),
      type: kind === 'first_fix' ? 'first_fix' : ([...Object.keys(CONDITIONAL_ANSWER_OPTIONS), 'custom_select', 'text', 'notes'].includes(field?.type) ? field.type : 'yes_no'),
      keywords,
      placements,
      generateVariants: true,
      titleKeywords: Array.isArray(field?.titleKeywords) ? field.titleKeywords.map(item => String(item || '').trim()).filter(Boolean) : [],
      customOptions: Array.isArray(field?.customOptions) ? field.customOptions.map(item => String(item || '').trim()).filter(Boolean) : [],
      includeOther: field?.includeOther !== false
    };
  }).filter(field => field.label && (field.kind === 'first_fix' || field.placements.length));
}

function conditionalFieldMatches(field, description) {
  const text = String(description || '').toLocaleLowerCase();
  return field.kind !== 'first_fix' && text && field.keywords.some(keyword => {
    const clean = String(keyword || '').trim();
    if (!clean) return false;
    const variants = field.generateVariants ? [clean, ...generateFirstFixVariants(clean)] : [clean];
    return variants.some(variant => {
      const term = String(variant || '').trim().toLocaleLowerCase();
      return term && text.includes(term);
    });
  });
}

function readConditionalFieldAnswersFromForm() {
  document.querySelectorAll('[data-conditional-field-id]').forEach(control => {
    const { conditionalFieldId: id, conditionalFieldSection: section } = control.dataset;
    if (!conditionalFieldAnswersDraft[id]) conditionalFieldAnswersDraft[id] = {};
    if (control.tagName === 'SELECT' && control.value === 'Other') {
      const otherInput = control.closest('.conditional-field-label')?.querySelector('[data-conditional-other-id]');
      conditionalFieldAnswersDraft[id][section] = { value: 'Other', other: otherInput?.value || '' };
    } else {
      conditionalFieldAnswersDraft[id][section] = control.value || '';
    }
  });
}

function renderConditionalFields(container, placement, description) {
  const section = placement.startsWith('handover_') ? 'handover' : 'takeback';
  const matches = CONDITIONAL_FIELDS.filter(field => field.kind !== 'first_fix' && field.placements.includes(placement) && conditionalFieldMatches(field, description));
  container.replaceChildren();
  container.classList.toggle('hidden', !matches.length);

  matches.forEach(field => {
    const label = document.createElement('label');
    label.className = 'conditional-field-label';
    label.textContent = field.label;
    const savedAnswer = conditionalFieldAnswersDraft[field.id]?.[section] || '';
    const answer = typeof savedAnswer === 'object' ? savedAnswer.value || '' : savedAnswer;
    const otherAnswer = typeof savedAnswer === 'object' ? savedAnswer.other || '' : '';
    let control;
    const answerOptions = field.type === 'custom_select'
      ? [...field.customOptions, ...(field.includeOther && !field.customOptions.some(option => option.toLowerCase() === 'other') ? ['Other'] : [])]
      : CONDITIONAL_ANSWER_OPTIONS[field.type];
    if (answerOptions) {
      control = document.createElement('select');
      answerOptions.forEach(value => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = value;
        control.appendChild(option);
      });
      if (answer && answerOptions.includes(answer)) control.value = answer;
      else control.selectedIndex = 0;
    } else if (field.type === 'notes') {
      control = document.createElement('textarea');
      control.rows = 3;
      control.placeholder = 'Enter details';
    } else {
      control = document.createElement('input');
      control.type = 'text';
      control.placeholder = 'Enter details';
    }
    control.dataset.conditionalFieldId = field.id;
    control.dataset.conditionalFieldSection = section;
    if (control.tagName !== 'SELECT') control.value = answer;
    control.addEventListener('input', readConditionalFieldAnswersFromForm);
    control.addEventListener('change', () => {
      if (control.tagName === 'SELECT') {
        const otherInput = label.querySelector('[data-conditional-other-id]');
        if (otherInput) otherInput.classList.toggle('hidden', control.value !== 'Other');
      }
      readConditionalFieldAnswersFromForm();
    });
    label.appendChild(control);
    if (control.tagName === 'SELECT' && answerOptions.includes('Other')) {
      const otherInput = document.createElement('input');
      otherInput.type = 'text';
      otherInput.placeholder = 'Enter your own answer';
      otherInput.dataset.conditionalOtherId = field.id;
      otherInput.value = otherAnswer;
      otherInput.classList.toggle('hidden', control.value !== 'Other');
      otherInput.addEventListener('input', readConditionalFieldAnswersFromForm);
      label.appendChild(otherInput);
    }
    container.appendChild(label);
  });
}

function updateConditionalFieldsVisibility() {
  readConditionalFieldAnswersFromForm();
  const description = form.elements.description?.value || '';
  document.querySelectorAll('.conditional-fields-container').forEach(container => {
    const placement = container.id.replace('conditionalFields-', '');
    renderConditionalFields(container, placement, description);
  });
}

function getConditionalFieldAnswers() {
  readConditionalFieldAnswersFromForm();
  return conditionalFieldAnswersDraft;
}

function getConditionalFieldPdfEntries(description, answers, section) {
  const saved = answers && typeof answers === 'object' ? answers : {};
  return CONDITIONAL_FIELDS
    .filter(field => field.kind !== 'first_fix' && field.placements.some(placement => placement.startsWith(`${section}_`)) && conditionalFieldMatches(field, description))
    .map(field => {
      const answer = saved[field.id]?.[section];
      const answerText = answer && typeof answer === 'object'
        ? (answer.value === 'Other' && answer.other ? `Other: ${answer.other}` : answer.value || '')
        : String(answer || '');
      return {
      label: field.label,
      value: answerText.trim() || 'To be completed',
      placement: field.placements.find(placement => placement.startsWith(`${section}_`))
      };
    });
}

function updateFirstFixFieldsVisibility() {

  const fields =
    document.getElementById('firstFixFields');

  const description =
    form.elements.description?.value || '';

  if (!fields) {
    return;
  }

  const firstFixVisible = isFirstFixWorkDescription(description);

  fields.classList.toggle(
    'hidden',
    !firstFixVisible
  );

  const title = getFirstFixTitleForDescription(description);
  const statusTitle = `Video/photographic records of ${title} complete and submitted`;
  const locationTitle = `${title} Records: Location/Recipient`;

  const statusLabel = document.getElementById('firstFixRecordsStatusLabel');
  const locationLabel = document.getElementById('firstFixRecordsLocationLabel');
  if (statusLabel) statusLabel.textContent = statusTitle;
  if (locationLabel) locationLabel.textContent = locationTitle;

  // LIVE index.html keeps these labels as normal text nodes. Update those
  // text nodes as well so no index.html change is required for this feature.
  const statusControl = form.elements.firstFixRecordsStatus;
  const locationControl = form.elements.firstFixRecordsLocation;
  const statusParent = statusControl?.closest('label');
  const locationParent = locationControl?.closest('label');

  const replaceLabelText = (label, text) => {
    if (!label) return;
    for (const node of label.childNodes) {
      if (node.nodeType === Node.TEXT_NODE && node.nodeValue.trim()) {
        node.nodeValue = `\n\n    ${text}\n\n    `;
        return;
      }
    }
  };

  replaceLabelText(statusParent, statusTitle);
  replaceLabelText(locationParent, locationTitle);

  // On computer/tablet, keep the two field boxes aligned while keeping both
  // title lines aligned at the top. The offset is based on the actual rendered
  // title heights, so it changes automatically if the keyword wraps.
  const ensureTitleSpan = (label, text) => {
    if (!label) return null;
    let span = label.querySelector('.first-fix-field-title');
    if (!span) {
      span = document.createElement('span');
      span.className = 'first-fix-field-title';
      const textNodes = [...label.childNodes].filter(
        node => node.nodeType === Node.TEXT_NODE && node.nodeValue.trim()
      );
      if (textNodes.length) {
        textNodes[0].replaceWith(span);
      } else {
        label.insertBefore(span, label.firstChild);
      }
    }
    span.textContent = text;
    return span;
  };

  const statusTitleElement = ensureTitleSpan(statusParent, statusTitle);
  const locationTitleElement = ensureTitleSpan(locationParent, locationTitle);

  const alignFirstFixFields = () => {
    if (!statusParent || !locationParent || !statusTitleElement || !locationTitleElement) return;
    if (window.matchMedia('(max-width: 700px)').matches) {
      locationParent.style.paddingTop = '0px';
      return;
    }
    const offset = Math.max(
      0,
      statusTitleElement.getBoundingClientRect().height -
      locationTitleElement.getBoundingClientRect().height
    );
    locationParent.style.paddingTop = `${offset}px`;
  };

  requestAnimationFrame(alignFirstFixFields);

  updateConditionalFieldsVisibility();

}

window.addEventListener('resize', () => {
  const fields = document.getElementById('firstFixFields');
  const labels = fields?.querySelectorAll(':scope > label');
  if (!labels || labels.length < 2) return;
  if (window.matchMedia('(max-width: 700px)').matches) {
    labels[1].style.paddingTop = '0px';
    return;
  }
  const leftTitle = labels[0].querySelector('.first-fix-field-title');
  const rightTitle = labels[1].querySelector('.first-fix-field-title');
  if (!leftTitle || !rightTitle) return;
  labels[1].style.paddingTop = `${Math.max(0, leftTitle.getBoundingClientRect().height - rightTitle.getBoundingClientRect().height)}px`;
});

function getTakeBackChecklist() {

  const result = {};

  result.handoverNotes =
    form.elements.handoverNotes?.value || '';
  result.conditionalFieldAnswers = getConditionalFieldAnswers();

  document
    .querySelectorAll(
      '.takeback-check'
    )
    .forEach(
      checkbox => {

        const item =
          checkbox.dataset.item;

        const answer =
          checkbox.dataset.answer;

        if (!result[item]) {
          result[item] = '';
        }

        if (checkbox.checked) {
          result[item] = answer;
        }

      }
    );

  if (isFirstFixWorkDescription(form.elements.description?.value || '')) {

    result.firstFixRecordsStatus =
      form.elements.firstFixRecordsStatus?.value === 'Other'
        ? form.elements.firstFixRecordsStatusOther?.value || ''
        : form.elements.firstFixRecordsStatus?.value || '';

    result.firstFixRecordsLocation =
      form.elements.firstFixRecordsLocation?.value || '';

  }

  return result;

}


// ============================================================
// RESTORE CHECKLIST
// ============================================================

function restoreTakeBackChecklist(
  checklist
) {

  document
    .querySelectorAll(
      '.takeback-check'
    )
    .forEach(
      checkbox => {

        const item =
          checkbox.dataset.item;

        const answer =
          checkbox.dataset.answer;


        if (
          checklist &&
          checklist[item]
        ) {

          checkbox.checked =
            checklist[item] === answer;

        } else {

          checkbox.checked =
            answer === 'yes';

        }

      }
    );

}


// ============================================================
// CHECKLIST YES / NO BEHAVIOUR
// ============================================================

document
  .querySelectorAll(
    '.takeback-check'
  )
  .forEach(
    checkbox => {

      checkbox.addEventListener(
        'change',
        function () {

          const item =
            this.dataset.item;

          const answer =
            this.dataset.answer;


          if (
            this.checked &&
            answer === 'no'
          ) {

            document
              .querySelectorAll(
                `.takeback-check[data-item="${item}"]`
              )
              .forEach(
                other => {

                  if (
                    other.dataset.answer ===
                    'yes'
                  ) {

                    other.checked =
                      false;

                  }

                }
              );

          }


          if (
            this.checked &&
            answer === 'yes'
          ) {

            document
              .querySelectorAll(
                `.takeback-check[data-item="${item}"]`
              )
              .forEach(
                other => {

                  if (
                    other.dataset.answer ===
                    'no'
                  ) {

                    other.checked =
                      false;

                  }

                }
              );

          }

        }
      );

    }
  );

// ============================================================
// OTHER DROPDOWN BEHAVIOUR
// ============================================================

function setupOtherDropdown(
  selectName,
  otherId
) {

  const select =
    form.elements[selectName];

  const other =
    document.getElementById(otherId);

  if (!select || !other) {
    return;
  }

  // Create a container around the dropdown and Other box
  const wrapper =
    document.createElement('div');

  wrapper.style.position =
    'relative';

  wrapper.style.width =
    '100%';

  // Put both controls inside the wrapper
  select.parentNode.insertBefore(
    wrapper,
    select
  );

  wrapper.appendChild(select);
  wrapper.appendChild(other);

  // Normal dropdown fills the whole field
  select.style.width =
    '100%';

  select.style.boxSizing =
    'border-box';

  // Other box starts hidden
  other.style.display =
    'none';

  other.disabled =
    true;

  select.addEventListener(
    'change',
    function () {

      if (this.value === 'Other') {

        // Keep the original dropdown visible,
        // including its original arrow.

        other.style.display =
          '';

        other.disabled =
          false;

        // Put the text box over the dropdown,
        // leaving the arrow area visible.
        other.style.position =
          'absolute';

        other.style.left =
          '0';

        other.style.top =
          '6px';

        other.style.width =
          'calc(100% - 45px)';

        other.style.height =
          'calc(100% - 6px)';

        other.style.boxSizing =
          'border-box';

        other.style.margin =
          '0';

        other.style.zIndex =
          '2';

        other.focus();

      } else {

        // A normal option was selected.
        other.style.display =
          'none';

        other.disabled =
          true;

        other.value =
          '';

        other.style.position =
          '';

        other.style.width =
          '';

        other.style.height =
          '';

        other.style.zIndex =
          '';
      }

    }
  );

}


setupOtherDropdown(
  'level',
  'levelOther'
);

setupOtherDropdown(
  'trade',
  'tradeOther'
);

setupOtherDropdown(
  'foreman',
  'foremanOther'
);

setupOtherDropdown(
  'healthSafetyScaffolding',
  'healthSafetyScaffoldingOther'
);

setupOtherDropdown(
  'status',
  'statusOther'
);

setupOtherDropdown(
  'takeBackCompleteDrawings',
  'takeBackCompleteDrawingsOther'
);

setupOtherDropdown(
  'takeBackHousekeeping',
  'takeBackHousekeepingOther'
);

setupOtherDropdown(
  'takeBackSnagCompleted',
  'takeBackSnagCompletedOther'
);

function setupFirstFixStatusOther() {
  const select = form.elements.firstFixRecordsStatus;
  const other = document.getElementById('firstFixRecordsStatusOther');
  if (!select || !other) return;

  const wrapper = document.createElement('div');
  wrapper.style.position = 'relative';
  wrapper.style.width = '100%';

  select.parentNode.insertBefore(wrapper, select);
  wrapper.appendChild(select);
  wrapper.appendChild(other);

  select.style.width = '100%';
  select.style.boxSizing = 'border-box';

  other.style.display = 'none';
  other.disabled = true;

  const sync = () => {
    if (select.value === 'Other') {
      // Keep the dropdown and its arrow available so the user can change their mind.
      other.style.display = '';
      other.disabled = false;
      other.style.position = 'absolute';
      other.style.left = '0';
      other.style.top = '6px';
      other.style.width = 'calc(100% - 45px)';
      other.style.height = 'calc(100% - 6px)';
      other.style.boxSizing = 'border-box';
      other.style.margin = '0';
      other.style.zIndex = '2';
      other.focus();
    } else {
      other.style.display = 'none';
      other.disabled = true;
      other.value = '';
      other.style.position = '';
      other.style.width = '';
      other.style.height = '';
      other.style.zIndex = '';
    }
  };

  select.addEventListener('change', sync);
  sync();
}

setupFirstFixStatusOther();

if (form.elements.description) {
  form.elements.description.addEventListener(
    'input',
    () => {
      updateFirstFixFieldsVisibility();
      updateConditionalFieldsVisibility();
    }
  );
}

// Automatically close the work permit when the DGSL representative
// field is filled in. The status dropdown remains editable afterwards.
const dgslRepresentativeField = form.elements.dgslSigner;
const statusField = form.elements.status;

if (dgslRepresentativeField && statusField) {
  dgslRepresentativeField.addEventListener('input', () => {
    if (dgslRepresentativeField.value.trim()) {
      statusField.value = 'Work Permit Closed';
      statusField.dispatchEvent(new Event('change'));
    }
  });
}

// ============================================================
// OPEN FORM
// ============================================================

function open(x, showDialog = true) {

  editing =
    x || null;


  $('#formTitle')
    .textContent =
      x
        ? 'Edit handover'
        : 'New handover';


  $('#delete')
    .classList
    .toggle(
      'hidden',
      !x
    );


  form.reset();
  conditionalFieldAnswersDraft = {};

  // Remove controls rendered for the previous handover before loading the
  // saved answers for this one. Otherwise updateConditionalFieldsVisibility()
  // can read the previous dropdown values and overwrite the answers being
  // restored from this record.
  document.querySelectorAll('.conditional-fields-container').forEach(container => {
    container.replaceChildren();
    container.classList.add('hidden');
  });

  const updateHandoverWrap = $('#updateHandoverWrap');
  if (updateHandoverWrap) {
    updateHandoverWrap.hidden = !x;
  }

// Reset all dropdowns to their normal state
document.querySelectorAll('select').forEach(
  select => {
    select.style.display = '';
  }
);

// Hide all Other text boxes
document.querySelectorAll(
  'input[id$="Other"]'
).forEach(
  input => {
    input.style.display = 'none';
    input.disabled = true;
    input.value = '';
  }
);

// Hide all Change buttons
document.querySelectorAll(
  'button[id$="OtherChange"]'
).forEach(
  button => {
    button.style.display = 'none';
  }
);

clearSignature(
  $('#contractorSignature')
);


  clearSignature(
    $('#dgslSignature')
  );


  $('#photoPreview')
    .innerHTML =
      '';

  // Start a fresh pending-photo list for this New/Edit session.
  pendingPhotoFiles = [];
  photosToRemove = [];


  restoreTakeBackChecklist(
    {}
  );


  const values =
    x || {

      handoverDate:
        today(),

      status:
        'Work Permit Open'

    };


  for (
    const [key, value]
    of Object.entries(values)
  ) {

    const element =
      form.elements[key];


    if (!element) {
      continue;
    }


    if (
      element.type ===
      'file'
    ) {

      continue;

    }


    if (
      key === 'photos'
    ) {

      continue;

    }


    if (
      key ===
      'takeBackChecklist'
    ) {

      continue;

    }


    if (
  element.tagName === 'SELECT' &&
  element.value !== value
) {

  const otherField =
    document.getElementById(
      element.name + 'Other'
    );

  const optionExists =
    Array.from(element.options)
      .some(
        option =>
          option.value === value
      );

  if (optionExists) {

    element.value =
      value || '';

    if (otherField) {

      otherField.style.display =
        'none';

      otherField.disabled =
        true;

      otherField.value =
        '';
    }

  } else {

    element.value =
      'Other';

    if (otherField) {

// Keep the original dropdown visible
// so its arrow remains available.
element.style.display =
  '';

otherField.style.display =
  '';

      otherField.disabled =
        false;

      otherField.value =
        value || '';

    }

  }

} else {

  element.value =
    value || '';

}

  }


  conditionalFieldAnswersDraft = x?.takeBackChecklist?.conditionalFieldAnswers && typeof x.takeBackChecklist.conditionalFieldAnswers === 'object'
    ? JSON.parse(JSON.stringify(x.takeBackChecklist.conditionalFieldAnswers))
    : {};
  updateFirstFixFieldsVisibility();
  updateConditionalFieldsVisibility();


  if (x) {

    const checklist =
      x.takeBackChecklist || {};

    if (form.elements.firstFixRecordsStatus) {
      const savedFirstFixStatus = checklist.firstFixRecordsStatus || 'To be completed';
      const standardFirstFixStatuses = ['To be completed', 'Yes', 'No', 'Outstanding', 'Other'];
      if (standardFirstFixStatuses.includes(savedFirstFixStatus)) {
        form.elements.firstFixRecordsStatus.value = savedFirstFixStatus;
      } else {
        form.elements.firstFixRecordsStatus.value = 'Other';
        if (form.elements.firstFixRecordsStatusOther) {
          form.elements.firstFixRecordsStatusOther.value = savedFirstFixStatus;
        }
      }
      form.elements.firstFixRecordsStatus.dispatchEvent(new Event('change'));
    }

    if (form.elements.firstFixRecordsLocation) {
      form.elements.firstFixRecordsLocation.value =
        checklist.firstFixRecordsLocation || '';
    }

    if (form.elements.handoverNotes) {
      form.elements.handoverNotes.value =
        checklist.handoverNotes || '';
    }

    drawSavedSignature(
      $('#contractorSignature'),
      x.contractorSignature
    );


    drawSavedSignature(
      $('#dgslSignature'),
      x.dgslSignature
    );


    showSavedPhotos(
      x.photos
    );


    restoreTakeBackChecklist(
      x.takeBackChecklist
    );

  }


  if (showDialog) {
    lockFormDialogBackground();
    dlg.showModal();
  }

  requestAnimationFrame(resizeHandoverNotesField);

}


// ============================================================
// NEW HANDOVER
// ============================================================

$('#newZone').onclick =
  () => {
    if (currentUser) open();
  };


// ============================================================
// CANCEL
// ============================================================

$('#cancel').onclick =
$('#cancel2').onclick =
  () => {
    unlockFormDialogBackground();
    dlg.close();
  };


// ============================================================
// ADD PHOTOS
// ============================================================

// Mobile camera/gallery pickers replace the contents of the file
// input each time they are opened. Accumulate each selection here.
const photoGalleryInput = document.getElementById('photos');
const photoCameraInput = document.getElementById('cameraPhoto');
const photoFilesInput = document.getElementById('photosFromFiles');
const photoSourceMenu = document.getElementById('photoSourceMenu');
const choosePhotosButton = document.getElementById('choosePhotosButton');
const isAndroidDevice = /Android/i.test(navigator.userAgent || '');

function closePhotoSourceMenu() {
  if (!photoSourceMenu) return;
  if (photoSourceMenu.open) photoSourceMenu.close();
  choosePhotosButton?.focus();
}

if (choosePhotosButton) {
  choosePhotosButton.onclick = () => {
    if (isAndroidDevice && photoSourceMenu) {
      if (!photoSourceMenu.open) photoSourceMenu.showModal();
      photoSourceMenu.querySelector('[data-photo-source="library"]')?.focus();
    } else {
      photoGalleryInput?.click();
    }
  };
}

if (photoSourceMenu) {
  photoSourceMenu.addEventListener('click', event => {
    if (event.target === photoSourceMenu) {
      closePhotoSourceMenu();
      return;
    }

    const source = event.target.closest('[data-photo-source]')?.dataset.photoSource;
    if (!source) return;

    closePhotoSourceMenu();

    if (source === 'library') photoGalleryInput?.click();
    if (source === 'camera') photoCameraInput?.click();
    if (source === 'files') photoFilesInput?.click();
  });
}

[
  photoGalleryInput,
  photoCameraInput,
  photoFilesInput
].filter(Boolean).forEach(photoInput => {

  photoInput.onchange =
    e => {

      const selected =
        Array.from(
          e.target.files || []
        ).filter(
          file =>
            file.type.startsWith('image/')
        );

      if ((e.target.files?.length || 0) > selected.length) {
        alert('Please choose image files only.');
      }

      if (selected.length) {

        pendingPhotoFiles.push(
          ...selected
        );

        renderPendingPhotoPreviews();

      }

      // Clear the input so the user can choose/take another photo,
      // including the same file again if needed.
      e.target.value = '';

    };

});

function renderPendingPhotoPreviews() {

  const preview =
    $('#photoPreview');

  if (!preview) {
    return;
  }

  preview.innerHTML = '';

  if (editing?.photos) {
    showSavedPhotos(editing.photos);
  }

  pendingPhotoFiles.forEach((file, index) => {

    const wrapper = document.createElement('div');
    wrapper.style.display = 'inline-block';
    wrapper.style.position = 'relative';
    wrapper.style.marginRight = '6px';
    wrapper.style.marginBottom = '6px';

    const img = document.createElement('img');
    img.src = URL.createObjectURL(file);
    img.style.width = '110px';
    img.style.height = '80px';
    img.style.objectFit = 'cover';
    img.style.borderRadius = '6px';
    img.style.border = '2px solid #1976d2';
    img.style.cursor = 'pointer';
    img.title = 'Click to view photo';
    img.onclick = () => openPhotoViewer(img.src);

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.title = 'Remove photo';
    remove.style.position = 'absolute';
    remove.style.top = '2px';
    remove.style.right = '2px';
    remove.style.width = '28px';
    remove.style.height = '28px';
    remove.style.padding = '0';
    remove.style.borderRadius = '50%';
    remove.style.border = '1px solid #fff';
    remove.style.background = '#d32f2f';
    remove.style.color = '#fff';
    remove.style.fontSize = '20px';
    remove.style.lineHeight = '24px';
    remove.style.cursor = 'pointer';
    remove.onclick = () => {
      pendingPhotoFiles.splice(index, 1);
      renderPendingPhotoPreviews();
    };

    wrapper.appendChild(img);
    wrapper.appendChild(remove);
    preview.appendChild(wrapper);
  });
}


// ============================================================
// SAVE HANDOVER
// ============================================================

form.onsubmit =
  async e => {

    e.preventDefault();


    const saveButton =
      (e.submitter && e.submitter.matches('button[value="default"]'))
        ? e.submitter
        : form.querySelector('button[value="default"]');
    const saveButtonLabel = saveButton?.textContent.trim() || 'Save handover';


    try {

      if (saveButton) {

        saveButton.disabled =
          true;

        saveButton.textContent =
          'Saving...';

      }


      const x =
        Object.fromEntries(
          new FormData(form)
        );
      if (
  form.elements.level?.value === 'Other'
) {
  x.level =
    document.getElementById(
      'levelOther'
    ).value || 'Other';
}

if (
  form.elements.trade?.value === 'Other'
) {
  x.trade =
    document.getElementById(
      'tradeOther'
    ).value || 'Other';
}

if (
  form.elements.foreman?.value === 'Other'
) {
  x.foreman =
    document.getElementById(
      'foremanOther'
    ).value || 'Other';
}

if (
  form.elements.healthSafetyScaffolding?.value === 'Other'
) {
  x.healthSafetyScaffolding =
    document.getElementById(
      'healthSafetyScaffoldingOther'
    ).value || 'Other';
}

if (
  form.elements.status?.value === 'Other'
) {
  x.status =
    document.getElementById(
      'statusOther'
    ).value || 'Other';
}

if (
  form.elements.takeBackCompleteDrawings?.value === 'Other'
) {
  x.takeBackCompleteDrawings =
    document.getElementById(
      'takeBackCompleteDrawingsOther'
    ).value || 'Other';
}

if (
  form.elements.takeBackHousekeeping?.value === 'Other'
) {
  x.takeBackHousekeeping =
    document.getElementById(
      'takeBackHousekeepingOther'
    ).value || 'Other';
}

if (
  form.elements.takeBackSnagCompleted?.value === 'Other'
) {
  x.takeBackSnagCompleted =
    document.getElementById(
      'takeBackSnagCompletedOther'
    ).value || 'Other';
}
      


      x.id =
        editing?.id ||
        crypto.randomUUID();


      // ------------------------------------------------------
      // TAKE BACK CHECKLIST
      // ------------------------------------------------------

      x.takeBackChecklist =
        getTakeBackChecklist();


      // ------------------------------------------------------
      // SIGNATURES
      // ------------------------------------------------------

      x.contractorSignature =
        $('#contractorSignature')
          .toDataURL(
            'image/png'
          );


      x.dgslSignature =
        $('#dgslSignature')
          .toDataURL(
            'image/png'
          );


      // ------------------------------------------------------
      // EXISTING PHOTOS
      // ------------------------------------------------------

      x.photos =
        editing?.photos
          ? editing.photos.filter(
              url => !photosToRemove.includes(url)
            )
          : [];


      // ------------------------------------------------------
// NEW PHOTOS
// ------------------------------------------------------

// Use the accumulated list so taking/selecting another photo
// adds to the previous ones instead of replacing them.
for (
  const file
  of pendingPhotoFiles
) {

  if (
    !file.type.startsWith(
      'image/'
    )
  ) {

    continue;

  }

  const photoUrl =
    await uploadPhoto(
      file,
      x.id
    );

  if (photoUrl) {

    x.photos.push(
      photoUrl
    );

  }

}


      // A copied handover stays marked until it is actually edited and saved.
      if (editing?.handover === 'COPY') {
        x.handover = '';
      }

      // ------------------------------------------------------
      // DATABASE RECORD
      // ------------------------------------------------------

      const databaseRecord =
        toDatabase(x);


      if (editing) {

        const {
          error
        } =
          await supabaseClient
            .from(SITE.handoversTable)
            .update(
              databaseRecord
            )
            .eq(
              'id',
              x.id
            )
            .eq(
              'site_id',
              SITE.id
            );


        if (error) {
          throw error;
        }

      } else {

        const {
          error
        } =
          await supabaseClient
            .from(SITE.handoversTable)
            .insert(
              databaseRecord
            );


        if (error) {
          throw error;
        }

      }


      // Delete photos that were removed from the handover.
      for (const url of photosToRemove) {
        await deletePhoto(url);
      }

      unlockFormDialogBackground();
    dlg.close();


      await loadRecords();


    } catch (error) {

      console.error(
        'Save error:',
        error
      );


      alert(
        'There was a problem saving the handover.\n\n' +
        error.message
      );


    } finally {

      if (saveButton) {

        saveButton.disabled =
          false;

        saveButton.textContent =
          saveButtonLabel;

      }

    }

  };


// ============================================================
// COPY HANDOVER
// ============================================================

async function copyPhotoForHandover(
  url,
  newHandoverId
) {

  const response =
    await fetch(url);

  if (!response.ok) {
    throw new Error(
      `Could not copy photo (${response.status}).`
    );
  }

  const blob =
    await response.blob();

  let extension =
    'jpg';

  try {
    const marker =
      `/object/public/${PHOTO_BUCKET}/`;

    const index =
      url.indexOf(marker);

    if (index !== -1) {
      const path =
        decodeURIComponent(
          url.substring(index + marker.length)
        );
      const name =
        path.split('/').pop() || '';
      const match =
        name.match(/\.([a-z0-9]+)$/i);
      if (match) {
        extension = match[1].toLowerCase();
      }
    }
  } catch (_) {
    // Keep the default extension if the source URL cannot be parsed.
  }

  const filename =
    `${newHandoverId}/${crypto.randomUUID()}.${extension}`;

  const { error } =
    await supabaseClient
      .storage
      .from(PHOTO_BUCKET)
      .upload(
        filename,
        blob,
        {
          cacheControl: '3600',
          upsert: false,
          contentType: blob.type || undefined
        }
      );

  if (error) {
    throw error;
  }

  const { data } =
    supabaseClient
      .storage
      .from(PHOTO_BUCKET)
      .getPublicUrl(filename);

  return data.publicUrl;

}


function showCopyConfirmDialog(record) {

  let dialog = document.getElementById('dgslCopyConfirmDialog');

  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'dgslCopyConfirmDialog';
    dialog.style.padding = '0';
    dialog.style.border = '0';
    dialog.style.borderRadius = '12px';
    dialog.style.width = 'min(360px, calc(100vw - 32px))';
    dialog.style.maxWidth = '360px';
    dialog.style.boxSizing = 'border-box';
    document.body.appendChild(dialog);
  }

  dialog.innerHTML = `
    <div style="padding:22px;text-align:center;box-sizing:border-box;">
      <div style="font-size:18px;font-weight:700;margin-bottom:10px;">
        Create a copy?
      </div>
      <div style="font-size:15px;line-height:1.4;margin-bottom:20px;">
        Are you sure you want to create a copy of this handover?
      </div>
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
        <button type="button" id="copyConfirmCancel">Cancel</button>
        <button type="button" id="copyConfirmYes" class="primary">Create copy</button>
      </div>
    </div>
  `;

  dialog.querySelector('#copyConfirmCancel').onclick =
    () => dialog.close();

  dialog.querySelector('#copyConfirmYes').onclick =
    async () => {
      const confirmButton = dialog.querySelector('#copyConfirmYes');
      confirmButton.disabled = true;
      confirmButton.textContent = 'Creating...';

      try {
        await copyHandover(record);
        dialog.close();
      } catch (error) {
        console.error('Copy handover error:', error);
        alert(
          'There was a problem copying the handover.\n\n' +
          error.message
        );
        confirmButton.disabled = false;
        confirmButton.textContent = 'Create copy';
      }
    };

  if (!dialog.open) {
    dialog.showModal();
  }

}


async function copyHandover(record) {

  if (!currentUser) {
    throw new Error('You must be logged in to copy a handover.');
  }

  const newId =
    crypto.randomUUID();

  const copiedPhotos = [];

  try {

    for (const url of Array.isArray(record.photos) ? record.photos : []) {
      copiedPhotos.push(
        await copyPhotoForHandover(url, newId)
      );
    }

    const copiedRecord = {
      ...record,
      id: newId,
      handoverDate: today(),
      photos: copiedPhotos,
      handover: 'COPY'
    };

    const databaseRecord =
      toDatabase(copiedRecord);

    const { error } =
      await supabaseClient
        .from(SITE.handoversTable)
        .insert(databaseRecord);

    if (error) {
      throw error;
    }

    await loadRecords();

    alert('Handover copied.');

  } catch (error) {

    // If photo copying succeeded but the database insert failed, clean up
    // the newly-created copies so the original handover is untouched.
    for (const url of copiedPhotos) {
      await deletePhoto(url);
    }

    throw error;
  }

}


// ============================================================
// UPLOAD PHOTO
// ============================================================

async function uploadPhoto(
  file,
  handoverId
) {

  const extension =
    (
      file.name
        .split('.')
        .pop() ||
      'jpg'
    )
      .toLowerCase();


  const filename =
    `${handoverId}/${crypto.randomUUID()}.${extension}`;


  const {
    error
  } =
    await supabaseClient
      .storage
      .from(
        PHOTO_BUCKET
      )
      .upload(
        filename,
        file,
        {
          cacheControl:
            '3600',

          upsert:
            false
        }
      );


  if (error) {
    throw error;
  }


  const {
    data
  } =
    supabaseClient
      .storage
      .from(
        PHOTO_BUCKET
      )
      .getPublicUrl(
        filename
      );


  return data.publicUrl;

}


// ============================================================
// SHOW SAVED PHOTOS
// ============================================================

function showSavedPhotos(
  photos
) {

  const preview = $('#photoPreview');

  if (!preview) {
    return;
  }

  if (!Array.isArray(photos)) {
    return;
  }

  photos.forEach(url => {

    if (photosToRemove.includes(url)) {
      return;
    }

    const wrapper = document.createElement('div');
    wrapper.style.display = 'inline-block';
    wrapper.style.position = 'relative';
    wrapper.style.marginRight = '6px';
    wrapper.style.marginBottom = '6px';

    const img = document.createElement('img');
    img.src = url;
    img.style.width = '110px';
    img.style.height = '80px';
    img.style.objectFit = 'cover';
    img.style.borderRadius = '6px';
    img.style.border = '1px solid #ccc';
    img.style.cursor = 'pointer';
    img.title = 'Click to view photo';
    img.onclick = () => openPhotoViewer(url);

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.title = 'Remove photo';
    remove.style.position = 'absolute';
    remove.style.top = '2px';
    remove.style.right = '2px';
    remove.style.width = '28px';
    remove.style.height = '28px';
    remove.style.padding = '0';
    remove.style.borderRadius = '50%';
    remove.style.border = '1px solid #fff';
    remove.style.background = '#d32f2f';
    remove.style.color = '#fff';
    remove.style.fontSize = '20px';
    remove.style.lineHeight = '24px';
    remove.style.cursor = 'pointer';
    remove.onclick = () => {
      if (!photosToRemove.includes(url)) {
        photosToRemove.push(url);
      }
      renderPendingPhotoPreviews();
    };

    wrapper.appendChild(img);
    wrapper.appendChild(remove);
    preview.appendChild(wrapper);
  });
}


// ============================================================
// PHOTO VIEWER
// ============================================================

function openPhotoViewer(url) {

  let dialog = document.getElementById('photoViewerDialog');

  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'photoViewerDialog';
    dialog.innerHTML = `
      <div class="photo-viewer-inner">
        <button type="button" class="photo-viewer-close" aria-label="Close">×</button>
        <img class="photo-viewer-image" alt="Site photo" draggable="false">
      </div>
    `;
    document.body.appendChild(dialog);

    dialog.querySelector('.photo-viewer-close').onclick = () => dialog.close();
    dialog.addEventListener('click', e => {
      if (e.target === dialog) dialog.close();
    });

    const image = dialog.querySelector('.photo-viewer-image');
    const inner = dialog.querySelector('.photo-viewer-inner');
    const state = {
      scale: 1,
      x: 0,
      y: 0,
      pointers: new Map(),
      pinchDistance: 0,
      pinchScale: 1,
      pinchStartX: 0,
      pinchStartY: 0,
      pinchStartMidX: 0,
      pinchStartMidY: 0,
      pinchStartInnerLeft: 0,
      pinchStartInnerTop: 0,
      dragging: false,
      dragPointerId: null,
      dragLastX: 0,
      dragLastY: 0,
      baseWidth: 0,
      baseHeight: 0
    };

    const getBounds = () => {
      const innerRect = inner.getBoundingClientRect();
      const maxX = Math.max(0, (state.baseWidth * state.scale - innerRect.width) / 2);
      const maxY = Math.max(0, (state.baseHeight * state.scale - innerRect.height) / 2);
      return { maxX, maxY };
    };

    const clampPosition = () => {
      const { maxX, maxY } = getBounds();
      state.x = Math.max(-maxX, Math.min(maxX, state.x));
      state.y = Math.max(-maxY, Math.min(maxY, state.y));
    };

    const applyTransform = () => {
      state.scale = Math.max(1, Math.min(5, state.scale));
      clampPosition();
      image.style.transform = `translate3d(${state.x}px, ${state.y}px, 0) scale(${state.scale})`;
      image.style.cursor = state.scale > 1 ? 'grab' : 'default';
    };

    const measureBaseImage = () => {
      const rect = image.getBoundingClientRect();
      state.baseWidth = rect.width / Math.max(1, state.scale);
      state.baseHeight = rect.height / Math.max(1, state.scale);
      applyTransform();
    };

    const distance = (a, b) =>
      Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);

    const midpoint = (a, b) => ({
      x: (a.clientX + b.clientX) / 2,
      y: (a.clientY + b.clientY) / 2
    });

    image.addEventListener('pointerdown', e => {
      e.preventDefault();
      image.setPointerCapture?.(e.pointerId);
      state.pointers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });

      if (state.pointers.size === 2) {
        const pts = [...state.pointers.values()];
        const mid = midpoint(pts[0], pts[1]);
        state.pinchDistance = distance(pts[0], pts[1]);
        state.pinchScale = state.scale;
        state.pinchStartX = state.x;
        state.pinchStartY = state.y;
        state.pinchStartMidX = mid.x;
        state.pinchStartMidY = mid.y;
        const innerRect = inner.getBoundingClientRect();
        state.pinchStartInnerLeft = innerRect.left;
        state.pinchStartInnerTop = innerRect.top;
        state.dragging = false;
      } else if (state.scale > 1) {
        state.dragging = true;
        state.dragPointerId = e.pointerId;
        state.dragLastX = e.clientX;
        state.dragLastY = e.clientY;
        image.style.cursor = 'grabbing';
      }
    });

    image.addEventListener('pointermove', e => {
      if (!state.pointers.has(e.pointerId)) return;
      e.preventDefault();
      state.pointers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });

      if (state.pointers.size === 2 && state.pinchDistance > 0) {
        const pts = [...state.pointers.values()];
        const ratio = distance(pts[0], pts[1]) / state.pinchDistance;
        const oldScale = state.scale;
        const nextScale = Math.max(1, Math.min(5, state.pinchScale * ratio));
        const mid = midpoint(pts[0], pts[1]);
        const innerRect = inner.getBoundingClientRect();
        const focalX = mid.x - (innerRect.left + innerRect.width / 2);
        const focalY = mid.y - (innerRect.top + innerRect.height / 2);
        const actualRatio = nextScale / Math.max(0.0001, oldScale);
        state.x = focalX - (focalX - state.pinchStartX) * actualRatio;
        state.y = focalY - (focalY - state.pinchStartY) * actualRatio;
        state.scale = nextScale;
        applyTransform();
        return;
      }

      if (state.dragging && state.dragPointerId === e.pointerId && state.scale > 1) {
        state.x += e.clientX - state.dragLastX;
        state.y += e.clientY - state.dragLastY;
        state.dragLastX = e.clientX;
        state.dragLastY = e.clientY;
        applyTransform();
      }
    });

    const releasePointer = e => {
      state.pointers.delete(e.pointerId);
      if (state.pointers.size < 2) state.pinchDistance = 0;
      if (state.dragPointerId === e.pointerId) {
        state.dragging = false;
        state.dragPointerId = null;
        image.style.cursor = state.scale > 1 ? 'grab' : 'default';
      }
    };

    image.addEventListener('pointerup', releasePointer);
    image.addEventListener('pointercancel', releasePointer);
    image.addEventListener('pointerleave', e => {
      if (state.pointers.size < 2) releasePointer(e);
    });

    image.addEventListener('wheel', e => {
      e.preventDefault();
      const oldScale = state.scale;
      const nextScale = Math.max(1, Math.min(5, oldScale + (e.deltaY < 0 ? 0.25 : -0.25)));
      if (nextScale === oldScale) return;
      const innerRect = inner.getBoundingClientRect();
      const focalX = e.clientX - (innerRect.left + innerRect.width / 2);
      const focalY = e.clientY - (innerRect.top + innerRect.height / 2);
      const ratio = nextScale / oldScale;
      state.x = focalX - (focalX - state.x) * ratio;
      state.y = focalY - (focalY - state.y) * ratio;
      state.scale = nextScale;
      if (state.scale === 1) {
        state.x = 0;
        state.y = 0;
      }
      applyTransform();
    }, { passive: false });

    image.addEventListener('dblclick', e => {
      e.preventDefault();
      const oldScale = state.scale;
      const nextScale = oldScale >= 5 ? 1 : Math.min(5, oldScale * 2);
      const innerRect = inner.getBoundingClientRect();
      const focalX = e.clientX - (innerRect.left + innerRect.width / 2);
      const focalY = e.clientY - (innerRect.top + innerRect.height / 2);
      if (nextScale === 1) {
        state.scale = 1;
        state.x = 0;
        state.y = 0;
      } else {
        const ratio = nextScale / oldScale;
        state.x = focalX - (focalX - state.x) * ratio;
        state.y = focalY - (focalY - state.y) * ratio;
        state.scale = nextScale;
      }
      applyTransform();
    });

    image.addEventListener('load', () => {
      state.scale = 1;
      state.x = 0;
      state.y = 0;
      requestAnimationFrame(measureBaseImage);
    });

    dialog.addEventListener('close', () => {
      state.scale = 1;
      state.x = 0;
      state.y = 0;
      state.pointers.clear();
      state.pinchDistance = 0;
      state.dragging = false;
      image.style.transform = 'translate3d(0, 0, 0) scale(1)';
    });
  }

  const image = dialog.querySelector('.photo-viewer-image');
  image.src = url;

  document.documentElement.classList.add('photo-viewer-open');
  document.body.classList.add('photo-viewer-open');

  if (!dialog.dataset.lockWired) {
    dialog.addEventListener('close', () => {
      document.documentElement.classList.remove('photo-viewer-open');
      document.body.classList.remove('photo-viewer-open');
    });
    dialog.dataset.lockWired = '1';
  }

  if (!dialog.open) dialog.showModal();
}



// ============================================================
// DELETE HANDOVER
// ============================================================

$('#delete').onclick =
  async () => {

    if (!editing) {
      return;
    }


    if (
      !confirm(
        'Delete this handover record?'
      )
    ) {

      return;

    }


    try {

      if (
        Array.isArray(
          editing.photos
        )
      ) {

        for (
          const url
          of editing.photos
        ) {

          await deletePhoto(
            url
          );

        }

      }


      const {
        error
      } =
        await supabaseClient
          .from(SITE.handoversTable)
          .delete()
          .eq(
            'id',
            editing.id
          )
          .eq(
            'site_id',
            SITE.id
          );


      if (error) {
        throw error;
      }


      unlockFormDialogBackground();
    dlg.close();


      await loadRecords();


    } catch (error) {

      console.error(
        'Delete error:',
        error
      );


      alert(
        'There was a problem deleting the handover.'
      );

    }

  };


// ============================================================
// DELETE PHOTO
// ============================================================

async function deletePhoto(
  url
) {

  try {

    const marker =
      `/object/public/${PHOTO_BUCKET}/`;


    const index =
      url.indexOf(
        marker
      );


    if (
      index === -1
    ) {

      return;

    }


    const path =
      decodeURIComponent(
        url.substring(
          index +
          marker.length
        )
      );


    await supabaseClient
      .storage
      .from(
        PHOTO_BUCKET
      )
      .remove(
        [path]
      );


  } catch (error) {

    console.error(
      'Photo delete error:',
      error
    );

  }

}


// ============================================================
// SUMMARY CARD FILTERS
// ============================================================

document
  .querySelectorAll(
    '[data-filter-card]'
  )
  .forEach(
    card => {

      const applyCardFilter = () => {
        filter = card.dataset.filterCard || 'All';
        render();
      };

      card.onclick = applyCardFilter;

      card.onkeydown = event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          applyCardFilter();
        }
      };

    }
  );


// ============================================================
// SEARCH + REGISTER FILTER
// ============================================================

$('#search').oninput =
  render;

const searchClearButton = document.getElementById('searchClear');
if (searchClearButton) {
  searchClearButton.onclick = () => {
    const search = document.getElementById('search');
    if (search) {
      search.value = '';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      search.focus();
    }
  };
}

function setupRegisterFilter() {
  const button = document.getElementById('permitFilterButton');
  const menu = document.getElementById('permitFilterMenu');
  if (!button || !menu) return;

  // The clear control is a single full-width button across the bottom,
  // not another filter/checkbox option.
  menu.querySelectorAll('[data-permit-clear]').forEach(option => option.remove());

  let clearButton = menu.querySelector('.permit-filter-clear-button');
  if (!clearButton) {
    clearButton = document.createElement('button');
    clearButton.type = 'button';
    clearButton.className = 'permit-filter-clear-button';
    clearButton.textContent = 'Clear Filter';
    clearButton.setAttribute('aria-label', 'Clear filter');
    menu.appendChild(clearButton);
  }

  const updateMenuState = () => {
    menu.querySelectorAll('[data-permit-filter]').forEach(option => {
      const active = option.dataset.permitFilter === filter;
      option.classList.toggle('active', active);
      option.setAttribute('aria-checked', active ? 'true' : 'false');
    });
    const active = filter === 'Open/On Hold' || filter === 'Open Longer Than 1 Week';
    button.classList.toggle('active', active);
    button.setAttribute('aria-expanded', menu.hidden ? 'false' : 'true');
  };

  const closeMenu = () => {
    menu.hidden = true;
    button.setAttribute('aria-expanded', 'false');
  };

  button.onclick = event => {
    event.stopPropagation();
    menu.hidden = !menu.hidden;
    updateMenuState();
  };

  menu.querySelectorAll('[data-permit-filter]').forEach(option => {
    option.onclick = event => {
      event.stopPropagation();
      filter = option.dataset.permitFilter || 'All';
      closeMenu();
      render();
      updateMenuState();
    };
  });

  clearButton.onclick = event => {
    event.stopPropagation();
    filter = 'All';
    closeMenu();
    render();
    updateMenuState();
  };

  document.addEventListener('click', event => {
    if (!menu.hidden && !menu.contains(event.target) && event.target !== button && !button.contains(event.target)) {
      closeMenu();
    }
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !menu.hidden) closeMenu();
  });

  updateMenuState();
}

setupRegisterFilter();


// ============================================================
// SIGNATURE PAD
// ============================================================

function setupSignature(
  canvas
) {

  if (!canvas) {
    return;
  }


  const ctx =
    canvas.getContext(
      '2d'
    );


  ctx.lineWidth =
    2;


  ctx.lineCap =
    'round';


  ctx.lineJoin =
    'round';


  let drawing =
    false;

  let signatureActive =
    false;


  function setActive(active) {
    signatureActive = active;
    canvas.classList.toggle(
      'signature-active',
      active
    );
  }


  function activate() {
    // A deliberate click/tap activates drawing.
    setActive(true);
  }


  // Allow the form-opening/clearing code to fully deactivate this pad.
  canvas.deactivateSignature = () => {
    drawing = false;
    setActive(false);
  };


  function position(e) {

    const rect =
      canvas.getBoundingClientRect();


    const source =
      e.touches
        ? e.touches[0]
        : e;


    return {

      x:
        (
          source.clientX -
          rect.left
        ) *
        (
          canvas.width /
          rect.width
        ),


      y:
        (
          source.clientY -
          rect.top
        ) *
        (
          canvas.height /
          rect.height
        )

    };

  }


  function start(e) {

    // Inactive pads never draw. A click/tap must activate the pad first.
    if (!signatureActive) {
      return;
    }


    e.preventDefault();


    drawing =
      true;


    const p =
      position(e);


    ctx.beginPath();


    ctx.moveTo(
      p.x,
      p.y
    );

  }


  function move(e) {

    if (!drawing || !signatureActive) {
      return;
    }


    e.preventDefault();


    const p =
      position(e);


    ctx.lineTo(
      p.x,
      p.y
    );


    ctx.stroke();

  }


  function stop(e) {

    if (!drawing) {
      return;
    }


    e.preventDefault();


    drawing =
      false;


    ctx.closePath();

  }


  canvas.addEventListener(
    'click',
    activate
  );


  document.addEventListener(
    'click',
    (e) => {
      if (!canvas.contains(e.target)) {
        canvas.deactivateSignature();
      }
    }
  );


  canvas.addEventListener(
    'mousedown',
    start
  );


  canvas.addEventListener(
    'mousemove',
    move
  );


  canvas.addEventListener(
    'mouseup',
    stop
  );


  canvas.addEventListener(
    'mouseleave',
    stop
  );


  canvas.addEventListener(
    'touchstart',
    start,
    {
      passive:
        false
    }
  );


  canvas.addEventListener(
    'touchmove',
    move,
    {
      passive:
        false
    }
  );


  canvas.addEventListener(
    'touchend',
    stop,
    {
      passive:
        false
    }
  );

}


// ============================================================
// CLEAR SIGNATURE
// ============================================================

function clearSignature(
  canvas
) {

  if (!canvas) {
    return;
  }


  const ctx =
    canvas.getContext(
      '2d'
    );


  ctx.clearRect(
    0,
    0,
    canvas.width,
    canvas.height
  );


  if (canvas.deactivateSignature) {
    canvas.deactivateSignature();
  }

}


// ============================================================
// RESTORE SIGNATURE
// ============================================================

function drawSavedSignature(
  canvas,
  dataUrl
) {

  if (!canvas || !dataUrl) {
    if (canvas) canvas._signatureReady = Promise.resolve();
    return Promise.resolve();
  }

  const ctx = canvas.getContext('2d');

  const ready = new Promise((resolve, reject) => {
    const img = new Image();

    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve();
    };

    img.onerror = reject;
    img.src = dataUrl;
  });

  canvas._signatureReady = ready;
  return ready;
}


// ============================================================
// INITIALISE SIGNATURES
// ============================================================

setupSignature(
  $('#contractorSignature')
);


setupSignature(
  $('#dgslSignature')
);


// ============================================================
// CLEAR SIGNATURE BUTTONS
// ============================================================

$('#clearContractorSignature')
  .onclick =
    () =>
      clearSignature(
        $('#contractorSignature')
      );


$('#clearDgslSignature')
  .onclick =
    () =>
      clearSignature(
        $('#dgslSignature')
      );


// ============================================================
// START APPLICATION
// ============================================================

async function startApp() {

  try {

    const mailClientId = String(window.DGSL_MAIL_CONFIG?.clientId || '').trim();
    if (mailClientId && window.msal?.PublicClientApplication) {
      try {
        dgslMailRedirectResult = await initializeMicrosoftMailClient(mailClientId).handleRedirectPromise();
      } catch (error) {
        dgslMailRedirectError = error;
        console.error('Microsoft sign-in return error:', error);
      }
    }

    addLogoToForm();

    await loadSupabase();

    await loadSiteConfiguration();
    NOTIFICATIONS_TABLE = SITE.notificationsTable;

    const { data: sessionData } =
      await supabaseClient.auth.getSession();

    currentUser =
      sessionData?.session?.user || null;

    ensureAuthUi();
    updateAuthUi();

    supabaseClient.auth.onAuthStateChange(
      (_event, session) => {
        currentUser =
          session?.user || null;

        updateAuthUi();
        render();
        refreshNotificationState();
      }
    );

    await loadRecords();

    try {
      await setupRealtime();
    } catch (realtimeError) {
      // Realtime is an enhancement; a realtime failure must not stop the
      // register itself from loading from Supabase REST.
      console.warn('Realtime setup failed:', realtimeError);
    }
    await refreshNotificationState();

    await launchConditionalFieldPreviewFromUrl();

    if (pendingPermitEmailAtStart) {
      await finishPermitEmailAfterRedirect();
    }

  } catch (error) {

    console.error(
      'Startup error:',
      error
    );


    alert(
      'The DGSL Site Register could not connect to Supabase.'
    );

  }

}


startApp();





function readConditionalFieldPreviewRequest() {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('conditionalPreview');
  if (!raw) return null;
  try {
    return {
      mode: params.get('conditionalPreviewMode') === 'pdf' ? 'pdf' : 'form',
      payload: JSON.parse(raw)
    };
  } catch (error) {
    console.warn('Could not read conditional field preview details.', error);
    return null;
  }
}

async function launchConditionalFieldPreviewFromUrl() {
  const request = readConditionalFieldPreviewRequest();
  const field = request?.payload?.field;
  if (!field || !Array.isArray(field.keywords)) return;

  const previewField = {
    ...field,
    id: String(field.id || 'conditional_preview_field'),
    keywords: field.keywords.map(value => String(value || '').trim()).filter(Boolean),
    placements: Array.isArray(field.placements) ? field.placements : [],
    generateVariants: true
  };
  if (!previewField.keywords.length) previewField.keywords = ['DGSL conditional preview'];

  if (previewField.kind === 'first_fix') {
    CONDITIONAL_FIELDS = normaliseConditionalFields([
      ...CONDITIONAL_FIELDS.filter(item => item.kind !== 'first_fix'),
      previewField
    ]);
    FIRST_FIX_KEYWORDS = [...previewField.keywords];
    FIRST_FIX_TITLE_KEYWORDS = Array.isArray(previewField.titleKeywords) ? previewField.titleKeywords : [];
    FIRST_FIX_GENERATE_VARIANTS = true;
  } else {
    const existingIndex = CONDITIONAL_FIELDS.findIndex(item => item.id === previewField.id);
    if (existingIndex >= 0) CONDITIONAL_FIELDS[existingIndex] = previewField;
    else CONDITIONAL_FIELDS.push(previewField);
  }

  const description = `Preview only — ${previewField.keywords[0]}`;
  open(null, true);
  const descriptionInput = form.elements.description;
  if (descriptionInput) {
    descriptionInput.value = description;
    descriptionInput.dispatchEvent(new Event('input', { bubbles: true }));
  }

  let notice = document.getElementById('conditionalFieldPreviewNotice');
  if (!notice) {
    notice = document.createElement('div');
    notice.id = 'conditionalFieldPreviewNotice';
    notice.setAttribute('role', 'status');
    notice.textContent = 'Preview only — this handover will not be saved.';
    Object.assign(notice.style, {
      margin: '12px 20px', padding: '10px 12px', borderRadius: '7px',
      background: '#fff8e1', border: '1px solid #e9c46a', color: '#614b00',
      fontWeight: '700', fontSize: '14px'
    });
    form.insertBefore(notice, form.querySelector('.form-grid'));
  }
  form.querySelectorAll('button[type="submit"],button:not([type])').forEach(button => { button.disabled = true; });
  const deleteButton = document.getElementById('delete');
  if (deleteButton) deleteButton.hidden = true;
  if (!form.dataset.conditionalPreviewSubmitGuard) {
    form.addEventListener('submit', event => {
      if (form.dataset.conditionalPreviewOnly !== 'true') return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
    form.dataset.conditionalPreviewSubmitGuard = 'true';
  }
  form.dataset.conditionalPreviewOnly = 'true';

  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const placement = String(request.payload.placement || previewField.placements[0] || 'handover_after_description');
  const target = previewField.kind === 'first_fix'
    ? document.getElementById('firstFixFields')
    : document.getElementById(`conditionalFields-${placement}`);
  (target || descriptionInput)?.scrollIntoView({ behavior: 'smooth', block: 'center' });

  if (request.mode === 'pdf') {
    try {
      const blob = await generatePdf(true);
      if (blob instanceof Blob) await showGeneratedPdfInViewer(blob);
    } catch (error) {
      console.error('Conditional field PDF preview failed:', error);
      alert(`Unable to open the PDF preview. ${error.message || ''}`);
    }
  }
}

async function showGeneratedPdfInViewer(blob) {
  const pdfjsLib = await loadPdfJsForConditionalPreview();
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
  const viewer = $('#pdfViewer');
  viewer.innerHTML = '';
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1.25 });
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    Object.assign(canvas.style, { display: 'block', width: '100%', height: 'auto', marginBottom: '12px', background: '#fff' });
    viewer.appendChild(canvas);
    await page.render({ canvasContext: context, viewport }).promise;
  }

  const pdfDialog = $('#pdfDialog');
  const pdfInner = pdfDialog.querySelector(':scope > div');
  Object.assign(pdfDialog.style, {
    width: 'min(950px, 94vw)', maxWidth: '950px', height: '82vh', maxHeight: '82vh',
    minHeight: '0', padding: '0', overflow: 'hidden', boxSizing: 'border-box'
  });
  if (pdfInner) Object.assign(pdfInner.style, { height: '100%', maxHeight: 'none', minHeight: '0', overflow: 'hidden', boxSizing: 'border-box' });
  Object.assign(viewer.style, { height: 'auto', minHeight: '0', overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain', touchAction: 'pan-y' });
  lockPdfDialogBackground();
  document.documentElement.classList.add('pdf-dialog-open');
  if (!pdfDialog.open) pdfDialog.showModal();
}

async function loadPdfJsForConditionalPreview() {
  if (window.pdfjsLib) return window.pdfjsLib;
  await new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    script.onload = resolve;
    script.onerror = () => reject(new Error('The PDF preview library could not be loaded.'));
    document.head.appendChild(script);
  });
  if (!window.pdfjsLib) throw new Error('The PDF preview library is unavailable.');
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  return window.pdfjsLib;
}

async function generatePdf(viewOnly = false) {

  try {

    const {
      jsPDF
    } =
      window.jspdf;


    const pdf =
      new jsPDF({

        orientation:
          'portrait',

        unit:
          'mm',

        format:
          'a4'

      });


    const margin =
      15;


    const pageWidth =
      210;


    let y =
      20;


    const logoData =
      await loadLogoForPdf();


    // --------------------------------------------------------
    // TITLE
    // --------------------------------------------------------

    pdf.setFontSize(
      20
    );


    pdf.setFont(
      undefined,
      'bold'
    );


    pdf.text(
      'DGSL SITE HANDOVER',
      margin,
      y
    );


    // Correct logo proportions
    if (logoData) {

      pdf.addImage(
        logoData,
        'PNG',
        140,
        10,
        55,
        11.1
      );

    }


    y += 8;


    pdf.setFontSize(
      14
    );


    pdf.setFont(
      undefined,
      'bold'
    );


    pdf.text(
      SITE.name,
      margin,
      y
    );


    y += 10;


    pdf.line(
      margin,
      y,
      pageWidth - margin,
      y
    );




    await Promise.all([
      $('#contractorSignature')?._signatureReady,
      $('#dgslSignature')?._signatureReady
    ].filter(Boolean));

    const data = {
  zone: form.elements.zone?.value || '',
  contractor: form.elements.contractor?.value || '',
  drawing: form.elements.drawing?.value || '',
  level:
  form.elements.level?.value === 'Other'
    ? document.getElementById('levelOther').value || 'Other'
    : form.elements.level?.value || '',

trade:
  form.elements.trade?.value === 'Other'
    ? document.getElementById('tradeOther').value || 'Other'
    : form.elements.trade?.value || '',

foreman:
  form.elements.foreman?.value === 'Other'
    ? document.getElementById('foremanOther').value || 'Other'
    : form.elements.foreman?.value || '',

healthSafetyScaffolding:
  form.elements.healthSafetyScaffolding?.value === 'Other'
    ? document.getElementById('healthSafetyScaffoldingOther').value || 'Other'
    : form.elements.healthSafetyScaffolding?.value || '',
  description: form.elements.description?.value || '',
  status:
  form.elements.status?.value === 'Other'
    ? document.getElementById('statusOther').value || 'Other'
    : form.elements.status?.value || '',
  handoverDate: form.elements.handoverDate?.value || '',
  handoverNotes: form.elements.handoverNotes?.value || '',
  takeBackDate: form.elements.takeBackDate?.value || '',
  takeBackCompleteDrawings:
  form.elements.takeBackCompleteDrawings?.value === 'Other'
    ? document.getElementById('takeBackCompleteDrawingsOther').value || 'Other'
    : form.elements.takeBackCompleteDrawings?.value || '',
  takeBackHousekeeping:
  form.elements.takeBackHousekeeping?.value === 'Other'
    ? document.getElementById('takeBackHousekeepingOther').value || 'Other'
    : form.elements.takeBackHousekeeping?.value || '',
  takeBackSnagCompleted:
  form.elements.takeBackSnagCompleted?.value === 'Other'
    ? document.getElementById('takeBackSnagCompletedOther').value || 'Other'
    : form.elements.takeBackSnagCompleted?.value || '',
  firstFixRecordsStatus:
    form.elements.firstFixRecordsStatus?.value === 'Other'
      ? form.elements.firstFixRecordsStatusOther?.value || ''
      : form.elements.firstFixRecordsStatus?.value || '',
  firstFixRecordsLocation:
    form.elements.firstFixRecordsLocation?.value || '',
  conditionalFieldAnswers: getConditionalFieldAnswers(),
  notes: form.elements.notes?.value || '',
  contractorSigner:
    form.elements.contractorSigner?.value || '',
  dgslSigner:
    form.elements.dgslSigner?.value || ''
};


    // STATUS BUBBLE — top right, directly beneath the header line.
    const statusColors = {
      'Work Permit Open': [246, 196, 83],
      'Work Permit Closed': [122, 203, 138],
      'Work Permit on Hold': [239, 119, 119]
    };

    const statusColor =
      statusColors[data.status] || [217, 222, 227];

    const statusBubbleX = 145;
    const statusBubbleY = y + 3;
    const statusBubbleWidth = 50;
    const statusBubbleHeight = 9;

    pdf.setFillColor(
      statusColor[0],
      statusColor[1],
      statusColor[2]
    );

    pdf.roundedRect(
      statusBubbleX,
      statusBubbleY,
      statusBubbleWidth,
      statusBubbleHeight,
      3,
      3,
      'F'
    );

    pdf.setFontSize(8);
    pdf.setFont(undefined, 'bold');
    pdf.setTextColor(34, 34, 34);

    const statusText = data.status || '';
    const statusTextLines =
      pdf.splitTextToSize(
        statusText,
        statusBubbleWidth - 6
      );

    const statusTextY =
      statusBubbleY +
      statusBubbleHeight / 2 +
      (statusTextLines.length === 1 ? 1.1 : 0);

    pdf.text(
      statusTextLines,
      statusBubbleX + statusBubbleWidth / 2,
      statusTextY,
      { align: 'center' }
    );

    pdf.setTextColor(0, 0, 0);


    y += 8;

    // --------------------------------------------------------
    // PDF FIELD
    // Fixed label/value columns so text cannot overlap.
    // --------------------------------------------------------

    function addField(
      label,
      value
    ) {

      pdf.setFontSize(
        10
      );


      // Dedicated space for the label.
      const labelWidth =
        55;


      // Value starts after the label area.
      const valueX =
        margin + 60;


      // Remaining page width for the value.
      const valueWidth =
        pageWidth -
        margin -
        valueX;


      // Wrap long labels.
      const labelLines =
        pdf.splitTextToSize(
          `${label}:`,
          labelWidth
        );


      // Wrap long values.
      const valueLines =
        pdf.splitTextToSize(
          value || '',
          valueWidth
        );


      // Label
      pdf.setFont(
        undefined,
        'bold'
      );


      pdf.text(
        labelLines,
        margin,
        y
      );


      // Value
      pdf.setFont(
        undefined,
        'normal'
      );


      pdf.text(
        valueLines,
        valueX,
        y
      );


      // Move down far enough for whichever side
      // contains the most lines.
      const lineCount =
        Math.max(
          labelLines.length,
          valueLines.length
        );


      y +=
        Math.max(
          7,
          lineCount * 5
        );

    }

    function addConditionalFieldsAt(placement) {
      const section = placement.startsWith('handover_') ? 'handover' : 'takeback';
      getConditionalFieldPdfEntries(data.description, data.conditionalFieldAnswers, section)
        .filter(entry => entry.placement === placement)
        .forEach(entry => addField(entry.label, entry.value));
    }


    // --------------------------------------------------------
    // HANDOVER DETAILS
    // --------------------------------------------------------

    addField(
      'Zone / Area',
      data.zone
    );
    addConditionalFieldsAt('handover_after_zone');


    addField(
      'Sub Contractor / Company Name',
      data.contractor
    );
    addConditionalFieldsAt('handover_after_contractor');


    addField(
      'Drawing / Reference',
      data.drawing
    );
    addConditionalFieldsAt('handover_after_drawing');


    // Show "Outstanding" in red in the PDF.
    if (String(data.level || '').trim().toLowerCase() === 'outstanding') {
      pdf.setFontSize(10);
      pdf.setFont(undefined, 'bold');
      pdf.text('Safety Documents:', margin, y);
      pdf.setTextColor(211, 47, 47);
      pdf.setFont(undefined, 'normal');
      pdf.text('Outstanding', margin + 60, y);
      pdf.setTextColor(0, 0, 0);
      y += 7;
    } else {
      addField(
        'Safety Documents',
        data.level
      );
    }
    addConditionalFieldsAt('handover_after_safety_documents');


    addField(
      'Housekeeping at time of Handover',
      data.trade
    );
    addConditionalFieldsAt('handover_after_housekeeping');


    addField(
      'Materials Checks',
      data.foreman
    );
    addConditionalFieldsAt('handover_after_materials');


    addField(
      'Health & Safety - Scaffolding / Handrails',
      data.healthSafetyScaffolding
    );
    addConditionalFieldsAt('handover_after_health_safety');


    addField(
      'Work Description',
      data.description
    );

    addConditionalFieldsAt('handover_after_description');


    addField(
      'Handover Date',
      formatDate(data.handoverDate)
    );
    addConditionalFieldsAt('handover_after_handover_date');


    // --------------------------------------------------------
    // CHECKLIST
    // --------------------------------------------------------

    y += 5;


    pdf.setFont(
      undefined,
      'bold'
    );


    pdf.setFontSize(
      12
    );


    pdf.text(
      'Checklist',
      margin,
      y
    );


    y += 7;


    pdf.setFontSize(
      10
    );


    pdf.setFont(
      undefined,
      'normal'
    );


    const checklistItems = [

      'Current approved drawings, specification, RFI responses, setting-out data and revisions available at workface.',

      'Task-specific RAMS briefed; workers inducted; Safe Pass / CSCS / trade competence checked as applicable.',

      'Work area, access, lighting, scaffold / edge protection, temporary works, previous trade and substrate accepted',

      'Materials / products approved and traceable; plant, tools and test equipment inspected / certified / calibrated.',

      'Interfaces with adjacent trades, services, deliveries, exclusion zones and shared access agreed.',

      'Protection of completed work plus weather, water, dust, noise and environmental controls agreed.',

      'Hold / Witness Points, first-off, photos, tests and QA records identified; emergency, waste, housekeeping and security controls agreed.'

    ];


    const checklist =
      getTakeBackChecklist();


    checklistItems.forEach(
      (item, index) => {

        if (
          y > 265
        ) {

          pdf.addPage();

          y =
            20;


          if (logoData) {

            pdf.addImage(
              logoData,
              'PNG',
              140,
              10,
              55,
              11.1
            );

          }

        }


        const itemNumber =
          index + 1;


        const answer =
          checklist[itemNumber] ||
          'yes';


        const lines =
          pdf.splitTextToSize(
            `${itemNumber}. ${item}`,
            145
          );


        pdf.text(
          lines,
          margin,
          y
        );


        pdf.setFont(
          undefined,
          'bold'
        );


        pdf.text(
          'Yes',
          165,
          y
        );


        pdf.text(
          'No',
          185,
          y
        );


        pdf.setFont(
          undefined,
          'normal'
        );


        const boxY =
          y - 3;


        pdf.rect(
          160,
          boxY,
          4,
          4
        );


        pdf.rect(
          180,
          boxY,
          4,
          4
        );


        if (
          answer === 'yes'
        ) {

          pdf.setFont(
            undefined,
            'bold'
          );


          pdf.text(
            'X',
            161,
            y
          );


          pdf.setFont(
            undefined,
            'normal'
          );

        }


        if (
          answer === 'no'
        ) {

          pdf.setFont(
            undefined,
            'bold'
          );


          pdf.text(
            'X',
            181,
            y
          );


          pdf.setFont(
            undefined,
            'normal'
          );

        }


        y +=
          Math.max(
            8,
            lines.length * 5
          ) +
          2;

      }
    );


    addConditionalFieldsAt('handover_after_checklist');

    if (data.handoverNotes.trim()) {
      if (y > 270) {
        pdf.addPage();
        y = 20;
        if (logoData) {
          pdf.addImage(logoData, 'PNG', 140, 10, 55, 11.1);
        }
      }
      addField('Handover Notes / Outstanding Items', data.handoverNotes);
    }

    // --------------------------------------------------------
    // PAGE 2: DGSL TAKE BACK DETAILS
    // --------------------------------------------------------

    // Keep the Take Back section on page 2.
    pdf.addPage();

    y = 20;

    if (logoData) {

      pdf.addImage(
        logoData,
        'PNG',
        140,
        10,
        55,
        11.1
      );

    }

    pdf.setFont(
      undefined,
      'bold'
    );

    pdf.setFontSize(
      12
    );

    pdf.text(
      'DGSL Take Back Details',
      margin,
      y
    );

    y += 7;

    pdf.setFontSize(
      10
    );

    addField(
      'Take Back Date',
      formatDate(data.takeBackDate)
    );
    addConditionalFieldsAt('takeback_after_date');

    addField(
      'All works complete to drawings',
      data.takeBackCompleteDrawings
    );
    addConditionalFieldsAt('takeback_after_complete_drawings');

    addField(
      'Housekeeping at time of Take Back',
      data.takeBackHousekeeping
    );
    addConditionalFieldsAt('takeback_after_housekeeping');

    addField(
      'DG to Snag completed works',
      data.takeBackSnagCompleted
    );
    addConditionalFieldsAt('takeback_after_snag');

    if (isFirstFixWorkDescription(data.description)) {
      addField(
        'Video/photographic records of First-Fix complete and submitted',
        data.firstFixRecordsStatus
      );

      addField(
        'First-Fix Records: Location/Recipient',
        data.firstFixRecordsLocation
      );
    }
    addConditionalFieldsAt('takeback_after_first_fix');

    // --------------------------------------------------------
    // NOTES
    // --------------------------------------------------------

    y += 2;

    pdf.setFont(
      undefined,
      'bold'
    );

    pdf.text(
      'Notes / Outstanding Items',
      margin,
      y
    );

    y += 6;

    pdf.setFont(
      undefined,
      'normal'
    );

    const noteLines =
      pdf.splitTextToSize(
        data.notes || '',
        pageWidth -
          margin * 2
      );

    pdf.text(
      noteLines,
      margin,
      y
    );

    y +=
      Math.max(
        12,
        noteLines.length * 5
      );

    // --------------------------------------------------------
    // SIGNATURES
    // --------------------------------------------------------

    y += 2;

    pdf.setFont(
      undefined,
      'bold'
    );

    pdf.text(
      'Signatures',
      margin,
      y
    );

    y += 7;

    pdf.setFont(
      undefined,
      'normal'
    );

    pdf.text(
      `Sub-Contractor Name: ${
        data.contractorSigner || ''
      }`,
      margin,
      y
    );

    y += 5;

    pdf.addImage(
      $('#contractorSignature')
        .toDataURL(
          'image/png'
        ),
      'PNG',
      margin,
      y,
      65,
      20
    );

    y += 26;

    pdf.text(
      `DGSL Representative: ${
        data.dgslSigner || ''
      }`,
      margin,
      y
    );

    y += 5;

    pdf.addImage(
      $('#dgslSignature')
        .toDataURL(
          'image/png'
        ),
      'PNG',
      margin,
      y,
      65,
      20
    );

    y += 25;

    // --------------------------------------------------------
    // SITE PHOTOS
    // Photos are placed immediately below the DGSL
    // Representative signature and arranged two per row
    // to help keep the document to two pages.
    // --------------------------------------------------------

    const photoUrls =
      editing?.photos || [];

    if (
      photoUrls.length > 0
    ) {

      pdf.setFontSize(
        12
      );

      pdf.setFont(
        undefined,
        'bold'
      );

      pdf.text(
        'SITE PHOTOS',
        margin,
        y
      );

      y += 6;

      const photoMaxWidth = 78;
      const photoMaxHeight = 42;
      const photoGap = 4;
      const secondPhotoX = margin + photoMaxWidth + photoGap;

      let photoRowY = y;
      let photoColumn = 0;
      let rowHeight = 0;

      for (
        const url
        of photoUrls
      ) {

        try {

          const imageData =
            await loadImageForPdf(
              url
            );

          const dimensions =
            await getImageDimensions(
              imageData
            );

          let width = photoMaxWidth;
          let height =
            (dimensions.height / dimensions.width) * width;

          if (height > photoMaxHeight) {
            height = photoMaxHeight;
            width =
              (dimensions.width / dimensions.height) * height;
          }

          // If the photos cannot fit on page 2, start a new page.
          // This keeps the layout compact while avoiding clipped photos.
          if (
            photoRowY + height > 285
          ) {

            pdf.addPage();

            photoRowY = 20;
            photoColumn = 0;
            rowHeight = 0;

            if (logoData) {

              pdf.addImage(
                logoData,
                'PNG',
                140,
                10,
                55,
                11.1
              );

            }

          }

          const photoX =
            photoColumn === 0
              ? margin
              : secondPhotoX;

          pdf.addImage(
            imageData,
            'JPEG',
            photoX,
            photoRowY,
            width,
            height
          );

          rowHeight =
            Math.max(
              rowHeight,
              height
            );

          if (photoColumn === 0) {

            photoColumn = 1;

          } else {

            photoColumn = 0;
            photoRowY += rowHeight + 5;
            rowHeight = 0;

          }

        } catch (error) {

          console.error(
            'Could not add photo to PDF:',
            error
          );

        }

      }

    }

    // --------------------------------------------------------
    // SAVE PDF
    // --------------------------------------------------------

    const safeZone =
      (
        data.zone ||
        'Handover'
      )
        .replace(
          /[^a-z0-9-_ ]/gi,
          ''
        )
        .replace(
          /\s+/g,
          '-'
        );


    if (viewOnly) {
      return pdf.output('blob');
    } else {
      pdf.save(
        `DGSL-${safeZone}-Handover-${today()}.pdf`
      );
    }


  } catch (error) {

    console.error(
      'PDF error:',
      error
    );


    alert(
      'There was a problem creating the PDF.\n\n' +
      error.message
    );

  }

}


// ============================================================
// LOAD LOGO FOR PDF
// ============================================================

function loadLogoForPdf() {

  return new Promise(
    resolve => {

      const img =
        new Image();


      img.onload =
        () => {

          const canvas =
            document.createElement(
              'canvas'
            );


          canvas.width =
            img.naturalWidth;


          canvas.height =
            img.naturalHeight;


          const ctx =
            canvas.getContext(
              '2d'
            );


          ctx.drawImage(
            img,
            0,
            0
          );


          resolve(
            canvas.toDataURL(
              'image/png'
            )
          );

        };


      img.onerror =
        () => {

          console.error(
            `Could not load ${LOGO_FILE}`
          );


          resolve(
            null
          );

        };


      img.src =
        LOGO_FILE;

    }
  );

}


// ============================================================
// LOAD IMAGE FOR PDF
// ============================================================

function loadImageForPdf(
  url
) {

  return new Promise(
    (
      resolve,
      reject
    ) => {

      const img =
        new Image();


      img.crossOrigin =
        'anonymous';


      img.onload =
        () => {

          const canvas =
            document.createElement(
              'canvas'
            );


          canvas.width =
            img.naturalWidth;


          canvas.height =
            img.naturalHeight;


          const ctx =
            canvas.getContext(
              '2d'
            );


          ctx.drawImage(
            img,
            0,
            0
          );


          resolve(
            canvas.toDataURL(
              'image/jpeg',
              0.85
            )
          );

        };


      img.onerror =
        reject;


      img.src =
        url;

    }
  );

}


// ============================================================
// ADD IMAGE TO PDF
// ============================================================

async function addImageToPdf(
  pdf,
  imageData,
  y,
  margin
) {

  if (
    y > 260
  ) {

    pdf.addPage();


    y =
      20;


    const logoData =
      await loadLogoForPdf();


    if (logoData) {

      pdf.addImage(
        logoData,
        'PNG',
        140,
        10,
        55,
        11.1
      );

    }

  }


  const dimensions =
    await getImageDimensions(
      imageData
    );


  const maxWidth =
    80;


  const maxHeight =
    65;


  let width =
    maxWidth;


  let height =
    (
      dimensions.height /
      dimensions.width
    ) *
    width;


  if (
    height >
    maxHeight
  ) {

    height =
      maxHeight;


    width =
      (
        dimensions.width /
        dimensions.height
      ) *
      height;

  }


  if (
    y + height >
    280
  ) {

    pdf.addPage();


    y =
      20;


    const logoData =
      await loadLogoForPdf();


    if (logoData) {

      pdf.addImage(
        logoData,
        'PNG',
        140,
        10,
        55,
        11.1
      );

    }

  }


  pdf.addImage(
    imageData,
    'JPEG',
    margin,
    y,
    width,
    height
  );


  return y +
    height +
    8;

}


// ============================================================
// IMAGE DIMENSIONS
// ============================================================

function getImageDimensions(
  src
) {

  return new Promise(
    resolve => {

      const img =
        new Image();


      img.onload =
        () => {

          resolve({

            width:
              img.width,

            height:
              img.height

          });

        };


      img.src =
        src;

    }
  );

}


// Prevent iOS touch scrolling from leaking out of the PDF viewer.
document.addEventListener(
  'touchmove',
  event => {
    if (!document.body.classList.contains('pdf-dialog-open')) return;

    const viewer = document.getElementById('pdfViewer');
    if (viewer && viewer.contains(event.target)) return;

    event.preventDefault();
  },
  { passive: false }
);


// ============================================================
// PDF VIEWER CLOSE
// ============================================================

$('#downloadPdf').onclick =
  async () => {

    try {
      await generatePdf(false);
    } catch (error) {
      console.error('PDF download error:', error);
      alert('Unable to download the PDF.');
    }

  };


$('#closePdf').onclick =
  () => {

    const pdfDialog =
      $('#pdfDialog');

    pdfDialog.close();
    unlockPdfDialogBackground();
    document.documentElement.classList.remove('pdf-dialog-open');

    $('#pdfViewer').innerHTML = '';

  };
