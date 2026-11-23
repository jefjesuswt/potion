/* Potion — iconos, mascotas (motor real), sidebar y utilidades de los prototipos. Sin lógica de negocio. */
(function () {
  const I = {
    search: '<circle cx="11" cy="11" r="7"/><path d="M16.5 16.5L21 21"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    'chev-r': '<path d="M9 6l6 6-6 6"/>',
    'chev-d': '<path d="M6 9l6 6 6-6"/>',
    back: '<path d="M15 6l-6 6 6 6"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.5v.01"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    term: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 9l3 3-3 3M13 15h4"/>',
    monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    diff: '<path d="M6 3h8l4 4v14H6z"/><path d="M9 11h6M12 8v6M9 17h6"/>',
    board: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>',
    routine: '<path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5"/>',
    gauge: '<path d="M4 16a8 8 0 1 1 16 0"/><path d="M12 16l4-4"/>',
    settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    shield: '<path d="M12 3l8 3v6c0 4.5-3.5 8-8 9-4.5-1-8-4.5-8-9V6z"/>',
    branch: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="7" r="2"/><path d="M6 7v10M18 9a6 6 0 0 1-6 6H8"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
    video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3z"/>',
    doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
    send: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    steer: '<path d="M4 18v-6a4 4 0 0 1 4-4h12"/><path d="M16 4l4 4-4 4"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
    more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
    inbox: '<path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1 2h6l1-2h5"/>',
    plug: '<path d="M9 3v5M15 3v5M7 8h10v3a5 5 0 0 1-10 0zM12 16v5"/>',
    flask: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3M7.5 15h9"/>',
    'wifi-off': '<path d="M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 4-2.4M19 12.5a10 10 0 0 0-3-2M12 20h.01"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    play: '<path d="M8 5l11 7-11 7z"/>',
    pause: '<path d="M9 5v14M15 5v14"/>',
    ban: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
    clip: '<path d="M21 11l-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7"/>',
    expand: '<path d="M4 14v6h6M20 10V4h-6M4 20l7-7M20 4l-7 7"/>',
    bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    pr: '<circle cx="6" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/><path d="M6 8v8M18 16V9a3 3 0 0 0-3-3h-3M14 4l-2 2 2 2"/>',
    ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    grip: '<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" stroke-width="3"/>',
    brain: '<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V5a2 2 0 0 0-3-1zM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01" stroke-width="2.6"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
    laptop: '<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/>',
    up: '<path d="M12 19V6M6 12l6-6 6 6"/>',
    stopf: '<rect x="5" y="5" width="14" height="14" rx="2.5"/>',
    star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z" fill="currentColor" stroke="none"/>',
  };
  const ico = (n, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${n}"/></svg>`;

  // Glifos de estado: forma propia por estado (no solo color)
  const G = {
    working: '<path d="M12 4a8 8 0 0 1 8 8"/>',
    waiting: '<path d="M12 6v7M12 17.5v.5"/>',
    error: '<path d="M7.5 7.5l9 9M16.5 7.5l-9 9"/>',
    done: '<path d="M6 12.5l4 4L18 8"/>',
    queued: '<path d="M12 7v5l3 2"/>',
    stopped: '<path d="M8.5 8.5h7v7h-7z"/>',
  };
  const RG = { // glifo de fila de sesión, 24×24
    working: '<circle cx="12" cy="12" r="8" stroke-dasharray="3 3" opacity=".5"/><path d="M12 4a8 8 0 0 1 8 8"/>',
    waiting: '<path d="M12 3.5l9 16H3z"/><path d="M12 10v4M12 17v.01"/>',
    error: '<circle cx="12" cy="12" r="8.5"/><path d="M9 9l6 6M15 9l-6 6"/>',
    done: '<circle cx="12" cy="12" r="8.5"/><path d="M8 12.5l3 3 5-6"/>',
    idle: '<circle cx="12" cy="12" r="7"/>',
    queued: '<circle cx="12" cy="12" r="8.5"/><path d="M12 8v4l3 2"/>',
    stopped: '<rect x="5" y="5" width="14" height="14" rx="3"/>',
  };
  const glyph = (s) => `<span class="glyph ${s}" aria-hidden="true"><svg viewBox="0 0 24 24">${RG[s] || RG.idle}</svg></span>`;
  const STATE_LABEL = { working: 'Trabajando', waiting: 'Esperando permiso', error: 'Error', done: 'Hecho', idle: 'Inactiva', queued: 'En cola', stopped: 'Detenida' };

  // Mascotas: motor real (assets/potion-mascots.js). Estado de la UI → estado del motor.
  const MSTATE = { working: 'running', waiting: 'waiting_permission', error: 'error', done: 'done', idle: 'idle', queued: 'queued', stopped: 'stopped' };
  const mascot = (p, state, size, extra = '') => `<span class="mascot" data-mascot="${p.shape}" data-color="${p.color}" data-state="${MSTATE[state] || state}" data-size="${size}"${p.star ? ' data-primary' : ''} data-label="${p.name}"${extra}></span>`;
  // Compatibilidad: monta en el motor cualquier [data-mascot] dentro de el.
  const renderMascot = (el) => window.PotionMascots && PotionMascots.scan(el.parentNode || el);

  // ───── Datos de ejemplo (protocol/examples) ─────
  const PERSONAS = [
    { id: 'ada', name: 'Ada', role: 'Coordinador', model: 'opus', shape: 'flask', color: 'violet', s: 'working', star: true, time: '13:42', last: 'Reparto la fase 2 entre Kai y Vera…',
      sessions: [{ id: 's-ada-1', t: 'plan fase 2', proj: 'potion', s: 'working', meta: 'ahora', href: 'desktop-coordinador.html' }] },
    { id: 'kai', name: 'Kai', role: 'Worker', model: 'sonnet', shape: 'circle', color: 'teal', s: 'waiting', time: '13:41', warn: 'Esperando permiso',
      sessions: [
        { id: 's-kai-1', t: 'pantalla de login', proj: 'potion', s: 'waiting', meta: '1 min' },
        { id: 's-kai-3', t: 'esperando hueco', proj: 'potion', s: 'queued', meta: 'En cola · 2.º' },
        { id: 's-kai-2', t: 'bug del carrito', proj: 'kitto', s: 'idle', meta: 'ayer' }] },
    { id: 'vera', name: 'Vera', role: 'Verificador', model: 'haiku', shape: 'triangle', color: 'honey', s: 'error', time: '12:10', unread: true, last: 'El emulador no respondió (kvm-turn ocupado)',
      sessions: [{ id: 's-vera-1', t: 'verificar login', proj: 'potion', s: 'error', meta: 'Detenida' }] },
    { id: 'rex', name: 'Rex', role: 'Revisor', model: 'deepseek', shape: 'hexagon', color: 'berry', s: 'idle', time: '', last: 'Sin sesiones', sessions: [] },
  ];

  function personaRow(p, o) {
    const open = (o.expanded || []).includes(p.id);
    const sess = open ? `<div class="sessions" id="ses-${p.id}">${p.sessions.map(s => `
      <a class="s-row" href="${s.href || '#'}" data-od-id="session-${s.id}"${o.current === s.id ? ' aria-current="page"' : ''}>${glyph(s.s)}<span class="t">${s.t}</span><span class="meta">${s.proj !== 'potion' ? s.proj + ' · ' : ''}${s.meta}</span><span class="sr">${STATE_LABEL[s.s]}</span></a>`).join('')}
      <button class="s-new" data-od-id="new-session-${p.id}">${ico('plus', 'i-sm')}<span>Nueva sesión<small>Contexto limpio · misma memoria</small></span></button></div>` : '';
    const st = (o.override && o.override[p.id]) || p.s;
    const l2 = (o.l2 && o.l2[p.id]) || (st === 'waiting' ? `<span class="chip warn">${ico('alert')}Esperando permiso</span>` : (p.last || ''));
    return `<button class="p-row${p.star ? ' coord' : ''}" aria-expanded="${open}" aria-controls="ses-${p.id}" data-od-id="persona-${p.id}" data-pid="${p.id}">
        ${mascot(p, st, p.star ? 40 : 36)}
        <span class="txt"><span class="l1"><span class="name">${p.name}</span><span class="role">${p.role} · ${p.model}</span><span class="time">${p.time}</span></span>
        <span class="l2">${l2}</span></span>${p.unread ? '<span class="unread" aria-label="Sin leer"></span>' : ''}
        ${p.sessions.length ? `<span class="caret">${ico('chev-r', 'i-sm')}</span>` : ''}
      </button>${sess}`;
  }

  function sidebar(o = {}) {
    const hub = { ok: ['', 'Hub conectado'], re: ['re', 'Reconectando…'], off: ['off', 'Hub desconectado'] }[o.hub || 'ok'];
    const q = o.quota ?? 72;
    const body = o.empty
      ? `<div style="padding:24px 12px;text-align:center;color:var(--muted);font-size:13px">Aún no hay personas.<br>Crea la primera para empezar.</div>`
      : `${personaRow(PERSONAS[0], o)}
         <div class="sb-group"><span>Equipo · 3</span><span>por rol</span></div>
         ${PERSONAS.slice(1).map(p => personaRow(p, o)).join('')}`;
    const nav = (id, icon, label, href, n) => `<a class="nav-row" href="${href}" data-od-id="nav-${id}"${o.route === id ? ' aria-current="page"' : ''}>${ico(icon)}${label}${n ? `<span class="n" aria-label="${n} pendientes">${n}</span>` : ''}</a>`;
    return `<div class="sb-top">
        <div class="sb-brand"><b>Potion</b><span class="hub ${hub[0]}" role="status" data-od-id="hub-status"><i aria-hidden="true"></i>${hub[1]}</span>
          <button class="icon-btn" aria-label="Nueva persona" data-od-id="new-persona" onclick="location.href='desktop-crear-persona.html'">${ico('plus')}</button></div>
        <label class="search">${ico('search', 'i-sm')}<input placeholder="Buscar personas y sesiones" aria-label="Buscar"></label>
      </div>
      <div class="sb-scroll">${body}</div>
      <div class="sb-foot">
        ${nav('board', 'board', 'Tablero', 'desktop-tablero.html')}
        ${nav('perms', 'shield', 'Permisos', '#', o.empty ? 0 : 2)}
        ${nav('evals', 'flask', 'Evals', '#')}
        ${nav('skills', 'plug', 'Skills y MCP', '#')}
        ${nav('settings', 'settings', 'Ajustes', '#')}
        <div class="quota" data-od-id="quota-mini"><div class="row"><span>Cuota 5 h</span><b>${q} %</b></div><div class="bar${q >= 70 ? ' warn' : ''}"><i style="width:${q}%"></i></div><div class="row"><span>7 días</span><span>18 % · se reinicia el jue</span></div></div>
      </div>`;
  }

  function init() {
    // sprite
    const sp = document.createElement('div');
    sp.innerHTML = `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${Object.entries(I).map(([k, v]) => `<symbol id="i-${k}" viewBox="0 0 24 24">${v}</symbol>`).join('')}</svg>`;
    document.body.prepend(sp.firstChild);
    // tema por URL (?tema=claro|oscuro)
    const t = new URLSearchParams(location.search).get('tema');
    if (t) document.querySelectorAll('[data-themeable]').forEach(f => f.dataset.theme = t === 'claro' ? 'light' : 'dark');
    document.querySelectorAll('[data-theme-link]').forEach(a => { if ((a.dataset.themeLink === (t || a.dataset.defaultTheme))) a.setAttribute('aria-current', 'page'); });
    // sidebars
    document.querySelectorAll('[data-sidebar]').forEach(el => {
      const o = JSON.parse(el.dataset.sidebar || '{}');
      const draw = () => { el.innerHTML = sidebar(o); window.PotionMascots && PotionMascots.scan(el); };
      draw(); el._potion = { o, draw };
      el.addEventListener('click', e => {
        const r = e.target.closest('.p-row[data-pid]'); if (!r) return;
        const id = r.dataset.pid; o.expanded = o.expanded || [];
        o.expanded = o.expanded.includes(id) ? o.expanded.filter(x => x !== id) : [...o.expanded, id]; draw();
      });
    });
    document.querySelectorAll('.statusbar:empty').forEach(el => { el.setAttribute('aria-hidden', 'true'); el.innerHTML = '<span>9:41</span><span class="cam"></span><span class="sys"><svg width="16" height="12" viewBox="0 0 16 12" fill="currentColor"><path d="M8 11.5 0.5 3.6a10.6 10.6 0 0 1 15 0z"/></svg><svg width="22" height="11" viewBox="0 0 22 11"><rect x=".5" y=".5" width="18" height="10" rx="3" fill="none" stroke="currentColor" opacity=".5"/><rect x="2" y="2" width="12" height="7" rx="1.5" fill="currentColor"/><rect x="19.5" y="3.5" width="1.6" height="4" rx=".8" fill="currentColor" opacity=".5"/></svg></span>'; });
    document.querySelectorAll('[data-ico]').forEach(el => { el.innerHTML = ico(el.dataset.ico, el.dataset.cls || '') + el.innerHTML; });
    if (window.PotionMascots) PotionMascots.scan(document);
    document.querySelectorAll('[data-glyph]').forEach(el => { el.outerHTML = glyph(el.dataset.glyph); });
    // pestañas genéricas: [role=tablist] > [role=tab][aria-controls]
    document.querySelectorAll('[role="tablist"]').forEach(tl => tl.addEventListener('click', e => {
      const tab = e.target.closest('[role="tab"]'); if (!tab) return;
      tl.querySelectorAll('[role="tab"]').forEach(x => { x.setAttribute('aria-selected', x === tab); const p = document.getElementById(x.getAttribute('aria-controls')); if (p) p.hidden = x !== tab; });
    }));
    // ── Ventana de escritorio: iconos de la barra superior ⇄ vistas del panel derecho ──
    document.querySelectorAll('.frame-desktop').forEach(fr => {
      const panel = fr.querySelector('.rpanel'); if (!panel) return;
      const btns = [...fr.querySelectorAll('.tb-icons .tb-btn')];
      const open = (v) => {
        panel.hidden = !v;
        const has = !!panel.querySelector(`[data-view-panel="${v}"]`);
        panel.querySelectorAll('[data-view-panel]').forEach(p => p.hidden = p.dataset.viewPanel !== (has ? v : 'fallback'));
        btns.forEach(b => b.setAttribute('aria-pressed', b.dataset.view === v || (b.dataset.views || '').split(' ').includes(v)));
        const src = fr.querySelector(`[data-view="${v}"]`); const t = panel.querySelector('[data-rp-title]');
        if (t && src) t.textContent = src.dataset.title || src.dataset.tip || src.textContent.trim();
        fr.dataset.panel = v || '';
      };
      fr._open = open;
      fr.addEventListener('click', e => {
        const b = e.target.closest('[data-view]'); if (!b || !fr.contains(b)) return;
        const v = b.dataset.view; open(fr.dataset.panel === v && b.closest('.tb-icons') ? '' : v); closeMenus();
      });
      panel.querySelector('[data-rp-close]')?.addEventListener('click', () => open(''));
      const q = new URLSearchParams(location.search).get('panel');
      open(fr.dataset.defaultPanel === undefined ? '' : (q && panel.querySelector(`[data-view-panel="${q}"]`) ? q : fr.dataset.defaultPanel));
    });
    // ── Menús desplegables compactos ──
    const closeMenus = (except) => document.querySelectorAll('.menu').forEach(m => { if (m !== except) { m.hidden = true; const b = m.parentNode.querySelector('[aria-haspopup]'); b && b.setAttribute('aria-expanded', 'false'); } });
    document.addEventListener('click', e => {
      const b = e.target.closest('[aria-haspopup="menu"]');
      if (b) { const m = b.parentNode.querySelector('.menu'); const show = m.hidden; closeMenus(m); m.hidden = !show; b.setAttribute('aria-expanded', show); return; }
      const it = e.target.closest('.menu [role="menuitemradio"]');
      if (it) { const m = it.closest('.menu'), g = it.dataset.group || '';
        m.querySelectorAll('[role="menuitemradio"]').forEach(x => { if ((x.dataset.group || '') === g) x.setAttribute('aria-checked', x === it); });
        const out = m.parentNode.querySelector(`[data-out="${g}"]`) || m.parentNode.querySelector('[data-out]'); if (out) out.textContent = it.dataset.label || it.firstChild.textContent.trim(); }
      if (!e.target.closest('.menu')) closeMenus(); else if (e.target.closest('.menu button, .menu a')) closeMenus();
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenus(); });
    // ── Compositor: enviar ⇄ detener (como Claude Code) ──
    document.querySelectorAll('.composer[data-agent]').forEach(c => {
      const ta = c.querySelector('textarea'), btn = c.querySelector('.send-btn'), hint = c.querySelector('.hint'), who = c.dataset.agent;
      const fr = c.closest('.frame-desktop, .frame-mobile') || document;
      const sync = () => {
        const working = c.dataset.working === 'true', typed = ta.value.trim().length > 0;
        const mode = working && !typed ? 'stop' : working ? 'steer' : 'send';
        btn.dataset.mode = mode; btn.disabled = !working && !typed;
        const lab = { stop: `Detener a ${who}`, steer: `Redirigir a ${who}`, send: 'Enviar' }[mode];
        btn.setAttribute('aria-label', lab); btn.dataset.tip = lab;
        btn.innerHTML = ico(mode === 'stop' ? 'stopf' : mode === 'steer' ? 'steer' : 'up');
        if (hint) hint.innerHTML = working ? `${ico('steer', 'i-sm')}${who} trabaja: tu mensaje <b>entra en el turno en curso</b>` : `${ico('stopf', 'i-sm')}Sesión detenida. Escribe para que ${who} retome`;
      };
      ta.addEventListener('input', sync);
      btn.addEventListener('click', () => {
        if (btn.dataset.mode === 'stop') {
          c.dataset.working = 'false';
          fr.querySelectorAll('[data-live]').forEach(m => m.dataset.state = 'stopped');
          fr.querySelectorAll('[data-live-text]').forEach(t => t.textContent = t.dataset.liveText);
        } else { ta.value = ''; }
        sync();
      });
      sync();
    });
    // segmentados
    document.querySelectorAll('.seg').forEach(sg => sg.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; sg.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
    }));
  }
  // Selector de mascota (Crear persona): 10 colores y dos familias de formas, sacados del motor.
  const NAMES = { ink: 'Tinta', slate: 'Pizarra', berry: 'Frambuesa', ember: 'Brasa', honey: 'Miel', moss: 'Musgo', teal: 'Verde azulado', azure: 'Azul', violet: 'Violeta', orchid: 'Orquídea',
    flask: 'Matraz', drop: 'Gota', vial: 'Vial', bubbles: 'Burbujas', slime: 'Baba', gem: 'Gema', cauldron: 'Caldero', shroom: 'Seta',
    circle: 'Círculo', square: 'Cuadrado', triangle: 'Triángulo', hexagon: 'Hexágono', pill: 'Píldora', star: 'Estrella', cloud: 'Nube', rhombus: 'Rombo' };
  function mascotPicker({ colors, shapes, st, onChange }) {
    const PM = window.PotionMascots;
    colors.innerHTML = PM.PALETTE.map(c => `<button type="button" class="sw" role="radio" aria-label="${NAMES[c.id] || c.name}" title="${NAMES[c.id] || c.name}" aria-checked="${c.id === st.color}" data-k="${c.id}" style="--c:var(--pm-c-${c.id});color:var(--pm-e-${c.id})"><svg class="i i-sm"><use href="#i-check"/></svg></button>`).join('');
    const drawShapes = () => { shapes.innerHTML = [['potion', 'Pociones'], ['classic', 'Clásicas']].map(([g, gl]) => `<div class="shp-group"><span class="shp-gl" id="shg-${g}">${gl}</span><div class="shp-row" role="group" aria-labelledby="shg-${g}">${PM.SHAPES.filter(x => x.group === g).map(x =>
      `<button type="button" class="shp" role="radio" aria-label="${NAMES[x.id]}" title="${NAMES[x.id]}" aria-checked="${x.id === st.shape}" data-k="${x.id}">${PM.markup({ shape: x.id, color: st.color, state: 'idle', size: 30, label: NAMES[x.id] })}</button>`).join('')}</div></div>`).join(''); };
    drawShapes();
    const radio = (wrap, key) => wrap.addEventListener('click', e => { const b = e.target.closest('[role=radio]'); if (!b) return;
      wrap.querySelectorAll('[role=radio]').forEach(x => x.setAttribute('aria-checked', x === b)); st[key] = b.dataset.k; if (key === 'color') drawShapes(); onChange && onChange(); });
    radio(colors, 'color'); radio(shapes, 'shape');
  }
  window.Potion = { mascotPicker, MNAMES: NAMES,  ico, glyph, renderMascot, mascot, MSTATE, sidebar, PERSONAS, STATE_LABEL };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
