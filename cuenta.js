/* =====================================================================
   Pizarra de Pronósticos · Cuentas de usuario (Supabase)
   Inicio de sesión, perfil, favoritos, pronósticos guardados con su
   resultado, combos guardados y ajustes sincronizados entre dispositivos.
   Se carga después del script principal y usa sus funciones y datos.
   ===================================================================== */
(function () {
  const SB_URL = 'https://edakacexwwrwehbampcd.supabase.co';
  const SB_KEY = 'sb_publishable_0QwuqQiUih5iM7Qe4nHuxA_1GlDylpf';   // clave pública: protegida por las reglas de la base de datos
  if (!window.supabase || !window.supabase.createClient) return;     // sin conexión o sin librería: la app sigue funcionando sin cuentas
  const sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  window.SB = sb;

  const ACC = { user: null, profile: null, fav: [], picks: [], combos: [] };
  window.ACC = ACC;
  const $$ = id => document.getElementById(id);
  const escH = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (msg, bad) => { let t = $$('acc-toast'); if (!t) { t = document.createElement('div'); t.id = 'acc-toast'; document.body.appendChild(t) }
    t.textContent = msg; t.className = bad ? 'bad' : ''; t.hidden = false; clearTimeout(t._h); t._h = setTimeout(() => { t.hidden = true }, 3200) };

  /* ---------- estilos ---------- */
  const css = document.createElement('style');
  css.textContent = `
  .accbtn{background:rgba(255,255,255,.08)}
  #acc-modal{position:fixed;inset:0;z-index:80;background:rgba(5,8,16,.55);backdrop-filter:blur(4px);display:grid;place-items:center;padding:max(16px,env(safe-area-inset-top,0px)) max(16px,env(safe-area-inset-right,0px)) max(16px,env(safe-area-inset-bottom,0px)) max(16px,env(safe-area-inset-left,0px))}
  #acc-modal[hidden]{display:none}
  .accbox{width:min(520px,100%);max-height:calc(100vh - 32px);overflow:auto;background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:20px;box-shadow:0 30px 80px -20px rgba(0,0,0,.6);padding:20px;display:flex;flex-direction:column;gap:14px}
  .accbox h2{font-family:var(--f-display);font-weight:900;font-style:italic;text-transform:uppercase;font-size:1.6rem;margin:0;line-height:1}
  .accbox .top{display:flex;justify-content:space-between;align-items:center;gap:10px}
  .accbox .dclose{display:inline-flex}
  .accbox label{display:flex;flex-direction:column;gap:4px;font-size:.74rem;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:var(--muted)}
  .accbox input{font:inherit;font-size:1rem;color:var(--ink);background:var(--soft);border:1px solid var(--line);border-radius:10px;padding:10px 12px;text-transform:none;letter-spacing:0}
  .accbox .tabs2{display:flex;gap:6px;background:var(--soft);border-radius:12px;padding:4px}
  .accbox .tabs2 button{flex:1;font:inherit;font-weight:800;border:0;border-radius:9px;padding:8px;background:transparent;color:var(--muted);cursor:pointer}
  .accbox .tabs2 button[aria-pressed="true"]{background:var(--surface);color:var(--ink);box-shadow:var(--shadow)}
  .accbox .primary{font:inherit;font-weight:900;font-size:1rem;border:0;border-radius:12px;padding:12px;color:#fff;cursor:pointer;background:linear-gradient(135deg,var(--brand1),var(--brand2))}
  .accbox .primary:disabled{opacity:.6}
  .accbox .msg{font-size:.88rem;margin:0}.accbox .msg.bad{color:var(--bad)}.accbox .msg.ok{color:var(--good)}
  .accbox .fine{font-size:.78rem;color:var(--muted);margin:0}
  .accbox .fine a{color:var(--brand2)}
  .accbox .acclink{font:inherit;font-size:.86rem;font-weight:700;border:0;background:none;color:var(--brand2);cursor:pointer;padding:0;align-self:center}
  .accstats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
  .accstats div{background:var(--soft);border:1px solid var(--line);border-radius:12px;padding:10px;display:flex;flex-direction:column}
  .accstats b{font-family:var(--f-display);font-style:italic;font-weight:900;font-size:1.7rem;line-height:1}
  .accstats span{font-size:.68rem;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
  .accsec{display:flex;flex-direction:column;gap:6px}
  .accsec h3{font-family:var(--f-display);font-style:italic;font-weight:800;text-transform:uppercase;font-size:1.05rem;margin:4px 0 0}
  .accrow{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center;background:var(--surface2);border:1px solid var(--line);border-radius:10px;padding:8px 10px;font-size:.86rem}
  .accrow small{display:block;color:var(--muted);font-size:.74rem}
  .accrow .acts{display:flex;gap:4px}
  .accrow button,.accgh{font:inherit;font-size:.76rem;font-weight:800;border:1px solid var(--line2);background:var(--surface);color:var(--brand2);border-radius:8px;padding:5px 9px;cursor:pointer}
  .accrow .won{color:var(--good);font-weight:800}.accrow .lost{color:var(--bad);font-weight:800}.accrow .pend{color:var(--muted);font-weight:700}
  .accdanger{font:inherit;font-size:.84rem;font-weight:800;border:1px solid color-mix(in srgb,var(--bad) 50%,var(--line));color:var(--bad);background:transparent;border-radius:10px;padding:9px 12px;cursor:pointer}
  .accempty{font-size:.84rem;color:var(--muted);margin:0}
  .favstar{font:inherit;border:0;background:transparent;cursor:pointer;font-size:1.05rem;line-height:1;padding:2px 4px;color:var(--muted)}
  .favstar[aria-pressed="true"]{color:var(--gold)}
  .savepick{font:inherit;font-weight:900;font-size:1rem;width:40px;height:40px;border-radius:12px;border:1px solid var(--line2);background:var(--surface);color:var(--gold);cursor:pointer;flex:none}
  .savepick[aria-pressed="true"]{background:color-mix(in srgb,var(--gold) 22%,var(--surface));border-color:var(--gold)}
  .pickbtns{display:flex;gap:6px}
  .mrow.isfav{box-shadow:inset 3px 0 0 var(--gold)}
  .lg-item.favcomp .nm::before{content:"⭐ "}
  #acc-toast{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(max(16px,env(safe-area-inset-bottom,0px)) + 70px);z-index:90;background:var(--ink);color:var(--bg);font-weight:700;border-radius:99px;padding:10px 18px;box-shadow:0 12px 30px -10px rgba(0,0,0,.5);max-width:calc(100vw - 32px);text-align:center}
  #acc-toast.bad{background:var(--bad);color:#fff}
  #acc-toast[hidden]{display:none}
  `;
  document.head.appendChild(css);

  /* ---------- botón de la cabecera y ventana ---------- */
  const top = document.querySelector('.topbtns');
  const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'themebtn accbtn'; btn.id = 'accbtn'; btn.textContent = '👤 Entrar';
  top && top.prepend(btn);
  const modal = document.createElement('div'); modal.id = 'acc-modal'; modal.hidden = true; modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true');
  document.body.appendChild(modal);
  let mode = 'login';
  const open = () => { modal.hidden = false; paintModal(); document.body.style.overflow = 'hidden' };
  const close = () => { modal.hidden = true; document.body.style.overflow = '' };
  btn.addEventListener('click', open);
  modal.addEventListener('click', e => { if (e.target === modal) close() });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) close() });

  const ES = m => {
    m = String(m || '');
    if (/invalid login credentials/i.test(m)) return 'Correo o contraseña incorrectos.';
    if (/email not confirmed/i.test(m)) return 'Todavía no has confirmado tu correo. Revisa tu bandeja de entrada (y el spam).';
    if (/already registered|already exists/i.test(m)) return 'Ya existe una cuenta con ese correo. Entra con tu contraseña.';
    if (/password should be at least/i.test(m)) return 'La contraseña debe tener al menos 6 caracteres.';
    if (/not authorized|address .* not authorized/i.test(m)) return 'El servicio de correo aún no puede enviar a este email. Pide al administrador que active el registro sin confirmación o un correo propio.';
    if (/rate limit|too many/i.test(m)) return 'Demasiados intentos seguidos. Espera unos minutos y vuelve a probar.';
    if (/invalid email|unable to validate email/i.test(m)) return 'Ese correo no parece válido.';
    if (/fetch|network/i.test(m)) return 'Sin conexión. Inténtalo cuando tengas red.';
    if (/error sending|smtp|recovery email/i.test(m)) return 'No se pudo enviar el correo. El servicio de correo de la app todavía no está listo; inténtalo más tarde.';
    if (/only request this after|security purposes/i.test(m)) return 'Espera unos segundos antes de pedir otro enlace.';
    if (/should be different/i.test(m)) return 'La nueva contraseña debe ser distinta de la anterior.';
    if (/session.*missing|expired|invalid.*token/i.test(m)) return 'El enlace ha caducado o ya se usó. Pide uno nuevo con «¿Olvidaste tu contraseña?».';
    return m;
  };

  function paintModal(msg, ok) {
    if (mode === 'newpass') {   // llegó desde el enlace del correo de recuperación
      modal.innerHTML = `<form class="accbox" id="accform" novalidate>
        <div class="top"><h2>Nueva contraseña</h2><button type="button" class="dclose" data-accclose>✕</button></div>
        <p class="fine">Escribe tu nueva contraseña${ACC.user && ACC.user.email ? ' para <b>' + escH(ACC.user.email) + '</b>' : ''}.</p>
        <label for="acc-pass">Nueva contraseña<input id="acc-pass" type="password" autocomplete="new-password" minlength="6" required placeholder="Mínimo 6 caracteres"></label>
        <label for="acc-pass2">Repítela<input id="acc-pass2" type="password" autocomplete="new-password" minlength="6" required></label>
        <button class="primary" type="submit" id="acc-go">Guardar contraseña</button>
        <p class="msg ${ok ? 'ok' : 'bad'}" id="acc-msg">${escH(msg || '')}</p>
      </form>`;
      return;
    }
    if (!ACC.user && mode === 'forgot') {
      modal.innerHTML = `<form class="accbox" id="accform" novalidate>
        <div class="top"><h2>Recuperar contraseña</h2><button type="button" class="dclose" data-accclose>✕</button></div>
        <p class="fine">Escribe el correo de tu cuenta y te enviaremos un enlace para crear una contraseña nueva.</p>
        <label for="acc-email">Correo<input id="acc-email" type="email" autocomplete="email" inputmode="email" required placeholder="tu@correo.com"></label>
        <button class="primary" type="submit" id="acc-go">Enviarme el enlace</button>
        <p class="msg ${ok ? 'ok' : 'bad'}" id="acc-msg">${escH(msg || '')}</p>
        <button type="button" class="accgh" data-mode="login">← Volver a entrar</button>
      </form>`;
      return;
    }
    if (!ACC.user) {
      modal.innerHTML = `<form class="accbox" id="accform" novalidate>
        <div class="top"><h2>${mode === 'login' ? 'Entrar' : 'Crear cuenta'}</h2><button type="button" class="dclose" data-accclose>✕</button></div>
        <div class="tabs2"><button type="button" data-mode="login" aria-pressed="${mode === 'login'}">Entrar</button><button type="button" data-mode="signup" aria-pressed="${mode === 'signup'}">Crear cuenta</button></div>
        ${mode === 'signup' ? '<label for="acc-name">Tu nombre<input id="acc-name" autocomplete="nickname" maxlength="40" placeholder="Ej.: Diego"></label>' : ''}
        <label for="acc-email">Correo<input id="acc-email" type="email" autocomplete="email" inputmode="email" required placeholder="tu@correo.com"></label>
        <label for="acc-pass">Contraseña<input id="acc-pass" type="password" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" minlength="6" required placeholder="Mínimo 6 caracteres"></label>
        <button class="primary" type="submit" id="acc-go">${mode === 'login' ? 'Entrar' : 'Crear mi cuenta'}</button>
        ${mode === 'login' ? '<button type="button" class="acclink" data-mode="forgot">¿Olvidaste tu contraseña?</button>' : ''}
        <p class="msg ${ok ? 'ok' : 'bad'}" id="acc-msg">${escH(msg || '')}</p>
        <p class="fine">Con tu cuenta se guardan tus favoritos, pronósticos, combos y ajustes, y los ves en cualquier dispositivo. Solo tú puedes ver tus datos. <a href="privacidad.html" target="_blank" rel="noopener">Privacidad</a>.</p>
      </form>`;
      return;
    }
    const p = ACC.profile || {}, st = pickStats();
    modal.innerHTML = `<div class="accbox">
      <div class="top"><h2>Hola, ${escH(p.display_name || 'tú')}</h2><button type="button" class="dclose" data-accclose>✕</button></div>
      <p class="fine">${escH(ACC.user.email || '')}</p>
      <div class="accstats"><div><b>${st.settled ? Math.round(st.won / st.settled * 100) + '%' : '—'}</b><span>Tu acierto</span></div>
        <div><b>${st.settled ? Math.round(st.exp / st.settled * 100) + '%' : '—'}</b><span>Esperado</span></div>
        <div><b>${st.won}/${st.settled}</b><span>Acertados</span></div></div>
      ${st.pending ? `<p class="fine">${st.pending} pronóstico${st.pending > 1 ? 's' : ''} pendiente${st.pending > 1 ? 's' : ''} de resultado.</p>` : ''}
      <div class="accsec"><h3>Mis pronósticos guardados</h3>${ACC.picks.length ? ACC.picks.slice(0, 40).map(x => `<div class="accrow"><span><b>${escH(x.label)}</b> · ${Math.round(x.prob * 100)}%<small>${escH(x.match_label)} · ${x.kickoff ? new Date(x.kickoff).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''} · ${x.outcome === 'won' ? '<span class="won">✓ Acertado</span>' : x.outcome === 'lost' ? '<span class="lost">✗ Fallado</span>' : x.outcome === 'void' ? 'Anulado' : '<span class="pend">Pendiente</span>'}</small></span><span class="acts"><button type="button" data-delpick="${x.id}" aria-label="Borrar">✕</button></span></div>`).join('') : '<p class="accempty">Guarda pronósticos con el botón 🔖 en la ficha de cada partido y aquí verás cuántos aciertas.</p>'}</div>
      <div class="accsec"><h3>Mis combos guardados</h3>${ACC.combos.length ? ACC.combos.map(c => `<div class="accrow"><span><b>${escH(c.name || 'Combo')}</b> · ${(c.legs || []).length} elecciones · ${c.prob != null ? (c.prob * 100 < 10 ? (c.prob * 100).toFixed(1) : Math.round(c.prob * 100)) + '%' : ''}<small>${new Date(c.created_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}${c.stake ? ` · $${c.stake} → $${c.payout}` : ''}</small></span><span class="acts"><button type="button" data-loadcombo="${c.id}">Abrir</button><button type="button" data-delcombo="${c.id}" aria-label="Borrar">✕</button></span></div>`).join('') : '<p class="accempty">Guarda un combo desde «Mi combo» con el botón 💾.</p>'}</div>
      <div class="accsec"><h3>Mis favoritos</h3>${ACC.fav.length ? ACC.fav.map(f => `<div class="accrow"><span>⭐ <b>${escH(f.label)}</b><small>${f.kind === 'team' ? 'Equipo' : 'Competición'} · ${escH({ futbol: 'Fútbol', americano: 'Fútbol americano', baloncesto: 'Baloncesto' }[f.sport] || f.sport)}</small></span><span class="acts"><button type="button" data-delfav="${escH(JSON.stringify([f.kind, f.sport, f.item_key]))}" aria-label="Quitar">✕</button></span></div>`).join('') : '<p class="accempty">Toca la ⭐ junto a un equipo o una competición en la ficha de un partido.</p>'}</div>
      <div class="accsec"><h3>Mi nombre</h3><div class="accrow"><input id="acc-newname" maxlength="40" value="${escH(p.display_name || '')}" aria-label="Tu nombre"><span class="acts"><button type="button" data-savename>Guardar</button></span></div></div>
      <button type="button" class="accgh" data-logout>Cerrar sesión</button>
      <div id="acc-del"><button type="button" class="accdanger" data-askdel>Eliminar mi cuenta</button></div>
      <p class="fine"><a href="privacidad.html" target="_blank" rel="noopener">Política de privacidad</a></p>
    </div>`;
  }

  modal.addEventListener('click', async e => {
    const t = e.target;
    if (t.closest('[data-accclose]')) { close(); return }
    const md = t.closest('[data-mode]'); if (md) { mode = md.dataset.mode; paintModal(); return }
    if (t.closest('[data-logout]')) { await sb.auth.signOut(); close(); toast('Sesión cerrada'); return }
    if (t.closest('[data-askdel]')) { $$('acc-del').innerHTML = `<p class="msg bad">Se borrarán tu cuenta, tus favoritos, pronósticos y combos. No se puede deshacer.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="accdanger" data-confdel>Sí, eliminar para siempre</button><button type="button" class="accgh" data-canceldel>Cancelar</button></div>`; return }
    if (t.closest('[data-canceldel]')) { paintModal(); return }
    if (t.closest('[data-confdel]')) { const { error } = await sb.rpc('delete_my_account'); if (error) { toast(ES(error.message), true); return } await sb.auth.signOut(); close(); toast('Tu cuenta se ha eliminado'); return }
    if (t.closest('[data-savename]')) { const n = $$('acc-newname').value.trim().slice(0, 40); const { error } = await sb.from('profiles').update({ display_name: n, updated_at: new Date().toISOString() }).eq('id', ACC.user.id); if (error) return toast(ES(error.message), true); ACC.profile.display_name = n; paintHeader(); paintModal(); toast('Nombre guardado'); return }
    const dp = t.closest('[data-delpick]'); if (dp) { await sb.from('saved_picks').delete().eq('id', dp.dataset.delpick); ACC.picks = ACC.picks.filter(x => x.id !== dp.dataset.delpick); paintModal(); decorate(); return }
    const dc = t.closest('[data-delcombo]'); if (dc) { await sb.from('combos').delete().eq('id', dc.dataset.delcombo); ACC.combos = ACC.combos.filter(x => x.id !== dc.dataset.delcombo); paintModal(); return }
    const lc = t.closest('[data-loadcombo]'); if (lc) { const c = ACC.combos.find(x => x.id === lc.dataset.loadcombo); if (!c) return;
      SLIP = (c.legs || []).map(l => Object.assign({}, l)); SLIPIN.stake = c.stake != null ? String(c.stake).replace('.', ',') : ''; SLIPIN.pay = c.payout != null ? String(c.payout).replace('.', ',') : '';
      saveSlip(); UI.slipOpen = true; close(); paintSlip(); if (UI.sel) renderDetail(); toast('Combo cargado'); return }
    const df = t.closest('[data-delfav]'); if (df) { const [kind, sport, key] = JSON.parse(df.dataset.delfav); await toggleFav(kind, sport, key, ''); paintModal(); return }
  });
  modal.addEventListener('submit', async e => {
    e.preventDefault();
    if (mode === 'forgot' || mode === 'newpass') return recoverySubmit();
    const email = $$('acc-email').value.trim(), pass = $$('acc-pass').value, go = $$('acc-go'), msg = $$('acc-msg');
    if (!email || pass.length < 6) { msg.className = 'msg bad'; msg.textContent = 'Escribe tu correo y una contraseña de al menos 6 caracteres.'; return }
    go.disabled = true; msg.textContent = '';
    try {
      if (mode === 'login') {
        const { error } = await sb.auth.signInWithPassword({ email, password: pass });
        if (error) throw error;
        close(); toast('¡Bienvenido!');
      } else {
        const name = ($$('acc-name')?.value || '').trim().slice(0, 40);
        const { data, error } = await sb.auth.signUp({ email, password: pass, options: { emailRedirectTo: location.origin + location.pathname, data: { display_name: name } } });
        if (error) throw error;
        if (data.session) { if (name) { await sb.from('profiles').update({ display_name: name }).eq('id', data.user.id); if (ACC.profile) ACC.profile.display_name = name; paintHeader() } close(); toast('¡Cuenta creada!') }
        else { mode = 'login'; paintModal('Te hemos enviado un correo para confirmar tu cuenta. Ábrelo y luego entra aquí con tu contraseña.', true) }
      }
    } catch (err) { msg.className = 'msg bad'; msg.textContent = ES(err.message) }
    finally { if ($$('acc-go')) $$('acc-go').disabled = false }
  });

  async function recoverySubmit() {
    const go = $$('acc-go'), msg = $$('acc-msg');
    const fail = t => { msg.className = 'msg bad'; msg.textContent = t };
    if (mode === 'forgot') {
      const email = $$('acc-email').value.trim();
      if (!email) return fail('Escribe el correo de tu cuenta.');
      go.disabled = true; msg.textContent = '';
      try {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname.replace(/index\.html$/, '') });
        if (error) throw error;
        msg.className = 'msg ok'; msg.textContent = 'Listo. Si hay una cuenta con ese correo, te llegará un enlace en unos minutos (mira también en spam). Ábrelo en este mismo dispositivo.';
      } catch (err) { fail(ES(err.message)) } finally { go.disabled = false }
      return;
    }
    const p1 = $$('acc-pass').value, p2 = $$('acc-pass2').value;
    if (p1.length < 6) return fail('La contraseña debe tener al menos 6 caracteres.');
    if (p1 !== p2) return fail('Las dos contraseñas no coinciden.');
    go.disabled = true; msg.textContent = '';
    try {
      const { error } = await sb.auth.updateUser({ password: p1 });
      if (error) throw error;
      mode = 'login'; close(); toast('🔒 Contraseña actualizada. Ya has entrado.');
    } catch (err) { fail(ES(err.message)) } finally { if ($$('acc-go')) $$('acc-go').disabled = false }
  }

  function paintHeader() {
    btn.textContent = ACC.user ? '👤 ' + ((ACC.profile && ACC.profile.display_name) || 'Mi cuenta').slice(0, 14) : '👤 Entrar';
  }

  /* ---------- carga de datos del usuario ---------- */
  async function loadAll() {
    if (!ACC.user) { ACC.profile = null; ACC.fav = []; ACC.picks = []; ACC.combos = []; return }
    const uid = ACC.user.id;
    const [p, f, k, c] = await Promise.all([
      sb.from('profiles').select('*').eq('id', uid).maybeSingle(),
      sb.from('favorites').select('*').order('created_at'),
      sb.from('saved_picks').select('*').order('kickoff', { ascending: false }).limit(300),
      sb.from('combos').select('*').order('created_at', { ascending: false }).limit(50)]);
    ACC.profile = p.data || { id: uid, display_name: (ACC.user.email || '').split('@')[0], settings: {} };
    ACC.fav = f.data || []; ACC.picks = k.data || []; ACC.combos = c.data || [];
    applySettings(ACC.profile.settings || {});
  }
  function pickStats() {
    let won = 0, settled = 0, exp = 0, pending = 0;
    for (const x of ACC.picks) { if (x.outcome === 'won' || x.outcome === 'lost') { settled++; if (x.outcome === 'won') won++; exp += +x.prob } else if (!x.outcome) pending++ }
    return { won, settled, exp, pending };
  }

  /* ---------- ajustes sincronizados ---------- */
  let applying = false;
  function applySettings(s) {
    applying = true;
    try {
      if (s.tier && TIERS.some(t => t.id === s.tier)) UI.tier = s.tier;
      if (s.thr >= .2 && s.thr <= .95) UI.thr = s.thr;
      if (typeof s.cushion === 'number' && s.cushion >= 0 && s.cushion <= .1) UI.cushion = Math.round(s.cushion * 100) / 100;
      if (s.theme === 'dark' || s.theme === 'light') { document.documentElement.dataset.theme = s.theme; try { localStorage.setItem('pizarra-theme', s.theme) } catch (_) { } if (typeof paintThemeBtn === 'function') paintThemeBtn() }
      if (DATA && tab !== 'tenis') { buildFilters(); render() }
    } finally { applying = false }
  }
  let saveT = null;
  function queueSettings() {
    if (!ACC.user || applying) return;
    clearTimeout(saveT);
    saveT = setTimeout(async () => {
      const settings = { tier: UI.tier, thr: UI.thr, cushion: UI.cushion, theme: document.documentElement.dataset.theme };
      ACC.profile && (ACC.profile.settings = settings);
      await sb.from('profiles').update({ settings, updated_at: new Date().toISOString() }).eq('id', ACC.user.id);
    }, 900);
  }
  document.addEventListener('click', e => { if (e.target.closest('[data-tier],#themebtn')) queueSettings() });
  document.addEventListener('change', e => { if (e.target.id === 'cushion' || e.target.id === 'thr') queueSettings() });

  /* ---------- favoritos ---------- */
  const isFav = (kind, sport, key) => ACC.fav.some(f => f.kind === kind && f.sport === sport && f.item_key === key);
  window.isFavMatch = f => ACC.fav.some(x => x.sport === tab && ((x.kind === 'team' && (x.item_key === f.h || x.item_key === f.a)) || (x.kind === 'league' && x.item_key === f.src + '|' + f.lg)));
  window.hasFavs = () => ACC.fav.some(x => x.sport === tab);
  async function toggleFav(kind, sport, key, label) {
    if (!ACC.user) { open(); toast('Entra en tu cuenta para guardar favoritos'); return }
    if (isFav(kind, sport, key)) {
      await sb.from('favorites').delete().match({ user_id: ACC.user.id, kind, sport, item_key: key });
      ACC.fav = ACC.fav.filter(f => !(f.kind === kind && f.sport === sport && f.item_key === key)); toast('Quitado de favoritos');
    } else {
      const row = { kind, sport, item_key: key, label: label || key };
      const { error } = await sb.from('favorites').insert(row); if (error) return toast(ES(error.message), true);
      ACC.fav.push(Object.assign({ user_id: ACC.user.id }, row)); toast('⭐ Añadido a favoritos');
    }
    if (DATA && tab !== 'tenis') render();
  }

  /* ---------- pronósticos guardados ---------- */
  const pickId = (k, fa, s, L) => k + '§' + JSON.stringify([fa, s, L]);
  const savedPick = (k, fa, s, L) => ACC.picks.find(x => x.match_key === k && JSON.stringify(x.market) === JSON.stringify([fa, s, L]));
  async function toggleSavePick(k, fa, s, L) {
    if (!ACC.user) { open(); toast('Entra en tu cuenta para guardar pronósticos'); return }
    const ex = savedPick(k, fa, s, L);
    if (ex) { await sb.from('saved_picks').delete().eq('id', ex.id); ACC.picks = ACC.picks.filter(x => x.id !== ex.id); toast('Pronóstico quitado'); decorate(); return }
    const f = allFx().find(x => keyOf(x) === k); if (!f) return;
    const m = f.m.find(x => x[0] === fa && x[1] === s && String(x[2]) === String(L)); if (!m) return;
    const row = { match_key: k, market: [fa, s, L], label: label(f, fa, s, L), match_label: f.h + ' – ' + f.a, kickoff: f.t, prob: m[3] };
    const { data, error } = await sb.from('saved_picks').insert(row).select().single();
    if (error) return toast(ES(error.message), true);
    ACC.picks.unshift(data); toast('🔖 Pronóstico guardado'); decorate();
  }

  /* resultado de los pronósticos guardados: con los marcadores de ESPN */
  const SRC_PATH = { futbol: ['soccer/all', 'limit=1000'], nfl: ['football/nfl', 'limit=1000'], ncaaf: ['football/college-football', 'groups=80&limit=1000'], nba: ['basketball/nba', 'limit=1000'], ncaab: ['basketball/mens-college-basketball', 'groups=50&limit=1000'] };
  /* puntos de un jugador: con las estadísticas del partido terminado (ESPN) */
  const boxCache = {};
  async function settlePlayerPoints(matchKey, side, line, fam = 'pp') {
    const [src, id] = matchKey.split('|');
    if (src !== 'nba') return undefined;
    if (!boxCache[id]) {
      try {
        const j = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${id}`).then(r => r.json());
        /* puntos, asistencias, triples anotados («3-7» -> 3) y rebotes de cada jugador */
        const KEYS = { pp: 'points', pa: 'assists', p3: 'threePointFieldGoalsMade-threePointFieldGoalsAttempted', pr: 'rebounds' };
        const box = { pp: {}, pa: {}, p3: {}, pr: {} };
        for (const tb of (j.boxscore && j.boxscore.players) || []) {
          const st = (tb.statistics || [])[0]; if (!st) continue;
          for (const [f, k] of Object.entries(KEYS)) {
            const ip = (st.keys || []).indexOf(k); if (ip < 0) continue;
            for (const a of st.athletes || []) { if (a.didNotPlay || !a.stats) continue; const v = parseFloat(String(a.stats[ip]).split('-')[0]); if (isFinite(v)) box[f][a.athlete.displayName] = v }
          }
        }
        if (!Object.keys(box.pp).length) return undefined;
        boxCache[id] = box;
      } catch (_) { return undefined }
    }
    const i = side.indexOf('|'), d = side.slice(0, i), name = side.slice(i + 1), v = (boxCache[id][fam] || {})[name];
    if (v == null) return null;   // no jugó: anulado
    return d === 'O' ? v > line : v < line;
  }
  let settling = false;
  async function settlePending() {
    if (!ACC.user || settling || !navigator.onLine) return;
    const now = Date.now();
    const pend = ACC.picks.filter(x => !x.outcome && x.kickoff && Date.parse(x.kickoff) < now - 100 * 60e3 && Date.parse(x.kickoff) > now - 20 * 864e5);
    if (!pend.length) return;
    settling = true;
    try {
      const jobs = new Map();
      for (const x of pend) { const src = x.match_key.split('|')[0]; const d = new Date(x.kickoff); for (const dd of [d, new Date(d - 6 * 3600e3)]) { const key = src + '|' + ymd(dd); if (!jobs.has(key)) jobs.set(key, { src, day: ymd(dd) }) } }
      const res = {};
      await Promise.all([...jobs.values()].map(async ({ src, day }) => {
        const p = SRC_PATH[src]; if (!p) return;
        try { const j = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${p[0]}/scoreboard?dates=${day}&${p[1]}`).then(r => r.json());
          for (const e of j.events || []) { const pe = parseEv(e); if (pe && pe.done) res[src + '|' + e.id] = pe } } catch (_) { }
      }));
      for (const x of pend) {
        const ev = res[x.match_key]; if (!ev) continue;
        const [fa, s, L] = x.market; let r = null;
        if (['pp', 'pa', 'p3', 'pr'].includes(fa)) { r = await settlePlayerPoints(x.match_key, s, L, fa); if (r === undefined) continue }   // sin estadísticas todavía: se reintenta luego
        else { try { r = settleJS(fa, s, L, ev.x) } catch (_) { } }
        const outcome = r == null ? 'void' : r ? 'won' : 'lost';
        const { error } = await sb.from('saved_picks').update({ outcome }).eq('id', x.id);
        if (!error) x.outcome = outcome;
      }
    } finally { settling = false; if (!modal.hidden) paintModal() }
  }
  /* también al ver el final en directo */
  const _paintLive = paintLive;
  paintLive = function () {
    _paintLive();
    if (!ACC.user) return;
    for (const x of ACC.picks) {
      if (x.outcome) continue;
      const lv = LIVE[x.match_key]; if (!lv || !lv.done) continue;
      if (['pp', 'pa', 'p3', 'pr'].includes(x.market[0])) continue;   // los puntos de cada jugador se resuelven con las estadísticas del partido
      const [fa, s, L] = x.market; let r = null; try { r = settleJS(fa, s, L, lv.x) } catch (_) { }
      const outcome = r == null ? 'void' : r ? 'won' : 'lost'; x.outcome = outcome;
      sb.from('saved_picks').update({ outcome }).eq('id', x.id).then(() => { });
    }
  };

  /* ---------- combos guardados ---------- */
  const _paintSlip = paintSlip;
  paintSlip = function () {
    _paintSlip();
    const sugg = document.querySelector('#slip .sugg');
    if (sugg && SLIP.length && !sugg.querySelector('[data-savecombo]')) sugg.insertAdjacentHTML('beforeend', '<button type="button" class="btn2" data-savecombo>💾 Guardar combo</button>');
  };
  document.addEventListener('click', async e => {
    if (!e.target.closest('[data-savecombo]')) return;
    if (!ACC.user) { open(); toast('Entra en tu cuenta para guardar combos'); return }
    const { legs, P } = slipCalc();
    const stake = num(SLIPIN.stake), pay = num(SLIPIN.pay);
    const name = (legs.length + ' elecciones · ' + new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }));
    const row = { name, legs: SLIP, prob: P, stake: isFinite(stake) ? stake : null, payout: isFinite(pay) ? pay : null };
    const { data, error } = await sb.from('combos').insert(row).select().single();
    if (error) return toast(ES(error.message), true);
    ACC.combos.unshift(data); toast('💾 Combo guardado en tu cuenta');
  });

  /* ---------- decorar la ficha y la lista ---------- */
  function decorate() {
    const card = document.querySelector('#detail .dcard');
    if (card && UI.sel) {
      const f = allFx().find(x => keyOf(x) === UI.sel);
      if (f) {
        card.querySelectorAll('.pick[data-pk]').forEach(p => {
          let box = p.querySelector('.pickbtns');
          const add = p.querySelector('.addleg');
          if (!box && add) { box = document.createElement('span'); box.className = 'pickbtns'; add.replaceWith(box); box.appendChild(add) }
          if (!box) return;
          const [fa, s, L] = JSON.parse(p.dataset.pk), on = !!savedPick(UI.sel, fa, s, L);
          let b = box.querySelector('.savepick');
          if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'savepick'; box.prepend(b) }
          b.setAttribute('aria-pressed', on); b.textContent = '🔖'; b.title = on ? 'Quitar de mis pronósticos' : 'Guardar en mis pronósticos';
          b.dataset.savepick = JSON.stringify([UI.sel, fa, s, L]);
        });
        card.querySelectorAll('.score .tm').forEach((tm, i) => {
          const team = i ? f.a : f.h; let st = tm.querySelector('.favstar');
          if (!st) { st = document.createElement('button'); st.type = 'button'; st.className = 'favstar'; tm.querySelector('.nm').after(st) }
          const on = isFav('team', tab, team); st.setAttribute('aria-pressed', on); st.textContent = on ? '★' : '☆'; st.title = on ? 'Quitar de favoritos' : 'Añadir a favoritos';
          st.dataset.fav = JSON.stringify(['team', tab, team, team]);
        });
        const lg = card.querySelector('.dtop .lg');
        if (lg) { let st = card.querySelector('.dtop .favstar');
          if (!st) { st = document.createElement('button'); st.type = 'button'; st.className = 'favstar'; lg.after(st) }
          const key = f.src + '|' + f.lg, name = tab === 'futbol' ? f.lg : f.srcLabel, on = isFav('league', tab, key);
          st.setAttribute('aria-pressed', on); st.textContent = on ? '★' : '☆'; st.title = on ? 'Quitar competición de favoritos' : 'Competición favorita';
          st.dataset.fav = JSON.stringify(['league', tab, key, name]) }
      }
    }
    document.querySelectorAll('.mrow[data-m]').forEach(r => { const f = allFx().find(x => keyOf(x) === r.dataset.m); r.classList.toggle('isfav', !!(f && ACC.user && isFavMatch(f))) });
  }
  window.acctDecorate = decorate;
  document.addEventListener('click', e => {
    const sp = e.target.closest('[data-savepick]'); if (sp) { e.stopPropagation(); const [k, fa, s, L] = JSON.parse(sp.dataset.savepick); toggleSavePick(k, fa, s, L); return }
    const fv = e.target.closest('.favstar[data-fav]'); if (fv) { e.stopPropagation(); const [kind, sport, key, lab] = JSON.parse(fv.dataset.fav); toggleFav(kind, sport, key, lab); return }
  }, true);
  for (const fn of ['renderDetail', 'renderList']) {
    const orig = window[fn];
    if (typeof orig !== 'function') continue;
    const wrapped = function () { const r = orig.apply(this, arguments); try { decorate() } catch (_) { } return r };
    if (fn === 'renderDetail') renderDetail = wrapped; else renderList = wrapped;
  }

  /* ---------- sesión ---------- */
  sb.auth.onAuthStateChange(async (ev, session) => {
    const prev = ACC.user && ACC.user.id;
    ACC.user = session ? session.user : null;
    if (ev === 'PASSWORD_RECOVERY') { mode = 'newpass'; open() }   // abrió el enlace del correo de recuperación
    if ((ACC.user && ACC.user.id) !== prev) {
      await loadAll(); paintHeader();
      if (DATA && tab !== 'tenis') render();
      if (!modal.hidden) paintModal();
      settlePending();
    }
  });
  setInterval(settlePending, 10 * 60e3);
})();
