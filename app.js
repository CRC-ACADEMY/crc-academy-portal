/* CRC Academy Portal. Client data access is protected by the RLS policies in schema.sql. */
(function () {
  "use strict";
  const $ = (s, r) => (r || document).querySelector(s);
  const app = $("#app");
  const modal = $("#modal");
  const toastEl = $("#toast");
  const academyName = { dance: "CRC Dance Academy", shooting: "Chan Air Gun Shooting" };
  const academyColor = { dance: "#ae83ff", shooting: "#ceff64" };
  const navOwner = [
    ["overview", "◈", "Overview"], ["students", "♙", "Students"], ["attendance", "▦", "Attendance"],
    ["tasks", "↗", "Tasks & Reviews"], ["payments", "₹", "Payments"], ["courses", "▷", "Courses & Media"], ["settings", "⌖", "Academies"]
  ];
  const navStudent = [["overview", "◈", "My Overview"], ["attendance", "▦", "Attendance"], ["tasks", "↗", "My Tasks"], ["courses", "▷", "Courses"], ["payments", "₹", "My Fees"]];
  let config = readConfig();
  let client = null;
  let currentUser = null;
  let profile = null;
  let activeView = "overview";
  let academyFilter = "all";
  let calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let selectedAttendanceDate = "";
  let data = emptyData();
  let authMode = "login";
  let toastTimer = 0;
  let reloadTimer = 0;
  let channel = null;
  let busy = false;

  function emptyData() { return { students: [], attendance: [], courses: [], tasks: [], submissions: [], payments: [], performance: [], settings: [], quotes: [] }; }
  function readConfig() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem("crc_supabase_config") || "null"); } catch (_) {}
    const file = window.CRC_CONFIG || {};
    const chosen = saved || file;
    if (!chosen || !chosen.supabaseUrl || !chosen.supabaseAnonKey || chosen.supabaseUrl.includes("YOUR-PROJECT") || chosen.supabaseAnonKey.includes("YOUR-PUBLISHABLE")) return null;
    return chosen;
  }
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c])); }
  function fmtDate(v) { if (!v) return "—"; const d = new Date(v + (String(v).length === 10 ? "T12:00:00" : "")); return isNaN(d) ? "—" : d.toLocaleDateString(undefined, { day:"numeric", month:"short", year:"numeric" }); }
  function dateInput(v) { const d = v ? new Date(v) : new Date(); return d.toLocaleDateString("en-CA"); }
  function money(v, currency) { return new Intl.NumberFormat(undefined, { style:"currency", currency:currency || "INR", maximumFractionDigits:0 }).format(Number(v || 0)); }
  function academyLabel(v) { return academyName[v] || "Academy"; }
  function initials(v) { return String(v || "?").trim().split(/\s+/).slice(0,2).map(x => x[0] || "").join("").toUpperCase(); }
  function safeUrl(v) {
    try { const u = new URL(String(v || "")); return ["http:", "https:"].includes(u.protocol) ? u.href : ""; } catch (_) { return ""; }
  }
  function toast(message, error) {
    toastEl.textContent = message;
    toastEl.classList.toggle("error-box", !!error);
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show", "error-box"), 3400);
  }
  function authRedirectUrl() { return window.location.origin + window.location.pathname; }
  function fail(error) {
    console.error(error);
    toast(error && (error.message || error.error_description) ? (error.message || error.error_description) : String(error || "Something went wrong."), true);
  }
  function setLive(isLive) {
    const el = $("#live-pill");
    if (el) {
      el.classList.toggle("live", !!isLive);
      el.innerHTML = '<span class="live-dot"></span>' + (isLive ? "Live sync" : "Cloud offline");
    }
  }
  function connect() {
    if (!config) { client = null; return false; }
    if (!window.supabase || !window.supabase.createClient) { toast("The Supabase client did not load. Check your connection and reload.", true); return false; }
    client = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey, { auth: { persistSession:true, autoRefreshToken:true, detectSessionInUrl:true } });
    client.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") { authMode = "recover"; currentUser = null; profile = null; render(); }
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") refresh();
      if (event === "SIGNED_OUT") { currentUser = null; profile = null; stopLive(); render(); }
    });
    return true;
  }
  function stopLive() {
    if (channel && client) client.removeChannel(channel);
    channel = null;
    setLive(false);
  }
  function startLive() {
    stopLive();
    if (!client || !profile || profile.status !== "active") return;
    const tables = ["profiles", "academy_settings", "courses", "attendance", "performance_entries", "tasks", "task_submissions", "payments", "quotes"];
    channel = client.channel("crc-live-" + profile.id);
    tables.forEach(table => channel.on("postgres_changes", { event:"*", schema:"public", table }, () => {
      clearTimeout(reloadTimer);
      reloadTimer = setTimeout(refresh, 450);
    }));
    channel.subscribe(status => setLive(status === "SUBSCRIBED"));
  }
  async function signedUrl(bucket, path) {
    if (!path) return "";
    const { data: result, error } = await client.storage.from(bucket).createSignedUrl(path, 1800);
    if (error) return "";
    return result && result.signedUrl || "";
  }
  const qrStoragePrefix = "storage:academy-assets:";
  function qrStoragePath(value) {
    const saved = String(value || "");
    return saved.startsWith(qrStoragePrefix) ? saved.slice(qrStoragePrefix.length) : "";
  }
  async function loadRows(table, queryFn) {
    let q = client.from(table).select("*");
    if (queryFn) q = queryFn(q);
    const { data: rows, error } = await q;
    if (error) throw error;
    return rows || [];
  }
  async function refresh() {
    if (!client || busy) { if (!client) render(); return; }
    busy = true;
    try {
      const { data: auth, error: authError } = await client.auth.getSession();
      if (authError) throw authError;
      currentUser = auth.session ? auth.session.user : null;
      if (!currentUser) { profile = null; data = emptyData(); stopLive(); render(); return; }
      const { data: p, error: pError } = await client.from("profiles").select("*").eq("id", currentUser.id).maybeSingle();
      if (pError) throw pError;
      profile = p;
      if (!profile) { render(); return; }
      if (profile.status !== "active") { stopLive(); render(); return; }
      const owner = profile.role === "owner";
      const academy = profile.academy;
      const jobs = [
        owner ? loadRows("profiles", q => q.eq("role", "student").order("created_at", { ascending:false })) : Promise.resolve([]),
        owner ? loadRows("attendance", q => q.order("class_date", { ascending:false }).limit(500)) : loadRows("attendance", q => q.eq("student_id", profile.id).order("class_date", { ascending:false }).limit(200)),
        owner ? loadRows("courses", q => q.order("created_at", { ascending:false })) : loadRows("courses", q => q.eq("academy", academy).eq("active", true).order("created_at", { ascending:false })),
        owner ? loadRows("tasks", q => q.order("created_at", { ascending:false }).limit(300)) : loadRows("tasks", q => q.eq("student_id", profile.id).order("created_at", { ascending:false })),
        owner ? loadRows("task_submissions", q => q.order("created_at", { ascending:false }).limit(300)) : loadRows("task_submissions", q => q.eq("student_id", profile.id).order("created_at", { ascending:false })),
        owner ? loadRows("payments", q => q.order("submitted_at", { ascending:false }).limit(300)) : loadRows("payments", q => q.eq("student_id", profile.id).order("submitted_at", { ascending:false })),
        owner ? loadRows("performance_entries", q => q.order("created_at", { ascending:false }).limit(300)) : loadRows("performance_entries", q => q.eq("student_id", profile.id).order("created_at", { ascending:false })),
        owner ? loadRows("academy_settings") : loadRows("academy_settings", q => q.eq("academy", academy)),
        loadRows("quotes", q => q.eq("active", true))
      ];
      const [students, attendance, courses, tasks, submissions, payments, performance, settings, quotes] = await Promise.all(jobs);
      data = { students, attendance, courses, tasks, submissions, payments, performance, settings, quotes };
      const receiptRows = owner ? payments.filter(x => x.receipt_path) : payments.filter(x => x.receipt_path);
      await Promise.all(receiptRows.map(async row => { row._receiptUrl = await signedUrl("fee-receipts", row.receipt_path); }));
      await Promise.all(submissions.filter(x => x.storage_path).map(async row => { row._videoUrl = await signedUrl("task-videos", row.storage_path); }));
      await Promise.all(settings.map(async row => {
        const path = qrStoragePath(row.payment_qr_url);
        if (path) row._paymentQrUrl = await signedUrl("academy-assets", path);
      }));
      startLive();
      render();
    } catch (error) {
      fail(error);
      setLive(false);
    } finally { busy = false; }
  }
  function statusBadge(s) { return '<span class="badge ' + esc(String(s || "").toLowerCase()) + '">' + esc(s || "—") + "</span>"; }
  function emptyBox(text) { return '<div class="empty">' + esc(text) + "</div>"; }
  function panel(title, content, extra, subtitle) {
    return '<section class="panel"><div class="panel-head"><div><h2>' + title + "</h2>" + (subtitle ? '<p>' + subtitle + "</p>" : "") + "</div>" + (extra || "") + "</div>" + content + "</section>";
  }
  function settingFor(academy) { return data.settings.find(x => x.academy === academy) || {}; }
  function filteredStudents() { return data.students.filter(s => academyFilter === "all" || s.academy === academyFilter); }
  function sortedQuote() {
    const matches = data.quotes.filter(q => !q.academy || q.academy === (profile && profile.academy));
    if (!matches.length) return { text:"Progress is built one focused repetition at a time.", author:"CRC Training Note" };
    const n = Math.floor(Date.now() / 86400000) % matches.length;
    return matches[n];
  }
  function header() {
    const logo = profile ? safeUrl(settingFor(profile.academy || "dance").logo_url) : "";
    return '<header class="topbar"><a class="brand" href="#" data-action="home"><span class="brand-mark">' + (logo ? '<img src="' + esc(logo) + '" alt="CRC Academy logo">' : "CRC") + '</span><span><span class="brand-name">CRC</span><span class="brand-sub">Academy Portal</span></span></a><div class="top-actions"><span class="live-pill" id="live-pill"><span class="live-dot"></span>Cloud offline</span>' +
      (profile ? '<button class="ghost-btn small" data-action="config">Cloud</button>' : "") +
      (profile && profile.role === "student" ? '<button class="ghost-btn small" data-action="change-password">Password</button>' : "") +
      (profile ? '<button class="ghost-btn small" data-action="logout">Sign out</button>' : '<button class="ghost-btn small" data-action="config">Connect cloud</button>') +
      "</div></header>";
  }
  function render() {
    if (!profile || !currentUser) { renderAuth(); return; }
    document.documentElement.style.setProperty("--accent", profile.academy === "shooting" ? academyColor.shooting : academyColor.dance);
    if (profile.status !== "active") { renderPending(); return; }
    renderDashboard();
  }
  function renderAuth() {
    document.documentElement.style.setProperty("--accent", "var(--violet)");
    const configured = !!client;
    const recovering = authMode === "recover";
    const login = authMode === "login";
    app.innerHTML = '<div class="app-frame">' + header() + '<main class="auth-layout"><section class="hero-copy"><span class="eyebrow">One home · two disciplines</span><h1>Train with <span>purpose.</span><br>Grow with CRC.</h1><p>A clear space for class updates, attendance, coaching notes and fee records. Your academy and owner keep everything in sync.</p><div class="hero-orbit"><div class="hero-art"><div class="art-card dance-art"><span>01 · MOVEMENT</span><svg class="dancer-illustration" viewBox="0 0 100 100" aria-hidden="true"><defs><radialGradient id="danceHalo"><stop offset="0" stop-color="#dbc9ff" stop-opacity=".38"/><stop offset="1" stop-color="#dbc9ff" stop-opacity="0"/></radialGradient><linearGradient id="danceBody" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f4dfff"/><stop offset=".52" stop-color="#c9a5ff"/><stop offset="1" stop-color="#9d72e8"/></linearGradient><linearGradient id="danceDress" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#f0d5ff"/><stop offset=".55" stop-color="#c49bff"/><stop offset="1" stop-color="#8056ce"/></linearGradient></defs><circle class="dance-halo" cx="51" cy="50" r="47"/><path class="dance-trail" d="M11 77c14-10 23-14 34-13m18-28c10 1 17 7 25 15"/><path class="dancer-skirt" d="M49 39c7-3 13-2 18 3 6 6 9 13 17 20-9-2-15 1-20 7-5-6-11-10-19-13-4-2-7-4-10-8 6 0 10-3 14-9z"/><path class="dancer-limb" d="M49 29c-7-2-12-7-16-14-1-2-4-1-3 1 3 10 9 17 18 21"/><path class="dancer-limb" d="M57 28c7-4 12-10 14-18 1-2 4-1 3 1-1 11-7 20-16 25"/><path class="dancer-body" d="M50 25c3-2 7 0 8 3l4 12c-4 5-12 6-18 2l3-12c1-2 1-4 3-5z"/><path class="dancer-limb" d="M47 42c-4 8-9 14-16 20-4 3-8 6-12 8-2 1-1 4 1 3 11-3 22-9 29-18"/><path class="dancer-limb" d="M56 42c2 8 6 15 13 20 4 3 8 4 13 4 2 0 3 3 0 4-12 2-22-2-29-10-5-5-8-11-9-16"/><circle class="dancer-body" cx="54" cy="18" r="5.5"/><path class="dancer-hair" d="M48 17c0-6 4-9 9-8 4 1 6 5 5 9-2-2-4-3-6-3-2 3-4 4-8 4z"/><circle class="dance-glint" cx="80" cy="24" r="1.4"/><path class="dance-glint" d="M20 38v5m-2.5-2.5h5M82 79v4m-2-2h4"/></svg></div><div class="art-card target-art"><span>02 · FOCUS</span><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="37"/><circle cx="50" cy="50" r="24"/><circle cx="50" cy="50" r="11"/><path d="M50 4 V96 M4 50 H96"/></svg></div></div><div class="orbit-copy">Move with intent<b>Dance · focus · form</b></div></div></section>' +
      '<section class="auth-card"><span class="eyebrow">Welcome to CRC</span><h2>' + (recovering ? "Set a new password" : login ? "Sign in to your space" : "Create your student ID") + '</h2><p class="muted">' + (recovering ? "Choose a new password for your CRC account." : login ? "Continue to your academy workspace." : "Your account starts pending owner approval.") + '</p>' +
      (!configured ? '<div class="notice">Connect a Supabase project to enable secure sign-in and live cloud sync. <button class="text-btn" data-action="config">Set up connection →</button></div>' : "") +
      (recovering ? '<button class="text-btn auth-back" type="button" data-action="auth-mode" data-mode="login">← Back to sign in</button>' : '<div class="tabs"><button class="tab-btn ' + (login ? "active" : "") + '" data-action="auth-mode" data-mode="login">Sign in</button><button class="tab-btn ' + (!login ? "active" : "") + '" data-action="auth-mode" data-mode="register">Student registration</button></div>') +
      '<form id="auth-form">' + (!login && !recovering ? '<div class="field"><label for="full_name">Full name</label><input id="full_name" name="full_name" autocomplete="name" required maxlength="90" placeholder="Your name"></div><div class="field"><label for="academy">Academy</label><select id="academy" name="academy" required><option value="dance">CRC Dance Academy</option><option value="shooting">Chan Air Gun Shooting</option></select></div>' : "") +
      (recovering ? '<div class="field"><label for="password">New password</label><input id="password" name="password" type="password" autocomplete="new-password" minlength="8" required placeholder="At least 8 characters"></div><div class="field"><label for="confirm_password">Confirm new password</label><input id="confirm_password" name="confirm_password" type="password" autocomplete="new-password" minlength="8" required placeholder="Type it again"></div>' : '<div class="field"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" required placeholder="you@example.com"></div><div class="field"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="' + (login ? "current-password" : "new-password") + '" minlength="8" required placeholder="At least 8 characters"></div>') +
      '<button class="primary-btn full" type="submit" ' + (!configured ? "disabled" : "") + ">" + (recovering ? "Update password" : login ? "Sign in" : "Create student account") + "</button></form>" +
      (login ? '<div class="auth-shortcuts"><button class="text-btn" type="button" data-action="reset-password">Forgot password?</button><button class="text-btn" type="button" data-action="resend-confirmation">Resend confirmation email</button></div>' : "") +
      '<div class="footer-note">Student accounts can view their own records only. Owners manage academy data.</div></section></main></div>';
  }
  function renderPending() {
    app.innerHTML = '<div class="app-frame">' + header() + '<main class="page-wrap"><section class="auth-card" style="max-width:570px;margin:10vh auto"><span class="eyebrow">Registration received</span><h2>Waiting for owner approval</h2><p class="muted">Your CRC account is saved. An owner needs to activate your student access before attendance, tasks and course details appear.</p><p class="muted">' + esc(profile.email || currentUser.email || "") + "</p><button class=\"ghost-btn\" data-action=\"logout\">Sign out</button></section></main></div>";
  }
  function renderDashboard() {
    const owner = profile.role === "owner";
    document.documentElement.style.setProperty("--accent", owner && academyFilter === "shooting" ? academyColor.shooting : (profile.academy === "shooting" && !owner ? academyColor.shooting : academyColor.dance));
    const items = owner ? navOwner : navStudent;
    if (!items.some(x => x[0] === activeView)) activeView = "overview";
    const nav = items.map(x => '<button class="nav-btn ' + (activeView === x[0] ? "active" : "") + '" data-action="view" data-view="' + x[0] + '"><span class="nav-icon">' + x[1] + '</span><span>' + x[2] + "</span></button>").join("");
    app.innerHTML = '<div class="app-frame">' + header() + '<div class="app-grid"><aside class="sidebar"><div class="side-label">' + (owner ? "Owner workspace" : "Student space") + '</div><nav class="side-nav">' + nav + '</nav><div class="side-profile"><div class="profile-row"><span class="avatar">' + esc(initials(profile.full_name)) + '</span><span><strong>' + esc(profile.full_name) + '</strong><small>' + (owner ? "Owner · CRC" : esc(academyName[profile.academy])) + "</small></span></div></div></aside><main class=\"content\">" +
      (owner ? renderOwnerView() : renderStudentView()) + '</main></div></div>';
  }
  function academyPicker() {
    return '<div class="academy-switch"><button class="' + (academyFilter === "all" ? "active" : "") + '" data-action="academy-filter" data-academy="all">All</button><button class="' + (academyFilter === "dance" ? "active" : "") + '" data-action="academy-filter" data-academy="dance">Dance</button><button class="' + (academyFilter === "shooting" ? "active" : "") + '" data-action="academy-filter" data-academy="shooting">Shooting</button></div>';
  }
  function ownerHeading(title, subtitle, actions) {
    return '<div class="welcome-row"><div><span class="eyebrow">Owner command center</span><h1>' + title + '</h1><p>' + subtitle + '</p></div><div class="title-actions">' + (actions || "") + "</div></div>";
  }
  function studentHeading(title, subtitle, actions) {
    return '<div class="welcome-row"><div><span class="eyebrow">' + esc(academyName[profile.academy]) + '</span><h1>' + title + '</h1><p>' + subtitle + '</p></div><div class="title-actions">' + (actions || "") + "</div></div>";
  }
  function ownerViewTitle() {
    const found = navOwner.find(x => x[0] === activeView);
    return found ? found[2] : "Overview";
  }
  function renderOwnerView() {
    const title = ownerViewTitle();
    const common = ownerHeading(title, activeView === "overview" ? "Your two academies, one clear view." : "Manage students, classes and updates in one place.", academyPicker());
    if (activeView === "overview") return common + ownerOverview();
    if (activeView === "students") return common + ownerStudents();
    if (activeView === "attendance") return common + ownerAttendance();
    if (activeView === "tasks") return common + ownerTasks();
    if (activeView === "payments") return common + ownerPayments();
    if (activeView === "courses") return common + ownerCourses();
    return common + ownerSettings();
  }
  function academyRows(rows) { return academyFilter === "all" ? rows : rows.filter(x => x.academy === academyFilter); }
  function ownerOverview() {
    const students = academyRows(data.students);
    const pendingPay = academyRows(data.payments).filter(x => x.status === "pending").length;
    const pendingTask = academyRows(data.submissions).filter(x => x.status === "pending").length;
    const today = dateInput();
    const present = academyRows(data.attendance).filter(x => x.class_date === today && x.status === "present").length;
    const cards = [["Students", students.filter(x => x.status === "active").length, "active across selected academy"], ["Today present", present, "attendance marks today"], ["Fee reviews", pendingPay, "waiting for your review"], ["Video reviews", pendingTask, "student tasks to check"]];
    const kpis = cards.map(x => '<div class="kpi"><div class="kpi-label">' + x[0] + '</div><div class="kpi-value">' + x[1] + '</div><div class="kpi-note">' + x[2] + "</div></div>").join("");
    const pending = academyRows(data.submissions).filter(x => x.status === "pending").slice(0,5).map(x => {
      const s = data.students.find(y => y.id === x.student_id);
      return '<div class="list-item"><div class="item-main"><strong>' + esc(s ? s.full_name : "Student") + '</strong><small>Task video · ' + esc(fmtDate(x.created_at)) + '</small></div><div class="item-end">' + statusBadge("pending") + '<button class="secondary-btn small" data-action="review-task" data-id="' + x.id + '">Review</button></div></div>';
    }).join("");
    const quote = sortedQuote();
    return '<div class="kpi-grid">' + kpis + '</div><div class="dash-grid">' +
      panel("Needs your attention", pending ? '<div class="list">' + pending + "</div>" : emptyBox("No task videos waiting for review."), '<button class="text-btn" data-action="view" data-view="tasks">Open reviews</button>') +
      '<section class="panel quote-card"><div class="quote-mark">“</div><div class="quote-text">' + esc(quote.text) + '</div><div class="quote-author">' + esc(quote.author || "CRC") + "</div></section></div>" +
      '<div class="section-title">Quick actions</div><div class="quick-stats"><button class="secondary-btn" data-action="open-attendance">Mark attendance</button><button class="secondary-btn" data-action="add-task">Assign student task</button><button class="secondary-btn" data-action="add-course">Add a course video</button><button class="secondary-btn" data-action="add-quote">Add training quote</button></div>' +
      '<div class="section-title">Recent student registrations</div>' + studentTable(students.slice(0,6), false);
  }
  function studentTable(students, showAcademy) {
    if (!students.length) return emptyBox("No student accounts yet. Ask students to register from the sign-in page.");
    const rows = students.map(s => '<tr><td><div class="table-person"><span class="avatar">' + esc(initials(s.full_name)) + '</span><span><strong>' + esc(s.full_name) + '</strong><small>' + esc(s.email) + '</small></span></div></td>' +
      (showAcademy ? "<td>" + esc(academyName[s.academy] || "—") + "</td>" : "") + '<td>' + statusBadge(s.status) + '</td><td>' + esc(fmtDate(s.created_at)) + '</td><td><div class="table-actions">' +
      (s.status === "active" ? '<button class="secondary-btn small" data-action="student-status" data-id="' + s.id + '" data-status="inactive">Pause</button>' : '<button class="primary-btn small" data-action="student-status" data-id="' + s.id + '" data-status="active">Approve</button>') +
      '<button class="secondary-btn small" data-action="award-points" data-id="' + s.id + '">Add points</button></div></td></tr>').join("");
    return '<div class="panel" style="padding:0"><div class="table-wrap"><table><thead><tr><th>Student</th>' + (showAcademy ? "<th>Academy</th>" : "") + "<th>Access</th><th>Joined</th><th>Actions</th></tr></thead><tbody>" + rows + "</tbody></table></div></div>";
  }
  function ownerStudents() {
    return '<div class="panel"><div class="panel-head"><div><h2>Student roster</h2><p>Approve registrations and manage access.</p></div><span class="badge">' + filteredStudents().length + " records</span></div>" + studentTable(filteredStudents(), academyFilter === "all") + "</div>";
  }
  function ownerAttendance() {
    const list = academyRows(data.attendance).slice(0,60);
    const rows = list.map(a => {
      const s = data.students.find(x => x.id === a.student_id);
      return '<tr><td>' + esc(fmtDate(a.class_date)) + '</td><td>' + esc(s ? s.full_name : "Student") + '</td><td>' + esc(academyName[a.academy]) + '</td><td>' + statusBadge(a.status) + '</td><td>' + esc(a.note || "—") + "</td></tr>";
    }).join("");
    return '<div class="panel"><div class="panel-head"><div><h2>Daily attendance</h2><p>Record present, late or absent for a class date.</p></div><div class="table-actions"><button class="secondary-btn small" data-action="bulk-attendance">Mark filtered present</button><button class="primary-btn small" data-action="open-attendance">Mark a student</button></div></div>' +
      (rows ? '<div class="table-wrap"><table><thead><tr><th>Date</th><th>Student</th><th>Academy</th><th>Mark</th><th>Note</th></tr></thead><tbody>' + rows + "</tbody></table></div>" : emptyBox("No attendance has been marked yet.")) + "</div>";
  }
  function ownerTasks() {
    const todo = academyRows(data.submissions);
    const cards = todo.map(s => {
      const student = data.students.find(x => x.id === s.student_id);
      const task = data.tasks.find(x => x.id === s.task_id);
      return '<div class="list-item"><div class="item-main"><strong>' + esc(task ? task.title : "Task submission") + '</strong><small>' + esc(student ? student.full_name : "Student") + " · " + esc(fmtDate(s.created_at)) + '</small>' + (s._videoUrl ? '<small><a href="' + esc(s._videoUrl) + '" target="_blank" rel="noopener">Open submitted video ↗</a></small>' : (s.video_url ? '<small><a href="' + esc(safeUrl(s.video_url)) + '" target="_blank" rel="noopener">Open submitted link ↗</a></small>' : "")) + '</div><div class="item-end">' + statusBadge(s.status) + (s.status === "pending" ? '<button class="secondary-btn small" data-action="review-task" data-id="' + s.id + '">Review</button>' : "") + "</div></div>";
    }).join("");
    const assigned = academyRows(data.tasks).map(t => {
      const s = data.students.find(x => x.id === t.student_id);
      return '<div class="list-item"><div class="item-main"><strong>' + esc(t.title) + '</strong><small>' + esc(s ? s.full_name : "Student") + " · due " + esc(fmtDate(t.due_date)) + '</small></div><div class="item-end"><span class="badge">' + Number(t.points || 0) + " pts</span></div></div>";
    }).join("");
    return '<div class="panel"><div class="panel-head"><div><h2>Assigned tasks</h2><p>Practice plans set for individual students.</p></div><button class="primary-btn small" data-action="add-task">Assign task</button></div>' + (assigned ? '<div class="list">' + assigned + "</div>" : emptyBox("No tasks assigned yet.")) + "</div>" +
      '<div class="panel"><div class="panel-head"><div><h2>Video review queue</h2><p>Approve a task to award its points, or request a redo.</p></div></div>' + (cards ? '<div class="list">' + cards + "</div>" : emptyBox("No video submissions yet.")) + "</div>";
  }
  function ownerPayments() {
    const rows = academyRows(data.payments).map(p => {
      const s = data.students.find(x => x.id === p.student_id);
      const receipt = p._receiptUrl ? '<a href="' + esc(p._receiptUrl) + '" target="_blank" rel="noopener">View file ↗</a>' : "—";
      return '<tr><td>' + esc(fmtDate(p.submitted_at)) + '</td><td>' + esc(s ? s.full_name : "Student") + '</td><td>' + esc(academyName[p.academy]) + '</td><td>' + esc(money(p.amount)) + '</td><td>' + receipt + '</td><td>' + statusBadge(p.status) + '</td><td>' + (p.status === "pending" ? '<div class="table-actions"><button class="primary-btn small" data-action="payment-status" data-id="' + p.id + '" data-status="approved">Approve</button><button class="danger-btn small" data-action="payment-status" data-id="' + p.id + '" data-status="rejected">Reject</button></div>' : esc(p.note || "—")) + "</td></tr>";
    }).join("");
    return '<div class="panel"><div class="panel-head"><div><h2>Fee ledger</h2><p>Review private receipt images and export payment records.</p></div><button class="secondary-btn small" data-action="export-csv">Export CSV</button></div>' +
      (rows ? '<div class="table-wrap"><table><thead><tr><th>Submitted</th><th>Student</th><th>Academy</th><th>Amount</th><th>Receipt</th><th>Status</th><th>Review</th></tr></thead><tbody>' + rows + "</tbody></table></div>" : emptyBox("No payment submissions yet.")) + "</div>";
  }
  function courseCard(c, owner) {
    const pic = safeUrl(c.image_url);
    const title = esc(c.title);
    return '<article class="course-card ' + (c.academy === "shooting" ? "shooting" : "") + '"><div class="course-cover" ' + (pic ? 'style="background-image:linear-gradient(0deg,rgba(0,0,0,.5),transparent),url(&quot;' + esc(pic) + '&quot;)"' : "") + '><div class="course-cover-title">' + title + '</div></div><div class="course-body"><span class="panel-kicker">' + esc(academyName[c.academy]) + '</span><p>' + esc(c.description || "Training course and practice guide.") + '</p><div class="course-foot"><span>' + esc(c.duration || "Course") + (c.fee_amount ? " · " + esc(money(c.fee_amount)) : "") + '</span>' + (c.video_url && safeUrl(c.video_url) ? '<a class="text-btn" href="' + esc(safeUrl(c.video_url)) + '" target="_blank" rel="noopener">Watch ↗</a>' : "") + "</div>" + (owner ? '<div class="table-actions" style="margin-top:12px"><button class="secondary-btn small" data-action="toggle-course" data-id="' + c.id + '" data-active="' + (!c.active) + '">' + (c.active ? "Archive course" : "Publish course") + '</button><button class="danger-btn small" data-action="delete-course" data-id="' + c.id + '">Remove</button></div>' : "") + "</div></article>";
  }
  function ownerCourses() {
    const courses = academyRows(data.courses);
    const quotes = data.quotes.filter(q => academyFilter === "all" || !q.academy || q.academy === academyFilter);
    return '<div class="panel"><div class="panel-head"><div><h2>Course library</h2><p>Add academy videos, course details and image covers.</p></div><button class="primary-btn small" data-action="add-course">+ Add course</button></div>' +
      (courses.length ? '<div class="course-grid">' + courses.map(c => courseCard(c, true)).join("") + "</div>" : emptyBox("No courses yet. Add a course and link a video.")) + "</div>" +
      '<div class="panel"><div class="panel-head"><div><h2>Training quotes</h2><p>Short reminders rotate through the portal.</p></div><button class="secondary-btn small" data-action="add-quote">Add quote</button></div>' +
      (quotes.length ? '<div class="list">' + quotes.map(q => '<div class="list-item"><div class="item-main"><strong>“' + esc(q.text) + '”</strong><small>' + esc(q.author || "CRC") + (q.academy ? " · " + esc(academyName[q.academy]) : " · Both academies") + '</small></div><button class="danger-btn small" data-action="delete-quote" data-id="' + q.id + '">Remove</button></div>').join("") + "</div>" : emptyBox("No custom quotes yet.")) + "</div>";
  }
  function ownerSettings() {
    const cards = ["dance", "shooting"].filter(a => academyFilter === "all" || academyFilter === a).map(a => {
      const s = settingFor(a);
      const mapLink = safeUrl(s.map_url);
      const qr = s._paymentQrUrl || safeUrl(s.payment_qr_url);
      return '<div class="location-card"><div class="panel-head"><div><span class="panel-kicker">' +
        esc(academyName[a]) + '</span><h3>' + esc(s.location || "Location not set") +
        '</h3></div><button class="secondary-btn small" data-action="edit-settings" data-academy="' +
        a + '">Edit</button></div><p><span class="location-mark">◷</span>' +
        esc(s.schedule || "Class schedule not set") + '</p><p><span class="location-mark">₹</span>Monthly fee ' +
        esc(money(s.fee_amount)) + '</p>' +
        (qr ? '<img class="academy-qr-preview" src="' + esc(qr) + '" alt="' + esc(academyName[a]) + ' payment QR code">' : "") +
        (mapLink ? '<a class="text-btn" href="' + esc(mapLink) + '" target="_blank" rel="noopener">Open map ↗</a>' : "") +
        "</div>";
    }).join("");
    const academyPanel = '<div class="panel"><div class="panel-head"><div><h2>Academy locations & fees</h2><p>Set class details, fees and upload a payment QR image for students.</p></div></div><div class="list">' +
      (cards || emptyBox("No academy details.")) + "</div></div>";
    const toolsPanel = '<div class="panel"><div class="panel-head"><div><h2>Owner tools</h2><p>Keep a portable copy of your current data.</p></div></div><div class="quick-stats">' +
      '<button class="secondary-btn" data-action="export-backup">Download JSON backup</button><button class="secondary-btn" data-action="config">Cloud connection</button></div>' +
      '<p class="footer-note">For account removal, use the Supabase Auth dashboard. This portal pauses student access without deleting history.</p></div>';
    return academyPanel + toolsPanel;
  }
  function studentStats() {
    const mineA = data.attendance;
    const present = mineA.filter(x => x.status === "present" || x.status === "late").length;
    const total = mineA.length;
    const rate = total ? Math.round(present / total * 100) : 0;
    const points = data.performance.reduce((sum, x) => sum + Number(x.points || 0), 0) + data.submissions.filter(x => x.status === "approved").reduce((sum, x) => sum + Number(x.awarded_points || 0), 0);
    const pendingPayments = data.payments.filter(x => x.status === "pending").length;
    const cards = [["Attendance", rate + "%", total + " class marks recorded"], ["Performance points", points, "points earned"], ["Tasks", data.tasks.length, "assigned to you"], ["Fee reviews", pendingPayments, "payments waiting for owner"]];
    return '<div class="kpi-grid">' + cards.map(x => '<div class="kpi"><div class="kpi-label">' + x[0] + '</div><div class="kpi-value">' + x[1] + '</div><div class="kpi-note">' + x[2] + "</div></div>").join("") + "</div>";
  }
  function attendanceCalendar(rows) {
    const year = calendarMonth.getFullYear(), month = calendarMonth.getMonth();
    const first = new Date(year, month, 1).getDay();
    const days = new Date(year, month + 1, 0).getDate();
    const monthKey = year + "-" + String(month + 1).padStart(2,"0");
    const records = new Map(rows.map(r => [r.class_date, r]));
    const monthRows = rows.filter(r => String(r.class_date || "").startsWith(monthKey));
    const selectedDate = selectedAttendanceDate.startsWith(monthKey) ? selectedAttendanceDate : (monthRows[0] && monthRows[0].class_date || "");
    const selected = selectedDate ? records.get(selectedDate) : null;
    let cells = ["S","M","T","W","T","F","S"].map(x => '<div class="cal-head" role="columnheader">' + x + "</div>").join("");
    for (let i = 0; i < first; i++) cells += '<div class="cal-day empty" aria-hidden="true"></div>';
    for (let d = 1; d <= days; d++) {
      const key = monthKey + "-" + String(d).padStart(2,"0");
      const record = records.get(key);
      const status = record && record.status || "";
      const label = fmtDate(key) + (status ? ": " + status : ": no attendance mark");
      cells += '<button type="button" class="cal-day ' + esc(status) + (key === selectedDate ? " selected" : "") + '" data-action="calendar-day" data-date="' + key + '" aria-label="' + esc(label) + '" aria-pressed="' + (key === selectedDate) + '">' + d + "</button>";
    }
    const monthLabel = calendarMonth.toLocaleDateString(undefined, { month:"long", year:"numeric" });
    const attended = monthRows.filter(r => r.status === "present" || r.status === "late").length;
    const absent = monthRows.filter(r => r.status === "absent").length;
    const detail = selected
      ? '<div class="calendar-detail"><div class="calendar-detail-head"><strong>' + esc(fmtDate(selected.class_date)) + '</strong>' + statusBadge(selected.status) + '</div><p>' + esc(selected.note || "No coach note for this date.") + '</p></div>'
      : (selectedDate ? '<div class="calendar-detail"><strong>' + esc(fmtDate(selectedDate)) + '</strong><p>No attendance mark recorded for this date.</p></div>' : '<div class="calendar-detail"><p>No attendance marks in this month. Use the arrows to view another month.</p></div>');
    return '<div class="calendar-nav"><button type="button" class="calendar-nav-btn" data-action="calendar-month" data-step="-1" aria-label="Previous month">‹</button><strong>' + esc(monthLabel) + '</strong><button type="button" class="calendar-nav-btn" data-action="calendar-today">This month</button><button type="button" class="calendar-nav-btn" data-action="calendar-month" data-step="1" aria-label="Next month">›</button></div>' +
      '<div class="calendar" role="grid" aria-label="Attendance for ' + esc(monthLabel) + '">' + cells + '</div>' +
      '<div class="calendar-legend"><span><i class="present"></i> Present</span><span><i class="late"></i> Late</span><span><i class="absent"></i> Absent</span></div>' +
      '<p class="calendar-summary">' + attended + ' attended' + (absent ? ' · ' + absent + ' absent' : "") + '</p>' + detail;
  }
  function studentOverview() {
    const quote = sortedQuote();
    const today = data.attendance.find(x => x.class_date === dateInput());
    const set = settingFor(profile.academy);
    const tasks = data.tasks.slice(0,4).map(t => '<div class="list-item"><div class="item-main"><strong>' + esc(t.title) + '</strong><small>Due ' + esc(fmtDate(t.due_date)) + '</small></div><div class="item-end"><span class="badge">' + Number(t.points || 0) + " pts</span></div></div>").join("");
    const loc = '<div class="location-card"><span class="panel-kicker">Your next session</span><h3 style="margin-top:8px">' + esc(set.location || "Ask your academy owner for the class location") + '</h3><p>' + esc(set.schedule || "Class time has not been added yet.") + "</p>" + (set.map_url && safeUrl(set.map_url) ? '<a href="' + esc(safeUrl(set.map_url)) + '" target="_blank" rel="noopener" class="text-btn">Open class map ↗</a>' : "") + "</div>";
    return studentHeading("Good to see you, " + esc(profile.full_name.split(/\s+/)[0]) + ".", "Your training progress and academy updates, together.", today ? statusBadge(today.status) : "") +
      studentStats() + '<div class="dash-grid">' +
      panel("Attendance calendar", attendanceCalendar(data.attendance), "", "Select a date to see its mark and coach note") +
      '<section class="panel quote-card"><div class="quote-mark">“</div><div class="quote-text">' + esc(quote.text) + '</div><div class="quote-author">' + esc(quote.author || "CRC Training Note") + "</div></section></div>" +
      '<div class="dash-grid" style="margin-top:14px">' + panel("My assigned tasks", tasks ? '<div class="list">' + tasks + "</div>" : emptyBox("No tasks assigned. Your coach will add them here."), '<button class="text-btn" data-action="view" data-view="tasks">View tasks</button>') + panel("Class location", loc) + "</div>" +
      '<div class="panel" style="margin-top:14px"><div class="panel-head"><div><h2>Performance notes</h2><p>Points and coaching updates from your owner.</p></div></div>' +
      (data.performance.length ? '<div class="list">' + data.performance.slice(0,5).map(x => '<div class="list-item"><div class="item-main"><strong>' + esc(x.title) + '</strong><small>' + esc(x.details || "Coach update") + " · " + esc(fmtDate(x.created_at)) + '</small></div><span class="badge approved">+' + Number(x.points || 0) + " pts</span></div>").join("") + "</div>" : emptyBox("Your owner has not added a performance note yet.")) + "</div>";
  }
  function studentAttendance() {
    const set = settingFor(profile.academy);
    const rows = data.attendance.map(a => '<tr><td>' + esc(fmtDate(a.class_date)) + '</td><td>' + statusBadge(a.status) + '</td><td>' + esc(a.note || "—") + "</td></tr>").join("");
    return studentHeading("My attendance", "Every mark recorded by your academy owner.") +
      '<div class="dash-grid">' + panel("Marked calendar", attendanceCalendar(data.attendance), "", "Browse months and select a date for its attendance details") +
      panel("Class location", '<div class="location-card"><h3>' + esc(set.location || "Location not set") + '</h3><p>' + esc(set.schedule || "Schedule not set") + "</p>" + (set.map_url && safeUrl(set.map_url) ? '<a class="text-btn" href="' + esc(safeUrl(set.map_url)) + '" target="_blank" rel="noopener">Open class map ↗</a>' : "") + "</div>") + "</div>" +
      '<div class="panel" style="margin-top:14px"><div class="panel-head"><div><h2>Attendance history</h2><p>' + data.attendance.length + " recorded marks</p></div></div>" + (rows ? '<div class="table-wrap"><table><thead><tr><th>Class date</th><th>Mark</th><th>Coach note</th></tr></thead><tbody>' + rows + "</tbody></table></div>" : emptyBox("Your attendance record will appear here.")) + "</div>";
  }
  function studentTasks() {
    const items = data.tasks.map(t => {
      const sub = data.submissions.filter(x => x.task_id === t.id).sort((a,b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
      return '<div class="list-item"><div class="item-main"><strong>' + esc(t.title) + '</strong><small>' + esc(t.instructions || "Practice this task and submit a video for review.") + '</small><small>Due ' + esc(fmtDate(t.due_date)) + " · " + Number(t.points || 0) + " points</small>" + (sub && sub.feedback ? '<small>Coach: ' + esc(sub.feedback) + "</small>" : "") + '</div><div class="item-end">' + (sub ? statusBadge(sub.status) : '<span class="badge">Not submitted</span>') + (sub && sub.status === "pending" ? "" : '<button class="secondary-btn small" data-action="submit-task" data-id="' + t.id + '">' + (sub ? "Submit again" : "Submit video") + "</button>") + "</div></div>";
    }).join("");
    return studentHeading("My assigned tasks", "Share a practice video link or upload a short clip for your coach.") + panel("Practice plan", items ? '<div class="list">' + items + "</div>" : emptyBox("Your owner has not assigned a task yet."));
  }
  function studentCourses() {
    const set = settingFor(profile.academy);
    const courses = data.courses;
    return studentHeading("Courses & media", "Your academy’s course information and lesson links.") +
      (courses.length ? '<div class="course-grid">' + courses.map(c => courseCard(c,false)).join("") + "</div>" : emptyBox("Your academy has not published a course yet.")) +
      '<div class="panel" style="margin-top:14px"><div class="panel-head"><div><h2>Class details</h2><p>' + esc(academyName[profile.academy]) + "</p></div></div><div class=\"location-card\"><h3>" + esc(set.location || "Location not set") + '</h3><p>' + esc(set.schedule || "Schedule not set") + '</p>' + (set.map_url && safeUrl(set.map_url) ? '<a class="text-btn" href="' + esc(safeUrl(set.map_url)) + '" target="_blank" rel="noopener">Open class map ↗</a>' : "") + "</div></div>";
  }
  function studentPayments() {
    const set = settingFor(profile.academy);
    const qr = set._paymentQrUrl || safeUrl(set.payment_qr_url);
    const rows = data.payments.map(p => '<div class="list-item"><div class="item-main"><strong>' + esc(money(p.amount)) + " · " + esc(fmtDate(p.submitted_at)) + '</strong><small>' + esc(p.note || "Fee payment") + '</small></div><div class="item-end">' + statusBadge(p.status) + "</div></div>").join("");
    const qrBlock = qr ? '<div class="location-card"><span class="panel-kicker">Academy payment QR</span><p>Scan the payment code supplied by your academy. Then submit the receipt for owner review.</p><img src="' + esc(qr) + '" alt="Academy fee payment QR code" style="display:block;max-width:190px;max-height:190px;object-fit:contain;border-radius:10px;background:#fff;padding:8px;margin:12px 0"><a href="' + esc(qr) + '" target="_blank" rel="noopener" class="primary-btn small">Open payment QR ↗</a></div>' : '<div class="notice">Your academy has not added a payment QR link yet. Ask the owner for payment instructions.</div>';
    return studentHeading("My fee records", "Submit your payment receipt and see approval updates.") +
      '<div class="dash-grid">' + panel("Pay your academy", qrBlock, '<button class="primary-btn small" data-action="submit-payment">Submit a receipt</button>') +
      panel("Your payment history", rows ? '<div class="list">' + rows + "</div>" : emptyBox("No fee submissions yet.")) + "</div>";
  }
  function renderStudentView() {
    if (activeView === "overview") return studentOverview();
    if (activeView === "attendance") return studentAttendance();
    if (activeView === "tasks") return studentTasks();
    if (activeView === "courses") return studentCourses();
    return studentPayments();
  }
  function field(label, name, type, value, opts) {
    opts = opts || {};
    const id = "f-" + name;
    if (opts.select) {
      return '<div class="field"><label for="' + id + '">' + label + '</label><select id="' + id + '" name="' + name + '" ' + (opts.required === false ? "" : "required") + ">" + opts.select.map(o => '<option value="' + esc(o[0]) + '" ' + (String(value || "") === String(o[0]) ? "selected" : "") + ">" + esc(o[1]) + "</option>").join("") + "</select></div>";
    }
    const isArea = type === "textarea";
    return '<div class="field"><label for="' + id + '">' + label + "</label>" + (isArea ? '<textarea id="' + id + '" name="' + name + '" ' + (opts.required === false ? "" : "required") + ">" + esc(value || "") + "</textarea>" : '<input id="' + id + '" name="' + name + '" type="' + (type || "text") + '" value="' + esc(value || "") + '" ' + (opts.required === false ? "" : "required") + (opts.accept ? ' accept="' + opts.accept + '"' : "") + (opts.max ? ' maxlength="' + opts.max + '"' : "") + (opts.min ? ' min="' + opts.min + '"' : "") + (opts.step ? ' step="' + opts.step + '"' : "") + ">") + "</div>";
  }
  function showModal(title, subtitle, body, submitText) {
    modal.innerHTML = '<div class="modal-inner"><div class="modal-head"><div><h2>' + title + '</h2><p>' + (subtitle || "") + '</p></div><button type="button" class="modal-close" data-action="close-modal" aria-label="Close">×</button></div><form id="modal-form">' + body + '<div class="form-actions"><button type="button" class="ghost-btn" data-action="close-modal">Cancel</button><button class="primary-btn" type="submit">' + (submitText || "Save") + "</button></div></form></div>";
    modal.showModal();
  }
  function formValues(form) { return Object.fromEntries(new FormData(form).entries()); }
  async function submitAuth(form) {
    if (!client) { toast("Connect your cloud project first.", true); return; }
    const v = formValues(form);
    const wasRecovering = authMode === "recover";
    try {
      if (authMode === "recover") {
        if (v.password !== v.confirm_password) { toast("The passwords do not match.", true); return; }
        const { error } = await client.auth.updateUser({ password:v.password });
        if (error) throw error;
        authMode = "login";
        await client.auth.signOut();
        toast("Password updated. Sign in with your new password.");
      } else if (authMode === "login") {
        const { error } = await client.auth.signInWithPassword({ email:v.email.trim(), password:v.password });
        if (error) throw error;
      } else {
        const { data: result, error } = await client.auth.signUp({ email:v.email.trim(), password:v.password, options:{ data:{ full_name:v.full_name.trim(), academy:v.academy }, emailRedirectTo:authRedirectUrl() } });
        if (error) throw error;
        if (result.user && !result.session) toast("Check your email to confirm the account. Then sign in; owner approval is also required.");
        else toast("Account created. Your owner will approve access.");
        authMode = "login";
      }
      if (!wasRecovering) await refresh();
      else render();
    } catch (error) { fail(error); }
  }
  async function sendPasswordReset() {
    const emailEl = $("#email");
    const email = emailEl && emailEl.value.trim();
    if (!email) { if (emailEl) emailEl.focus(); toast("Enter your email address first.", true); return; }
    if (!client) { toast("Connect your cloud project first.", true); return; }
    const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo:authRedirectUrl() });
    if (error) throw error;
    toast("If that account exists, a password reset link is on its way.");
  }
  async function resendConfirmation() {
    const emailEl = $("#email");
    const email = emailEl && emailEl.value.trim();
    if (!email) { if (emailEl) emailEl.focus(); toast("Enter your email address first.", true); return; }
    if (!client) { toast("Connect your cloud project first.", true); return; }
    const { error } = await client.auth.resend({ type:"signup", email, options:{ emailRedirectTo:authRedirectUrl() } });
    if (error) throw error;
    toast("If the account is awaiting confirmation, a new email is on its way.");
  }
  function openConfig() {
    const url = config ? config.supabaseUrl : "";
    const key = config ? config.supabaseAnonKey : "";
    showModal("Connect real-time cloud", "Paste your Supabase project URL and publishable key. Keep the service role key private.", field("Project URL", "url", "url", url) + field("Publishable / anon key", "key", "text", key) + '<div class="notice">This browser stores the public project URL and publishable key locally. Student data remains protected by the database policies in schema.sql.</div>', "Connect & save");
    $("#modal-form").dataset.type = "cloud";
  }
  async function saveConfig(v) {
    const supabaseUrl = safeUrl(v.url);
    if (!supabaseUrl || !v.key || v.key.length < 15) { toast("Enter a valid Supabase Project URL and publishable key.", true); return; }
    config = { supabaseUrl, supabaseAnonKey:v.key.trim() };
    localStorage.setItem("crc_supabase_config", JSON.stringify(config));
    modal.close();
    if (connect()) { toast("Cloud connection saved. Sign in or create a student ID."); await refresh(); }
  }
  async function submitSettings(form, v) {
    const file = form.querySelector('input[name="payment_qr_file"]').files[0];
    let paymentQrUrl = String(v.payment_qr_url || "").trim() || String(v.payment_qr_existing || "").trim() || null;
    if (v.clear_payment_qr) paymentQrUrl = null;
    if (file) {
      const extensions = { "image/png":"png", "image/jpeg":"jpg", "image/webp":"webp" };
      const extension = extensions[file.type];
      if (!extension) throw new Error("Choose a PNG, JPG or WEBP QR image.");
      if (file.size > 2 * 1024 * 1024) throw new Error("The QR image must be 2 MB or smaller.");
      const token = window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2);
      const path = v.academy + "/payment-qr-" + token + "." + extension;
      const { error: uploadError } = await client.storage.from("academy-assets").upload(path, file, { contentType:file.type, cacheControl:"3600", upsert:false });
      if (uploadError) throw uploadError;
      paymentQrUrl = qrStoragePrefix + path;
    }
    const row = { academy:v.academy, location:v.location.trim(), schedule:v.schedule.trim(), map_url:v.map_url.trim() || null, fee_amount:Number(v.fee_amount || 0), fee_currency:v.fee_currency || "INR", payment_qr_url:paymentQrUrl, logo_url:v.logo_url.trim() || null };
    const { error } = await client.from("academy_settings").upsert(row, { onConflict:"academy" });
    if (error) throw error;
    modal.close(); toast("Academy details updated."); await refresh();
  }
  async function submitCourse(v) {
    const row = { academy:v.academy, title:v.title.trim(), description:v.description.trim(), video_url:v.video_url.trim() || null, image_url:v.image_url.trim() || null, duration:v.duration.trim() || null, fee_amount:v.fee_amount ? Number(v.fee_amount) : null, active:true };
    const { error } = await client.from("courses").insert(row);
    if (error) throw error;
    modal.close(); toast("Course published."); await refresh();
  }
  async function submitTask(v) {
    const student = data.students.find(s => s.id === v.student_id);
    if (!student) throw new Error("Choose a student.");
    const row = { academy:student.academy, student_id:v.student_id, title:v.title.trim(), instructions:v.instructions.trim(), due_date:v.due_date || null, points:Number(v.points || 0) };
    const { error } = await client.from("tasks").insert(row);
    if (error) throw error;
    modal.close(); toast("Task assigned."); await refresh();
  }
  async function submitAttendance(v) {
    const student = data.students.find(s => s.id === v.student_id);
    if (!student) throw new Error("Choose a student.");
    const row = { student_id:v.student_id, academy:student.academy, class_date:v.class_date, status:v.status, note:v.note.trim() || null, marked_by:currentUser.id };
    const { error } = await client.from("attendance").upsert(row, { onConflict:"student_id,class_date" });
    if (error) throw error;
    modal.close(); toast("Attendance saved."); await refresh();
  }
  async function bulkAttendance() {
    const date = dateInput();
    const students = filteredStudents().filter(s => s.status === "active");
    if (!students.length) { toast("No active students in this filter.", true); return; }
    const rows = students.map(s => ({ student_id:s.id, academy:s.academy, class_date:date, status:"present", marked_by:currentUser.id }));
    const { error } = await client.from("attendance").upsert(rows, { onConflict:"student_id,class_date" });
    if (error) throw error;
    toast("Marked " + students.length + " students present.");
    await refresh();
  }
  async function submitTaskVideo(form) {
    const v = formValues(form);
    let storage_path = null;
    const file = form.elements.video_file.files[0];
    if (file) {
      if (file.size > 55 * 1024 * 1024) throw new Error("Choose a video under 55 MB.");
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
      storage_path = currentUser.id + "/" + crypto.randomUUID() + "-" + safeName;
      const { error: upError } = await client.storage.from("task-videos").upload(storage_path, file, { contentType:file.type, upsert:false });
      if (upError) throw upError;
    }
    if (!storage_path && !safeUrl(v.video_url)) throw new Error("Add a valid video link or choose a video file.");
    const { error } = await client.from("task_submissions").insert({ task_id:v.task_id, student_id:profile.id, video_url:safeUrl(v.video_url) || null, storage_path, student_note:v.student_note.trim() || null, status:"pending" });
    if (error) throw error;
    modal.close(); toast("Video sent to your owner for review."); await refresh();
  }
  async function submitPayment(form) {
    const v = formValues(form);
    const file = form.elements.receipt.files[0];
    if (!file) throw new Error("Choose a receipt image or PDF.");
    if (file.size > 9 * 1024 * 1024) throw new Error("Receipt file must be under 9 MB.");
    const path = currentUser.id + "/" + crypto.randomUUID() + "-" + file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
    const { error: upError } = await client.storage.from("fee-receipts").upload(path, file, { contentType:file.type, upsert:false });
    if (upError) throw upError;
    const { error } = await client.from("payments").insert({ student_id:profile.id, academy:profile.academy, amount:Number(v.amount), receipt_path:path, note:v.note.trim() || "Fee payment", status:"pending" });
    if (error) throw error;
    modal.close(); toast("Receipt submitted for owner review."); await refresh();
  }
  async function reviewSubmission(id, status, feedback) {
    const row = data.submissions.find(x => x.id === id);
    const task = data.tasks.find(x => x.id === row.task_id);
    const values = { status, feedback:feedback.trim() || null, reviewed_at:new Date().toISOString(), awarded_points:status === "approved" ? Number(task && task.points || 0) : 0 };
    const { error } = await client.from("task_submissions").update(values).eq("id", id);
    if (error) throw error;
    modal.close(); toast(status === "approved" ? "Task verified and points awarded." : "Redo requested."); await refresh();
  }
  async function paymentStatus(id, status, note) {
    const { error } = await client.from("payments").update({ status, note:note || (status === "approved" ? "Payment approved" : "Please check receipt details"), reviewed_at:new Date().toISOString() }).eq("id", id);
    if (error) throw error;
    modal.close(); toast("Payment review saved."); await refresh();
  }
  async function addPerformance(id, form) {
    const v = formValues(form);
    const student = data.students.find(x => x.id === id);
    const { error } = await client.from("performance_entries").insert({ student_id:id, academy:student.academy, title:v.title.trim(), details:v.details.trim(), points:Number(v.points || 0), created_by:currentUser.id });
    if (error) throw error;
    modal.close(); toast("Performance points added."); await refresh();
  }
  async function addQuote(v) {
    const { error } = await client.from("quotes").insert({ text:v.text.trim(), author:v.author.trim() || "CRC", academy:v.academy || null, active:true, created_by:currentUser.id });
    if (error) throw error;
    modal.close(); toast("Quote added."); await refresh();
  }
  async function handleForm(event) {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    event.preventDefault();
    try {
      if (form.id === "auth-form") { await submitAuth(form); return; }
      const v = formValues(form);
      if (form.dataset.type === "cloud") await saveConfig(v);
      else if (form.dataset.type === "settings") await submitSettings(form, v);
      else if (form.dataset.type === "course") await submitCourse(v);
      else if (form.dataset.type === "task") await submitTask(v);
      else if (form.dataset.type === "attendance") await submitAttendance(v);
      else if (form.dataset.type === "student-task") await submitTaskVideo(form);
      else if (form.dataset.type === "payment") await submitPayment(form);
      else if (form.dataset.type === "review-task") await reviewSubmission(v.submission_id, v.status, v.feedback);
      else if (form.dataset.type === "review-payment") await paymentStatus(v.payment_id, v.status, v.note);
      else if (form.dataset.type === "performance") await addPerformance(v.student_id, form);
      else if (form.dataset.type === "quote") await addQuote(v);
      else if (form.dataset.type === "change-password") {
        if (v.password.length < 8) throw new Error("Use a password with at least 8 characters.");
        if (v.password !== v.confirm_password) throw new Error("The passwords do not match.");
        const { error } = await client.auth.updateUser({password:v.password});
        if (error) throw error;
        modal.close(); toast("Password updated.");
      }
    } catch (error) { fail(error); }
  }
  function modalSettings(a) {
    const s = settingFor(a);
    showModal("Academy setup", academyName[a], '<input type="hidden" name="academy" value="' + a + '">' + field("Class location", "location", "text", s.location || "", {required:false}) + field("Days & class time", "schedule", "text", s.schedule || "", {required:false}) + field("Google Maps link", "map_url", "url", s.map_url || "", {required:false}) +
      '<div class="form-grid">' + field("Monthly fee", "fee_amount", "number", s.fee_amount || "", {required:false,min:"0",step:"1"}) + field("Currency", "fee_currency", "text", s.fee_currency || "INR", {required:false}) + "</div>" +
      '<input type="hidden" name="payment_qr_existing" value="' + esc(s.payment_qr_url || "") + '">' +
      field("Upload payment QR image", "payment_qr_file", "file", "", {required:false,accept:"image/png,image/jpeg,image/webp"}) +
      field("Or use an image URL", "payment_qr_url", "url", safeUrl(s.payment_qr_url), {required:false}) +
      '<label class="qr-clear-option"><input type="checkbox" name="clear_payment_qr" value="true"> Remove the current payment QR</label>' +
      field("Academy logo image URL", "logo_url", "url", s.logo_url || "", {required:false}) + '<div class="notice">Uploaded QR images are private and visible to active students in this academy. Use PNG, JPG or WEBP up to 2 MB.</div>', "Save academy");
    $("#modal-form").dataset.type = "settings";
  }
  function modalCourse() {
    showModal("Add a course", "Publish a course description, a video link and an optional cover image.", '<div class="form-grid">' +
      field("Academy", "academy", "", "dance", {select:[["dance","CRC Dance Academy"],["shooting","Chan Air Gun Shooting"]]}) + field("Duration / level", "duration", "text", "", {required:false}) + "</div>" +
      field("Course title", "title", "text", "") + field("Description", "description", "textarea", "") +
      field("Lesson video URL", "video_url", "url", "", {required:false}) + field("Cover image URL", "image_url", "url", "", {required:false}) + field("Course fee", "fee_amount", "number", "", {required:false,min:"0",step:"1"}), "Publish course");
    $("#modal-form").dataset.type = "course";
  }
  function modalTask() {
    const students = filteredStudents().filter(s => s.status === "active");
    showModal("Assign a practice task", "Tasks belong to one student and one academy.", '<div class="form-grid">' +
      field("Student", "student_id", "", "", {select:students.map(s => [s.id,s.full_name + " · " + academyName[s.academy]])}) + field("Due date", "due_date", "date", dateInput(), {required:false}) + "</div>" +
      field("Task title", "title", "text", "") + field("Instructions", "instructions", "textarea", "") +
      field("Points", "points", "number", "10", {min:"0",step:"1"}), "Assign task");
    $("#modal-form").dataset.type = "task";
  }
  function modalAttendance() {
    const students = filteredStudents().filter(s => s.status === "active");
    showModal("Mark attendance", "Attendance updates are visible to that student immediately.", '<div class="form-grid">' +
      field("Student", "student_id", "", "", {select:students.map(s => [s.id,s.full_name + " · " + academyName[s.academy]])}) + field("Date", "class_date", "date", dateInput()) + "</div>" +
      field("Mark", "status", "", "present", {select:[["present","Present"],["late","Late"],["absent","Absent"]]}) + field("Coach note", "note", "text", "", {required:false}), "Save attendance");
    $("#modal-form").dataset.type = "attendance";
  }
  function modalSubmitTask(id) {
    const task = data.tasks.find(x => x.id === id);
    showModal("Submit a practice video", esc(task && task.title || "Task"), '<input type="hidden" name="task_id" value="' + esc(id) + '">' +
      field("Video URL", "video_url", "url", "", {required:false}) + field("Or upload a short video", "video_file", "file", "", {required:false,accept:"video/*"}) +
      field("Note for your coach", "student_note", "textarea", "", {required:false}) + '<div class="notice">Uploads are private to your account and the academy owner. Maximum 55 MB per clip.</div>', "Send for review");
    $("#modal-form").dataset.type = "student-task";
  }
  function modalPayment() {
    const set = settingFor(profile.academy);
    showModal("Submit a fee receipt", academyName[profile.academy], field("Amount paid", "amount", "number", set.fee_amount || "", {min:"1",step:"1"}) +
      field("Receipt image or PDF", "receipt", "file", "", {accept:"image/png,image/jpeg,image/webp,application/pdf"}) + field("Payment note", "note", "text", "Monthly fee", {required:false}) +
      '<div class="notice">The receipt image is private and available to the academy owner for review.</div>', "Submit receipt");
    $("#modal-form").dataset.type = "payment";
  }
  function modalReviewTask(id) {
    const row = data.submissions.find(x => x.id === id);
    const task = row && data.tasks.find(x => x.id === row.task_id);
    const points = task ? Number(task.points || 0) : 0;
    showModal("Review task video", "Approve to award " + points + " points, or request another attempt.", '<input type="hidden" name="submission_id" value="' + esc(id) + '">' +
      '<div class="notice">Video link: ' + (row._videoUrl ? '<a target="_blank" rel="noopener" href="' + esc(row._videoUrl) + '">Open private video ↗</a>' : (safeUrl(row.video_url) ? '<a target="_blank" rel="noopener" href="' + esc(safeUrl(row.video_url)) + '">Open submitted link ↗</a>' : "No video attached")) + "</div>" +
      field("Review result", "status", "", "approved", {select:[["approved","Verify & award points"],["redo","Request redo"]]}) + field("Feedback for student", "feedback", "textarea", "", {required:false}), "Save review");
    $("#modal-form").dataset.type = "review-task";
  }
  function modalReviewPayment(id) {
    const p = data.payments.find(x => x.id === id);
    showModal("Review fee submission", money(p.amount) + " · " + fmtDate(p.submitted_at), '<input type="hidden" name="payment_id" value="' + esc(id) + '">' +
      (p._receiptUrl ? '<div class="notice"><a href="' + esc(p._receiptUrl) + '" target="_blank" rel="noopener">View private receipt file ↗</a></div>' : "") +
      field("Result", "status", "", "approved", {select:[["approved","Approve payment"],["rejected","Reject payment"]]}) + field("Message", "note", "text", "", {required:false}), "Save review");
    $("#modal-form").dataset.type = "review-payment";
  }
  function modalPerformance(id) {
    const s = data.students.find(x => x.id === id);
    showModal("Add a performance entry", s ? s.full_name : "Student", '<input type="hidden" name="student_id" value="' + esc(id) + '">' + field("Achievement", "title", "text", "") + field("Coach note", "details", "textarea", "", {required:false}) +
      field("Points", "points", "number", "5", {min:"0",step:"1"}), "Save performance");
    $("#modal-form").dataset.type = "performance";
  }
  function modalQuote() {
    showModal("Add a training quote", "It can appear for one academy or both.", field("Quote", "text", "textarea", "") + field("Attribution", "author", "text", "CRC", {required:false}) +
      field("Show in", "academy", "", "", {select:[["","Both academies"],["dance","CRC Dance Academy"],["shooting","Chan Air Gun Shooting"]]}), "Add quote");
    $("#modal-form").dataset.type = "quote";
  }
  function modalPassword() {
    showModal("Change password", "Use at least 8 characters. This updates your CRC login.", field("New password", "password", "password", "", {min:"8"}) + field("Confirm new password", "confirm_password", "password", "", {min:"8"}), "Update password");
    $("#modal-form").dataset.type = "change-password";
  }
  function exportCsv() {
    const rows = academyRows(data.payments);
    const matrix = [["submitted_at","student","academy","amount","status","note"]].concat(rows.map(p => {
      const s = data.students.find(x => x.id === p.student_id);
      return [p.submitted_at, s ? s.full_name : "", academyName[p.academy] || "", p.amount, p.status, p.note || ""];
    }));
    const csv = matrix.map(row => row.map(v => '"' + String(v == null ? "" : v).replace(/"/g,'""') + '"').join(",")).join("\r\n");
    download("crc-fee-ledger.csv", csv, "text/csv");
  }
  function download(name, content, type) {
    const blob = new Blob([content], {type});
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function exportBackup() {
    const copy = JSON.stringify({ exported_at:new Date().toISOString(), students:data.students, attendance:data.attendance, courses:data.courses, tasks:data.tasks, submissions:data.submissions, payments:data.payments, performance:data.performance, settings:data.settings, quotes:data.quotes }, null, 2);
    download("crc-portal-backup.json", copy, "application/json");
  }
  async function onClick(event) {
    const target = event.target.closest("[data-action]");
    if (!target) return;
    const action = target.dataset.action;
    try {
      if (action === "auth-mode") { authMode = target.dataset.mode; render(); }
      else if (action === "reset-password") await sendPasswordReset();
      else if (action === "resend-confirmation") await resendConfirmation();
      else if (action === "config") openConfig();
      else if (action === "change-password") modalPassword();
      else if (action === "close-modal") modal.close();
      else if (action === "logout") { if (client) await client.auth.signOut(); }
      else if (action === "view") { activeView = target.dataset.view; render(); }
      else if (action === "calendar-month") { calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + Number(target.dataset.step || 0), 1); selectedAttendanceDate = ""; render(); }
      else if (action === "calendar-today") { calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1); selectedAttendanceDate = ""; render(); }
      else if (action === "calendar-day") { selectedAttendanceDate = target.dataset.date || ""; render(); }
      else if (action === "home") { event.preventDefault(); activeView = "overview"; render(); }
      else if (action === "academy-filter") { academyFilter = target.dataset.academy; render(); }
      else if (action === "edit-settings") modalSettings(target.dataset.academy);
      else if (action === "add-course") modalCourse();
      else if (action === "add-task") modalTask();
      else if (action === "open-attendance") modalAttendance();
      else if (action === "bulk-attendance") await bulkAttendance();
      else if (action === "submit-task") modalSubmitTask(target.dataset.id);
      else if (action === "submit-payment") modalPayment();
      else if (action === "review-task") modalReviewTask(target.dataset.id);
      else if (action === "review-payment") modalReviewPayment(target.dataset.id);
      else if (action === "add-quote") modalQuote();
      else if (action === "award-points") modalPerformance(target.dataset.id);
      else if (action === "export-csv") exportCsv();
      else if (action === "export-backup") exportBackup();
      else if (action === "student-status") {
        const next = target.dataset.status;
        const { error } = await client.from("profiles").update({status:next}).eq("id", target.dataset.id);
        if (error) throw error;
        toast(next === "active" ? "Student access approved." : "Student access paused."); await refresh();
      } else if (action === "payment-status") await paymentStatus(target.dataset.id, target.dataset.status, target.dataset.status === "approved" ? "Payment approved" : "Please check receipt details");
      else if (action === "toggle-course") {
        const { error } = await client.from("courses").update({active:target.dataset.active === "true"}).eq("id", target.dataset.id);
        if (error) throw error;
        toast(target.dataset.active === "true" ? "Course published." : "Course archived."); await refresh();
      } else if (action === "delete-course") {
        if (!confirm("Remove this course from the portal?")) return;
        const { error } = await client.from("courses").delete().eq("id", target.dataset.id);
        if (error) throw error;
        toast("Course removed."); await refresh();
      } else if (action === "delete-quote") {
        const { error } = await client.from("quotes").delete().eq("id", target.dataset.id);
        if (error) throw error;
        toast("Quote removed."); await refresh();
      }
    } catch (error) { fail(error); }
  }
  app.addEventListener("click", onClick);
  app.addEventListener("submit", handleForm);
  modal.addEventListener("click", onClick);
  modal.addEventListener("cancel", event => { event.preventDefault(); modal.close(); });
  modal.addEventListener("click", event => {
    if (event.target === modal) modal.close();
  });
  modal.addEventListener("submit", handleForm);
  connect();
  render();
  if (client) refresh();
})();
