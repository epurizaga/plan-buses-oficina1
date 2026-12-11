/* ===== Acceso, personas, catálogos, modelo de datos, usuarios y auditoría ===== */
(function () {
  'use strict';
  const cfg = window.APP_CONFIG;
  const sb = supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true } });
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LAT = [-13.5, -11.0], LON = [-77.5, -76.5];
  const PAGE = 20;

  const S = {
    user: null, perfil: null, view: 'dash', loaded: false,
    personas: [], tipos: [], areas: [], distritos: [], modos: [], oficinas: [],
    page: 1, f: { q: '', tipo: '', area: '', dist: '', modo: '', estado: '' },
    auditCache: [], auditTabla: ''
  };
  const isAdmin = () => !!S.perfil && S.perfil.rol === 'admin';

  /* ---------- utilidades de interfaz ---------- */
  function toast(msg, kind) {
    const t = document.createElement('div'); t.className = 'toast ' + (kind || ''); t.textContent = msg;
    $('#toasts').appendChild(t); setTimeout(() => t.remove(), kind === 'err' ? 6500 : 3500);
  }
  function openModal(title, bodyHtml, footHtml) {
    const root = $('#modalRoot');
    root.innerHTML = `<div class="ovl"><div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header><h3>${esc(title)}</h3></header><div class="mbody">${bodyHtml}</div><div class="mfoot">${footHtml}</div></div></div>`;
    const close = () => { root.innerHTML = ''; document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    $('.ovl', root).addEventListener('mousedown', e => { if (e.target.classList.contains('ovl')) close(); });
    return { close, root };
  }
  function confirmBox(title, msg, okLabel) {
    return new Promise(res => {
      const m = openModal(title, `<p style="margin:0;line-height:1.5">${msg}</p>`,
        `<button id="cNo" class="ghost">Cancelar</button><button id="cOk" class="primary">${esc(okLabel || 'Confirmar')}</button>`);
      $('#cNo', m.root).onclick = () => { m.close(); res(false); };
      $('#cOk', m.root).onclick = () => { m.close(); res(true); };
    });
  }
  function errMsg(e) {
    if (!e) return 'Error desconocido';
    const c = e.code, m = e.message || '';
    if (c === '23505') return 'Ya existe un registro con ese valor (duplicado).';
    if (c === '23514') return 'Un valor está fuera del rango permitido (las coordenadas deben estar en Lima).';
    if (c === '23503') return 'No se puede completar: el registro está relacionado con otros datos.';
    if (c === '23502') return 'Falta un dato obligatorio.';
    if (c === '42501' || /row-level security/i.test(m)) return 'No tienes permiso para esta acción.';
    return m;
  }
  const opts = (list, sel, ph, key = 'nombre') =>
    (ph != null ? `<option value="">${esc(ph)}</option>` : '') +
    list.map(x => `<option value="${x.id}" ${String(x.id) === String(sel) ? 'selected' : ''}>${esc(x[key])}</option>`).join('');
  const fmt = n => (n == null ? '' : Number(n).toFixed(6));
  const fecha = iso => new Date(iso).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' });

  /* ---------- acceso ---------- */
  let authMode = 'in';
  function showOnly(which) {
    $('#auth').hidden = which !== 'auth'; $('#pending').hidden = which !== 'pending'; $('#app').hidden = which !== 'app';
  }
  function setAuthMode(m) {
    authMode = m; $$('#authSeg button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
    $('#authGo').textContent = m === 'in' ? 'Ingresar' : 'Crear cuenta';
    $('#aPass').autocomplete = m === 'in' ? 'current-password' : 'new-password';
    authMsg('');
  }
  function authMsg(t, ok) { const e = $('#authMsg'); e.textContent = t; e.className = 'auth-msg' + (ok ? ' ok' : ''); }
  async function doAuth() {
    const email = $('#aEmail').value.trim(), pass = $('#aPass').value;
    if (!/^\S+@\S+\.\S+$/.test(email)) return authMsg('Escribe un correo válido.');
    if (pass.length < 8) return authMsg('La contraseña debe tener al menos 8 caracteres.');
    const btn = $('#authGo'); btn.disabled = true; authMsg('');
    try {
      if (authMode === 'in') {
        const { data, error } = await sb.auth.signInWithPassword({ email, password: pass });
        if (error) throw error;
        await afterLogin(data.user);
      } else {
        const { data, error } = await sb.auth.signUp({ email, password: pass, options: { emailRedirectTo: location.origin + location.pathname } });
        if (error) throw error;
        if (data.session) await afterLogin(data.user);
        else { authMsg('Cuenta creada. Revisa tu correo para confirmarla y luego ingresa.', true); setAuthMode('in'); authMsg('Cuenta creada. Revisa tu correo para confirmarla y luego ingresa.', true); }
      }
    } catch (e) {
      const m = e.message || '';
      authMsg(/invalid login/i.test(m) ? 'Correo o contraseña incorrectos.' : /not confirmed/i.test(m) ? 'Debes confirmar tu correo antes de ingresar.' : /already registered/i.test(m) ? 'Ese correo ya está registrado. Usa "Ingresar".' : m);
    } finally { btn.disabled = false; }
  }
  async function logout() { await sb.auth.signOut(); S.user = S.perfil = null; S.loaded = false; showOnly('auth'); }

  async function afterLogin(user) {
    S.user = user;
    const { data, error } = await sb.from('perfiles').select('*').eq('user_id', user.id).maybeSingle();
    if (error || !data) { toast('No se pudo leer tu perfil: ' + errMsg(error), 'err'); return showOnly('auth'); }
    S.perfil = data;
    if (data.rol === 'pendiente') { $('#pendMail').textContent = data.email; return showOnly('pending'); }
    $('#whoMail').textContent = data.email;
    const r = $('#whoRol'); r.textContent = data.rol === 'admin' ? 'Administrador' : 'Lector'; r.className = 'badge ' + data.rol;
    $$('[data-admin]').forEach(b => b.hidden = !isAdmin());
    $$('[data-admin-only]').forEach(b => b.hidden = !isAdmin());
    showOnly('app');
    go('dash', true);
    await reloadData();
    if (isAdmin()) refreshPendingCount();
  }

  /* ---------- carga de datos ---------- */
  async function reloadData() {
    const st = $('#status'); if (st) { st.textContent = 'Cargando datos…'; st.className = 'busy'; }
    const [p, t, a, d, m, o] = await Promise.all([
      sb.from('v_personas').select('*').order('tipo_id').order('numero').limit(5000),
      sb.from('tipos_personal').select('*').order('id'),
      sb.from('areas').select('*').order('nombre'),
      sb.from('distritos').select('*').order('nombre'),
      sb.from('modos_transporte').select('*').order('id'),
      sb.from('oficinas').select('*').order('id')
    ]);
    const bad = [p, t, a, d, m, o].find(r => r.error);
    if (bad) { toast('Error al leer datos: ' + errMsg(bad.error), 'err'); if (st) { st.textContent = 'Error: ' + errMsg(bad.error); st.className = 'err'; } return; }
    S.personas = p.data; S.tipos = t.data; S.areas = a.data; S.distritos = d.data; S.modos = m.data; S.oficinas = o.data; S.loaded = true;
    pushToDashboard();
    renderPersonas(); renderCatalogos();
    if (S.view === 'modelo') renderModelo();
  }
  function pushToDashboard() {
    const rows = S.personas.map(r => ({
      nombre: r.nombre, sede: r.sede, tipo: r.tipo, modo: r.modo, area: r.area, distrito: r.distrito,
      trabaja: r.trabaja ? 'SI' : 'NO', lat: r.lat, lon: r.lon
    }));
    const of = S.oficinas[0];
    window.DASH.setData(rows, of ? [of.lat, of.lon] : null);
  }

  /* ---------- navegación ---------- */
  function go(view, silent) {
    if (!silent && !S.loaded && view !== 'dash') return;
    S.view = view;
    $$('#mainnav button').forEach(b => b.classList.toggle('on', b.dataset.view === view));
    $$('.view').forEach(v => v.hidden = v.id !== 'view-' + view);
    if (view === 'dash') setTimeout(() => window.DASH.refit(), 30);
    if (view === 'modelo') renderModelo();
    if (view === 'usuarios') loadUsuarios();
    if (view === 'auditoria') loadAuditoria();
  }

  /* ---------- PERSONAS ---------- */
  function buildFilterSelects() {
    const keep = { t: $('#pTipo').value, a: $('#pArea').value, d: $('#pDist').value, m: $('#pModo').value };
    $('#pTipo').innerHTML = opts(S.tipos, keep.t, 'Todos los tipos');
    $('#pArea').innerHTML = opts(S.areas, keep.a, 'Todas las áreas');
    $('#pDist').innerHTML = opts(S.distritos, keep.d, 'Todos los distritos');
    $('#pModo').innerHTML = opts(S.modos, keep.m, 'Todos los modos');
  }
  function filtered() {
    const f = S.f, q = f.q.toLowerCase();
    return S.personas.filter(p =>
      (!q || (p.nombre + ' ' + p.area + ' ' + p.distrito + ' ' + p.modo).toLowerCase().includes(q)) &&
      (!f.tipo || String(p.tipo_id) === f.tipo) && (!f.area || String(p.area_id) === f.area) &&
      (!f.dist || String(p.distrito_id) === f.dist) && (!f.modo || String(p.modo_id) === f.modo) &&
      (!f.estado || (f.estado === '1') === p.trabaja));
  }
  function renderPersonas() {
    buildFilterSelects();
    const list = filtered(), pages = Math.max(1, Math.ceil(list.length / PAGE));
    if (S.page > pages) S.page = pages;
    const slice = list.slice((S.page - 1) * PAGE, S.page * PAGE), adm = isAdmin();
    $('#pTable').innerHTML = list.length ? `<table class="dtable"><thead><tr><th>Código</th><th>Tipo</th><th>Área</th><th>Distrito</th><th>Cómo se desplaza</th><th>Estado</th><th>Coordenadas</th>${adm ? '<th></th>' : ''}</tr></thead><tbody>` +
      slice.map(p => `<tr><td class="code">${esc(p.nombre)}</td>
        <td><span class="tag"><i style="background:${p.tipo === 'Empleado' ? '#1E6FD9' : '#E53935'}"></i>${esc(p.tipo)}</span></td>
        <td>${esc(p.area)}</td><td>${esc(p.distrito)}</td><td>${esc(p.modo)}</td>
        <td><span class="badge ${p.trabaja ? 'ok' : 'off'}">${p.trabaja ? 'Trabaja' : 'Ya no trabaja'}</span></td>
        <td class="coord">${fmt(p.lat)}, ${fmt(p.lon)}</td>
        ${adm ? `<td class="act"><button class="small" data-edit="${p.id}">Editar</button><button class="small danger" data-del="${p.id}">Eliminar</button></td>` : ''}</tr>`).join('') + '</tbody></table>'
      : '<div class="empty">No hay personas con esos filtros.</div>';
    $('#pPager').innerHTML = `<span>${list.length} de ${S.personas.length} personas</span><div><button class="small" id="pPrev" ${S.page <= 1 ? 'disabled' : ''}>← Anterior</button><span style="align-self:center">Página ${S.page} / ${pages}</span><button class="small" id="pNext" ${S.page >= pages ? 'disabled' : ''}>Siguiente →</button></div>`;
    $('#pPrev').onclick = () => { S.page--; renderPersonas(); };
    $('#pNext').onclick = () => { S.page++; renderPersonas(); };
    $$('[data-edit]').forEach(b => b.onclick = () => personaForm(S.personas.find(p => String(p.id) === b.dataset.edit)));
    $$('[data-del]').forEach(b => b.onclick = () => borrarPersona(S.personas.find(p => String(p.id) === b.dataset.del)));
  }
  const nextNum = tipoId => 1 + Math.max(0, ...S.personas.filter(p => String(p.tipo_id) === String(tipoId)).map(p => p.numero));

  function personaForm(p) {
    const edit = !!p, t0 = edit ? p.tipo_id : S.tipos[0].id;
    const body = `<div class="grid2">
      <div class="fld full"><label>Código</label><div class="codebox" id="fCode"></div><div class="hint">${edit ? 'El código no se puede cambiar.' : 'Se asigna automáticamente. No se ingresan nombres reales.'}</div></div>
      ${edit ? '' : `<div class="fld full"><label for="fTipo">Tipo</label><select id="fTipo">${opts(S.tipos, t0)}</select></div>`}
      <div class="fld"><label for="fOfi">Oficina</label><select id="fOfi">${opts(S.oficinas, edit ? p.oficina_id : S.oficinas[0] && S.oficinas[0].id)}</select></div>
      <div class="fld"><label for="fArea">Área</label><select id="fArea">${opts(S.areas, edit ? p.area_id : '', 'Selecciona…')}</select></div>
      <div class="fld"><label for="fDist">Distrito</label><select id="fDist">${opts(S.distritos, edit ? p.distrito_id : '', 'Selecciona…')}</select></div>
      <div class="fld"><label for="fModo">Cómo se desplaza hoy</label><select id="fModo">${opts(S.modos, edit ? p.modo_id : '', 'Selecciona…')}</select></div>
      <div class="fld full"><label for="fPaste">Pegar coordenadas (opcional)</label><input id="fPaste" placeholder="Ej: -12.0472, -77.1258 (copiado de Google Maps)"></div>
      <div class="fld"><label for="fLat">Latitud</label><input id="fLat" inputmode="decimal" value="${edit ? p.lat : ''}" placeholder="-12.046374"></div>
      <div class="fld"><label for="fLon">Longitud</label><input id="fLon" inputmode="decimal" value="${edit ? p.lon : ''}" placeholder="-77.042793"></div>
      <div class="fld full"><label class="switch"><input type="checkbox" id="fTrab" ${!edit || p.trabaja ? 'checked' : ''}> Trabaja actualmente en la oficina</label></div>
    </div><div id="fErr" class="formerr" hidden></div>`;
    const m = openModal(edit ? 'Editar ' + p.nombre : 'Nueva persona', body,
      `<button id="fCancel" class="ghost">Cancelar</button><button id="fSave" class="primary">${edit ? 'Guardar cambios' : 'Agregar persona'}</button>`);
    const R = m.root, $r = s => $(s, R);
    const updCode = () => {
      if (edit) { $r('#fCode').textContent = p.nombre; return; }
      const tid = $r('#fTipo').value, t = S.tipos.find(x => String(x.id) === tid);
      $r('#fCode').textContent = t.nombre + ' ' + nextNum(tid);
    };
    if (!edit) $r('#fTipo').onchange = updCode;
    updCode();
    $r('#fPaste').oninput = e => {
      const mm = e.target.value.match(/(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)/);
      if (mm) { $r('#fLat').value = mm[1]; $r('#fLon').value = mm[2]; }
    };
    $r('#fCancel').onclick = m.close;
    $r('#fSave').onclick = async () => {
      $$('.bad', R).forEach(x => x.classList.remove('bad')); const err = $r('#fErr'); err.hidden = true;
      const bads = [], need = (id, ok) => { if (!ok) { $r(id).classList.add('bad'); bads.push(id); } };
      const lat = parseFloat($r('#fLat').value.replace(',', '.')), lon = parseFloat($r('#fLon').value.replace(',', '.'));
      need('#fOfi', !!$r('#fOfi').value); need('#fArea', !!$r('#fArea').value); need('#fDist', !!$r('#fDist').value); need('#fModo', !!$r('#fModo').value);
      need('#fLat', isFinite(lat) && lat >= LAT[0] && lat <= LAT[1]); need('#fLon', isFinite(lon) && lon >= LON[0] && lon <= LON[1]);
      if (bads.length) {
        err.hidden = false;
        err.textContent = bads.some(b => b === '#fLat' || b === '#fLon')
          ? `Revisa los campos marcados. La latitud debe estar entre ${LAT[0]} y ${LAT[1]}, y la longitud entre ${LON[0]} y ${LON[1]} (zona de Lima).`
          : 'Completa los campos marcados en rojo.';
        return;
      }
      const row = { oficina_id: +$r('#fOfi').value, area_id: +$r('#fArea').value, distrito_id: +$r('#fDist').value, modo_id: +$r('#fModo').value, trabaja: $r('#fTrab').checked, lat, lon };
      const btn = $r('#fSave'); btn.disabled = true;
      let res;
      if (edit) res = await sb.from('personas').update(row).eq('id', p.id);
      else { const tid = +$r('#fTipo').value; res = await sb.from('personas').insert({ ...row, tipo_id: tid, numero: nextNum(tid) }); }
      btn.disabled = false;
      if (res.error) { err.hidden = false; err.textContent = errMsg(res.error); return; }
      m.close(); toast(edit ? 'Cambios guardados' : 'Persona agregada', 'ok'); await reloadData();
    };
  }
  async function borrarPersona(p) {
    if (!(await confirmBox('Eliminar persona', `¿Eliminar a <b>${esc(p.nombre)}</b> de la base de datos?<br><span class="muted">El movimiento quedará registrado en la auditoría. Si solo dejó la empresa, es mejor editarla y desmarcar “Trabaja actualmente”.</span>`, 'Sí, eliminar'))) return;
    const { error } = await sb.from('personas').delete().eq('id', p.id);
    if (error) return toast(errMsg(error), 'err');
    toast(p.nombre + ' eliminado', 'ok'); await reloadData();
  }

  /* ---------- CATÁLOGOS ---------- */
  const CATS = [
    { key: 'areas', tabla: 'areas', titulo: 'Áreas', icon: '🏷️', fk: 'area_id', campos: [{ k: 'nombre', l: 'Nombre del área', t: 'text', req: true }] },
    { key: 'distritos', tabla: 'distritos', titulo: 'Distritos', icon: '📍', fk: 'distrito_id', campos: [{ k: 'nombre', l: 'Nombre del distrito', t: 'text', req: true }] },
    { key: 'modos', tabla: 'modos_transporte', titulo: 'Modos de transporte', icon: '🚏', fk: 'modo_id',
      campos: [{ k: 'nombre', l: 'Nombre', t: 'text', req: true }, { k: 'es_corporativo', l: 'Es vehículo corporativo (no entra al plan de buses)', t: 'bool' }] },
    { key: 'oficinas', tabla: 'oficinas', titulo: 'Oficinas', icon: '🏢', fk: 'oficina_id',
      campos: [{ k: 'nombre', l: 'Nombre', t: 'text', req: true }, { k: 'sede', l: 'Sede (el plan se calcula por sede)', t: 'text', req: true },
        { k: 'lat', l: 'Latitud', t: 'num', min: LAT[0], max: LAT[1], req: true }, { k: 'lon', l: 'Longitud', t: 'num', min: LON[0], max: LON[1], req: true }] }
  ];
  function renderCatalogos() {
    const adm = isAdmin();
    $('#catGrid').innerHTML = CATS.map(c => {
      const list = S[c.key];
      return `<div class="card catcard"><h3><span>${c.icon} ${c.titulo} <small>${list.length}</small></span>${adm ? `<button class="small primary" data-cadd="${c.key}">＋ Agregar</button>` : ''}</h3>
      <div class="catlist">${list.map(x => {
        const n = S.personas.filter(p => p[c.fk] === x.id).length;
        const sub = c.key === 'oficinas' ? `<small>${esc(x.sede)} · ${fmt(x.lat)}, ${fmt(x.lon)}</small>` : c.key === 'modos' && x.es_corporativo ? '<small>Corporativo · fuera del plan</small>' : '';
        return `<div class="catrow"><div class="nm">${esc(x.nombre)}${sub}</div><span class="use" title="Personas que lo usan">${n} ${n === 1 ? 'persona' : 'personas'}</span>
          ${adm ? `<button class="small" data-cedit="${c.key}:${x.id}">Editar</button><button class="small danger" data-cdel="${c.key}:${x.id}" ${n ? 'disabled title="En uso: no se puede eliminar"' : ''}>✕</button>` : ''}</div>`;
      }).join('')}</div></div>`;
    }).join('');
    $$('[data-cadd]').forEach(b => b.onclick = () => catForm(CATS.find(c => c.key === b.dataset.cadd)));
    $$('[data-cedit]').forEach(b => { const [k, id] = b.dataset.cedit.split(':'); b.onclick = () => catForm(CATS.find(c => c.key === k), S[k].find(x => String(x.id) === id)); });
    $$('[data-cdel]').forEach(b => { const [k, id] = b.dataset.cdel.split(':'); b.onclick = () => catDelete(CATS.find(c => c.key === k), S[k].find(x => String(x.id) === id)); });
  }
  function catForm(c, item) {
    const edit = !!item;
    const body = '<div class="grid2">' + c.campos.map(f => f.t === 'bool'
      ? `<div class="fld full"><label class="switch"><input type="checkbox" id="c_${f.k}" ${item && item[f.k] ? 'checked' : ''}> ${esc(f.l)}</label></div>`
      : `<div class="fld ${f.t === 'text' ? 'full' : ''}"><label for="c_${f.k}">${esc(f.l)}</label><input id="c_${f.k}" ${f.t === 'num' ? 'inputmode="decimal"' : ''} value="${item ? esc(item[f.k]) : ''}"></div>`).join('') +
      '</div><div id="cErr" class="formerr" hidden></div>';
    const m = openModal((edit ? 'Editar ' : 'Agregar ') + c.titulo.toLowerCase().replace(/s$/, ''), body,
      '<button id="cX" class="ghost">Cancelar</button><button id="cS" class="primary">Guardar</button>');
    $('#cX', m.root).onclick = m.close;
    $('#cS', m.root).onclick = async () => {
      const row = {}, err = $('#cErr', m.root); err.hidden = true;
      for (const f of c.campos) {
        const el = $('#c_' + f.k, m.root);
        if (f.t === 'bool') row[f.k] = el.checked;
        else if (f.t === 'num') {
          const v = parseFloat(String(el.value).replace(',', '.'));
          if (!isFinite(v) || v < f.min || v > f.max) { err.hidden = false; err.textContent = `${f.l} debe estar entre ${f.min} y ${f.max}.`; return; }
          row[f.k] = v;
        } else {
          const v = el.value.trim();
          if (f.req && !v) { err.hidden = false; err.textContent = 'Completa todos los campos.'; return; }
          row[f.k] = v;
        }
      }
      const r = edit ? await sb.from(c.tabla).update(row).eq('id', item.id) : await sb.from(c.tabla).insert(row);
      if (r.error) { err.hidden = false; err.textContent = errMsg(r.error); return; }
      m.close(); toast('Guardado', 'ok'); await reloadData();
    };
  }
  async function catDelete(c, item) {
    if (!(await confirmBox('Eliminar', `¿Eliminar <b>${esc(item.nombre)}</b> de ${c.titulo.toLowerCase()}?`, 'Sí, eliminar'))) return;
    const { error } = await sb.from(c.tabla).delete().eq('id', item.id);
    if (error) return toast(errMsg(error), 'err');
    toast('Eliminado', 'ok'); await reloadData();
  }

  /* ---------- MODELO DE DATOS (diagrama) ---------- */
  async function renderModelo() {
    const W = 232, RH = 22, HH = 36;
    const T = {
      tipos_personal: { x: 28, y: 24, g: 'cat', cols: [['id', 'PK'], ['nombre']] },
      oficinas: { x: 28, y: 150, g: 'cat', cols: [['id', 'PK'], ['nombre'], ['sede'], ['lat'], ['lon']] },
      areas: { x: 28, y: 340, g: 'cat', cols: [['id', 'PK'], ['nombre']] },
      personas: { x: 372, y: 46, g: 'core', w: 250, cols: [['id', 'PK'], ['tipo_id', 'FK'], ['numero'], ['oficina_id', 'FK'], ['area_id', 'FK'], ['distrito_id', 'FK'], ['modo_id', 'FK'], ['trabaja'], ['lat'], ['lon'], ['created_at'], ['updated_at']] },
      distritos: { x: 718, y: 24, g: 'cat', cols: [['id', 'PK'], ['nombre']] },
      modos_transporte: { x: 718, y: 150, g: 'cat', cols: [['id', 'PK'], ['nombre'], ['es_corporativo']] },
      perfiles: { x: 372, y: 440, g: 'sec', w: 250, cols: [['user_id', 'PK'], ['email'], ['rol'], ['created_at']] },
      auditoria: { x: 718, y: 340, g: 'sec', cols: [['id', 'PK'], ['fecha'], ['usuario_email'], ['tabla'], ['registro_id'], ['accion'], ['antes'], ['despues']] }
    };
    const counts = {
      tipos_personal: S.tipos.length, oficinas: S.oficinas.length, areas: S.areas.length, personas: S.personas.length,
      distritos: S.distritos.length, modos_transporte: S.modos.length, perfiles: null, auditoria: null
    };
    if (isAdmin()) {
      const [a, b] = await Promise.all([sb.from('perfiles').select('*', { count: 'exact', head: true }), sb.from('auditoria').select('*', { count: 'exact', head: true })]);
      counts.perfiles = a.count; counts.auditoria = b.count;
    }
    const HC = { cat: '#F3D985', core: '#000', sec: '#8E857F' }, HT = { cat: '#000', core: '#fff', sec: '#fff' };
    const w = t => t.w || W, h = t => HH + t.cols.length * RH;
    const rowY = (t, name) => t.y + HH + t.cols.findIndex(c => c[0] === name) * RH + RH / 2;
    const P = T.personas; let edges = '';
    const rel = [['tipos_personal', 'tipo_id', 'L'], ['oficinas', 'oficina_id', 'L'], ['areas', 'area_id', 'L'], ['distritos', 'distrito_id', 'R'], ['modos_transporte', 'modo_id', 'R']];
    rel.forEach(([tn, fk, side]) => {
      const t = T[tn], y1 = rowY(t, 'id'), y2 = rowY(P, fk);
      const x1 = side === 'L' ? t.x + w(t) : t.x, x2 = side === 'L' ? P.x : P.x + w(P), dx = (x2 - x1) / 2;
      edges += `<path d="M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}" fill="none" stroke="#8E857F" stroke-width="1.6"/>
        <circle cx="${x1}" cy="${y1}" r="3.5" fill="#8E857F"/><text x="${x1 + (side === 'L' ? 8 : -8)}" y="${y1 - 7}" font-size="11" font-weight="700" fill="#5b544f" text-anchor="${side === 'L' ? 'start' : 'end'}">1</text>
        <text x="${x2 + (side === 'L' ? -8 : 8)}" y="${y2 - 6}" font-size="11" font-weight="700" fill="#5b544f" text-anchor="${side === 'L' ? 'end' : 'start'}">N</text>
        <path d="M${x2},${y2} l${side === 'L' ? -8 : 8},-5 m${side === 'L' ? 8 : -8},5 l${side === 'L' ? -8 : 8},5" stroke="#8E857F" stroke-width="1.6" fill="none"/>`;
    });
    // auditoría observa a personas (trigger)
    const A = T.auditoria;
    edges += `<path d="M${P.x + w(P) / 2},${P.y + h(P)} C${P.x + w(P) / 2},${A.y + 40} ${A.x - 60},${A.y + 40} ${A.x},${A.y + 40}" fill="none" stroke="#b42318" stroke-width="1.4" stroke-dasharray="5 4"/>
      <text x="${P.x + w(P) / 2 + 10}" y="${P.y + h(P) + 42}" font-size="11" fill="#b42318">registra cada cambio (trigger)</text>`;
    let boxes = '';
    Object.entries(T).forEach(([n, t]) => {
      const H = h(t), bw = w(t);
      boxes += `<g><rect x="${t.x + 2}" y="${t.y + 3}" width="${bw}" height="${H}" rx="10" fill="rgba(0,0,0,.10)"/>
        <rect x="${t.x}" y="${t.y}" width="${bw}" height="${H}" rx="10" fill="#fff" stroke="#d9d3cd"/>
        
        <rect x="${t.x}" y="${t.y}" width="${bw}" height="${HH}" rx="10" fill="${HC[t.g]}"/><rect x="${t.x}" y="${t.y + HH - 10}" width="${bw}" height="10" fill="${HC[t.g]}"/>
        <text x="${t.x + 12}" y="${t.y + 23}" font-size="13.5" font-weight="700" fill="${HT[t.g]}">${n}</text>
        <text x="${t.x + bw - 12}" y="${t.y + 23}" font-size="11" fill="${HT[t.g]}" text-anchor="end" opacity=".85">${counts[n] == null ? '' : counts[n] + ' filas'}</text>`;
      t.cols.forEach((c, i) => {
        const y = t.y + HH + i * RH;
        boxes += `${i % 2 ? `<rect x="${t.x + 1}" y="${y}" width="${bw - 2}" height="${RH}" fill="#faf8f6"/>` : ''}
          <text x="${t.x + 12}" y="${y + 15}" font-size="12" fill="#222">${c[0]}</text>
          ${c[1] ? `<rect x="${t.x + bw - 38}" y="${y + 4}" width="26" height="14" rx="4" fill="${c[1] === 'PK' ? '#F3D985' : '#d6e6fb'}"/><text x="${t.x + bw - 25}" y="${y + 14.5}" font-size="9.5" font-weight="700" text-anchor="middle" fill="#000">${c[1]}</text>` : ''}`;
      });
      boxes += '</g>';
    });
    const note = `<text x="${T.perfiles.x}" y="${T.perfiles.y + h(T.perfiles) + 18}" font-size="11" fill="#6b645f">user_id → auth.users (Supabase Auth)</text>`;
    const leg = `<g font-size="11" fill="#5b544f"><rect x="28" y="460" width="14" height="14" rx="3" fill="#F3D985"/><text x="48" y="471">Catálogos</text><rect x="28" y="482" width="14" height="14" rx="3" fill="#000"/><text x="48" y="493">Núcleo</text><rect x="28" y="504" width="14" height="14" rx="3" fill="#8E857F"/><text x="48" y="515">Seguridad y control</text></g>`;
    $('#erWrap').innerHTML = `<svg viewBox="0 0 980 600" xmlns="http://www.w3.org/2000/svg" font-family="Segoe UI,Arial,sans-serif" role="img" aria-label="Diagrama entidad-relación">${edges}${boxes}${note}${leg}</svg>`;
    const emp = S.personas.filter(p => p.tipo === 'Empleado').length, tr = S.personas.filter(p => p.tipo === 'Trainee').length;
    $('#erStats').innerHTML = [['Personas', S.personas.length], ['Empleados', emp], ['Trainees', tr], ['Áreas', S.areas.length], ['Distritos', S.distritos.length], ['Relaciones (FK)', 5]]
      .map(([l, v]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');
  }

  /* ---------- USUARIOS ---------- */
  async function loadUsuarios() {
    const { data, error } = await sb.from('perfiles').select('*').order('created_at');
    if (error) { $('#uTable').innerHTML = `<div class="empty">${esc(errMsg(error))}</div>`; return; }
    const pend = data.filter(u => u.rol === 'pendiente').length; setPend(pend);
    $('#uTable').innerHTML = `<table class="dtable"><thead><tr><th>Correo</th><th>Registro</th><th>Rol</th></tr></thead><tbody>` + data.map(u => `<tr>
      <td class="code">${esc(u.email)} ${u.user_id === S.user.id ? '<span class="badge">tú</span>' : ''}</td><td>${fecha(u.created_at)}</td>
      <td><select data-uid="${u.user_id}" data-prev="${u.rol}"><option value="pendiente" ${u.rol === 'pendiente' ? 'selected' : ''}>Pendiente</option><option value="lector" ${u.rol === 'lector' ? 'selected' : ''}>Lector (solo ver)</option><option value="admin" ${u.rol === 'admin' ? 'selected' : ''}>Administrador</option></select></td></tr>`).join('') + '</tbody></table>';
    $$('#uTable select').forEach(sel => sel.onchange = async () => {
      const own = sel.dataset.uid === S.user.id;
      if (own && !(await confirmBox('Cambiar tu propio rol', 'Vas a cambiar <b>tu propio</b> rol. Si dejas de ser administrador perderás estas pantallas. ¿Continuar?', 'Continuar'))) { sel.value = sel.dataset.prev; return; }
      const { error } = await sb.from('perfiles').update({ rol: sel.value }).eq('user_id', sel.dataset.uid);
      if (error) { toast(errMsg(error), 'err'); sel.value = sel.dataset.prev; return; }
      sel.dataset.prev = sel.value; toast('Rol actualizado', 'ok');
      if (own) { const { data } = await sb.from('perfiles').select('*').eq('user_id', S.user.id).single(); S.perfil = data; await afterLogin(S.user); } else loadUsuarios();
    });
  }
  function setPend(n) { const d = $('#pendCount'); d.hidden = !n; d.textContent = n; }
  async function refreshPendingCount() {
    const { count } = await sb.from('perfiles').select('*', { count: 'exact', head: true }).eq('rol', 'pendiente'); setPend(count || 0);
  }

  /* ---------- AUDITORÍA ---------- */
  const IDMAP = { tipo_id: 'tipos', oficina_id: 'oficinas', area_id: 'areas', distrito_id: 'distritos', modo_id: 'modos' };
  const prettyVal = (k, v) => {
    if (v == null) return '—'; if (typeof v === 'boolean') return v ? 'sí' : 'no';
    if (IDMAP[k]) { const r = S[IDMAP[k]].find(x => x.id === v); if (r) return r.nombre; }
    return String(v);
  };
  function resumen(a) {
    const skip = new Set(['updated_at', 'created_at', 'id']);
    if (a.accion === 'UPDATE') {
      const ch = Object.keys(a.despues || {}).filter(k => !skip.has(k) && JSON.stringify(a.antes[k]) !== JSON.stringify(a.despues[k]));
      return ch.length ? ch.map(k => `<b>${esc(k)}</b>: ${esc(prettyVal(k, a.antes[k]))} → ${esc(prettyVal(k, a.despues[k]))}`).join('<br>') : 'Sin cambios visibles';
    }
    const o = a.accion === 'INSERT' ? a.despues : a.antes;
    return Object.keys(o || {}).filter(k => !skip.has(k)).slice(0, 7).map(k => `<b>${esc(k)}</b>: ${esc(prettyVal(k, o[k]))}`).join(' · ');
  }
  async function loadAuditoria() {
    const { data, error } = await sb.from('auditoria').select('*').order('fecha', { ascending: false }).limit(300);
    if (error) { $('#aTable').innerHTML = `<div class="empty">${esc(errMsg(error))}</div>`; return; }
    S.auditCache = data;
    const tablas = [...new Set(data.map(a => a.tabla))].sort(), cur = S.auditTabla;
    $('#aTabla').innerHTML = '<option value="">Todas las tablas</option>' + tablas.map(t => `<option ${t === cur ? 'selected' : ''}>${esc(t)}</option>`).join('');
    renderAuditoria();
  }
  function renderAuditoria() {
    const list = S.auditCache.filter(a => !S.auditTabla || a.tabla === S.auditTabla);
    const cls = { INSERT: 'ins', UPDATE: 'upd', DELETE: 'del' }, lab = { INSERT: 'Alta', UPDATE: 'Cambio', DELETE: 'Baja' };
    $('#aTable').innerHTML = list.length ? `<table class="dtable"><thead><tr><th>Fecha</th><th>Usuario</th><th>Tabla</th><th>Acción</th><th>Detalle</th></tr></thead><tbody>` +
      list.map(a => `<tr><td>${fecha(a.fecha)}</td><td>${esc(a.usuario_email || 'sistema')}</td><td>${esc(a.tabla)} <span class="muted">#${esc(a.registro_id)}</span></td><td><span class="badge ${cls[a.accion]}">${lab[a.accion]}</span></td><td style="font-size:12px">${resumen(a)}</td></tr>`).join('') + '</tbody></table>'
      : '<div class="empty">Aún no hay movimientos registrados. Aparecerán aquí cuando alguien agregue, modifique o elimine datos.</div>';
  }

  /* ---------- eventos ---------- */
  function bind() {
    $$('#authSeg button').forEach(b => b.onclick = () => setAuthMode(b.dataset.m));
    $('#authGo').onclick = doAuth;
    ['#aEmail', '#aPass'].forEach(id => $(id).addEventListener('keydown', e => { if (e.key === 'Enter') doAuth(); }));
    $('#btnOut').onclick = logout; $('#pendOut').onclick = logout;
    $('#pendRefresh').onclick = async () => { const { data: { user } } = await sb.auth.getUser(); if (user) await afterLogin(user); };
    $$('#mainnav button').forEach(b => b.onclick = () => go(b.dataset.view));
    $('#pNew').onclick = () => personaForm(null);
    const hook = (id, key) => $(id).addEventListener(key === 'q' ? 'input' : 'change', e => { S.f[key] = e.target.value; S.page = 1; renderPersonas(); });
    hook('#pQ', 'q'); hook('#pTipo', 'tipo'); hook('#pArea', 'area'); hook('#pDist', 'dist'); hook('#pModo', 'modo'); hook('#pEstado', 'estado');
    $('#pClear').onclick = () => { S.f = { q: '', tipo: '', area: '', dist: '', modo: '', estado: '' }; $('#pQ').value = ''; $('#pEstado').value = ''; S.page = 1; renderPersonas(); };
    $('#aTabla').onchange = e => { S.auditTabla = e.target.value; renderAuditoria(); };
  }

  window.App = { reloadData, go };
  bind(); setAuthMode('in');
  (async () => {
    const { data: { session } } = await sb.auth.getSession();
    if (session) await afterLogin(session.user); else showOnly('auth');
  })();
})();
