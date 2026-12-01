/* ============================================================
   Algodín · asistente de datos LIVES (PRUEBA, solo portal antiguo)
   - Solo se activa cuando entra ctalepcio (lo llama entrarAlPortal).
   - Guiado, sin IA: entiende palabras clave, filtros simples (semana,
     línea, grupo, cliente, taller) y botones de respuesta rápida.
   - Solo LEE lo mismo que ven las herramientas (lectura libre de la base).
   - Opiniones y alertas con reglas fijas, escritas en cada respuesta.
   - Cada pregunta se anota con chat_api('anotar') en chat_consultas
     (registro Ch01), para revisar qué se pregunta y qué no entendió.
   - Nunca muestra datos personales (DNI, teléfonos, padrón): solo conteos.
   ============================================================ */
(function(){
  'use strict';
  if (window.lvChatIniciar) return;

  var URL = 'https://xxfufpddgoyhbotjmaiy.supabase.co/rest/v1/';
  var KEY = 'sb_publishable_1g-n6UT70EUlNAo8Lyc04w_jKR4LpXZ';
  var BASE = (function(){
    var s = document.currentScript && document.currentScript.src;
    return s ? s.replace(/[^\/]*$/, '') : './chatbot/';
  })();
  var USUARIO = '';

  /* Reglas de alerta (se muestran tal cual en las respuestas) */
  var R = { subePts: 5, subeVeces: 1.3, minN: 10, diasSinDatos: 5, diasPorLiquidar: 30 };

  var TIPOS = { LINEAS: 'Auditoría de líneas', SERVINSP: 'Servicio de inspección',
                EMPAQUE: 'Auditoría de empaque', CLIENTE: 'Auditoría de cliente' };

  /* Clientes: prefijo del grupo (cat_clientes). Se completa con la base al abrir. */
  var CLIENTES = { PEC: 'PERUVIAN', THY: 'THEORY', EFI: 'EILEEN FISHER', PAK: 'PAKA', VIN: 'VINCE',
                   CQE: 'CRIQUET', COY: 'COYUCHI', STD: 'STRAIGHT DOWN', HEL: 'HELMUT LANG', MMF: 'MM LAFLEUR',
                   JAZ: 'JAZMIN CHEBAR', QMA: 'QUIMA', ATI: 'ALTI', TLE: 'THIMBLE' };

  /* ---------- utilidades ---------- */
  function hoyStr(){ return iso(new Date()); }
  function iso(d){ return d.getFullYear() + '-' + ('0'+(d.getMonth()+1)).slice(-2) + '-' + ('0'+d.getDate()).slice(-2); }
  function sumar(s, n){ var d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); }
  function dias(a, b){ return Math.round((new Date(String(b).slice(0,10)+'T12:00:00') - new Date(String(a).slice(0,10)+'T12:00:00')) / 864e5); }
  function fc(s){ if(!s) return '—'; var p = String(s).slice(0,10).split('-'); return p.length < 3 ? String(s) : p[2] + '/' + p[1] + '/' + p[0]; }
  function fcc(s){ return fc(s).slice(0,5); }
  function pct(n, d){ return d ? (n / d * 100) : null; }
  function fp(v){ return v == null || !isFinite(v) ? '—' : v.toFixed(1).replace('.', ',') + '%'; }
  function f1(v){ return v == null || !isFinite(v) ? '—' : v.toFixed(1).replace('.', ','); }
  function fn(v){ return String(Math.round(v || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  function sol(v){ return 'S/ ' + fn(v); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
  function norm(s){ return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function lunes(s){ var d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return iso(d); }
  function lunesISO(anio, sem){ var d = new Date(anio, 0, 4, 12); d.setDate(d.getDate() - (d.getDay() + 6) % 7 + (sem - 1) * 7); return iso(d); }
  function semanaISO(s){
    var d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + 3 - (d.getDay() + 6) % 7);
    var a = d.getFullYear(), e = new Date(a, 0, 4, 12);
    return { anio: a, sem: 1 + Math.round(((d - e) / 864e5 - 3 + (e.getDay() + 6) % 7) / 7) };
  }
  function numLinea(s){ var m = String(s || '').match(/(\d{1,2})/); return m ? +m[1] : null; }
  function contar(arr, fnk){ var o = {}; arr.forEach(function(x){ var k = fnk(x); if (k == null || k === '') return; o[k] = (o[k] || 0) + 1; }); return o; }
  function top(obj, n){ return Object.keys(obj).map(function(k){ return [k, obj[k]]; }).sort(function(a, b){ return b[1] - a[1]; }).slice(0, n || 3); }

  function leer(ruta){
    var todo = [], paso = 1000;
    function pag(desde){
      return fetch(URL + ruta, { headers: { apikey: KEY, Accept: 'application/json', Range: desde + '-' + (desde + paso - 1) } })
        .then(function(r){ if (!r.ok && r.status !== 206) throw new Error('La base respondió ' + r.status); return r.json(); })
        .then(function(filas){ todo = todo.concat(filas); return filas.length === paso ? pag(desde + paso) : todo; });
    }
    return pag(0);
  }
  function rpc(fn_, cuerpo){
    return fetch(URL + 'rpc/' + fn_, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo || {}) })
      .then(function(r){ if (!r.ok) throw new Error('La base respondió ' + r.status); return r.json(); });
  }
  function anotar(texto, tema, entendido, ms){
    try{
      rpc('chat_api', { p_accion: 'anotar', p: { usuario: USUARIO, texto: String(texto).slice(0, 500), tema_cod: tema, entendido: entendido, ms: ms } })
        .catch(function(){});
    }catch(e){}
  }

  /* Comparación con regla fija */
  function juicio(actual, previo, nAct, nPrev, menosEsMejor){
    if (actual == null || previo == null || nAct < R.minN || nPrev < R.minN)
      return { txt: 'Muy pocos registros para opinar.', alerta: false, clase: 'neu' };
    var dif = actual - previo, peor = menosEsMejor ? dif : -dif;
    var veces = menosEsMejor ? (previo ? actual / previo : 99) : (actual ? previo / actual : 99);
    var pts = f1(Math.abs(dif));
    if (peor >= R.subePts && veces >= R.subeVeces) return { txt: 'Empeoró: ' + pts + ' puntos peor que antes.', alerta: true, clase: 'mal' };
    if (peor >= R.subePts) return { txt: (menosEsMejor ? 'Subió ' : 'Bajó ') + pts + ' puntos: a vigilar.', alerta: false, clase: 'vig' };
    if (peor <= -R.subePts) return { txt: 'Mejoró: ' + pts + ' puntos mejor que antes.', alerta: false, clase: 'bien' };
    return { txt: 'Estable frente al período anterior.', alerta: false, clase: 'neu' };
  }
  function tabla(cab, filas){
    return '<table class="lvc-t"><thead><tr>' + cab.map(function(c){ return '<th>' + c + '</th>'; }).join('') +
      '</tr></thead><tbody>' + filas.map(function(f){ return '<tr>' + f.map(function(c){ return '<td>' + c + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>';
  }
  function chip(j){ return '<span class="lvc-j lvc-' + j.clase + '">' + j.txt + '</span>'; }
  function regla(t){ return '<div class="lvc-regla">' + t + '</div>'; }
  function sub(t){ return '<div class="lvc-sub">' + t + '</div>'; }
  function kpis(arr){ return '<div class="lvc-kpis">' + arr.map(function(k){ return '<div><span>' + k[0] + '</span>' + k[1] + '</div>'; }).join('') + '</div>'; }
  function sinDatos(nombre){ return { html: '<b>' + nombre + '</b><br>No encuentro registros con ese filtro.', alertas: [] }; }

  /* ============================================================
     Filtros que se entienden en el texto
     ============================================================ */
  var VACIAS = ('como cual cuales cuanto cuantos cuantas que quien donde esta estan esta va van vamos hay de del la las el los ' +
    'en un una por para con sin y o a al mi me mis su sus se es son fue muy mas menos este esta esto ese esa ' +
    'semana semanas linea lineas grupo cliente clientes taller talleres dame dime ver quiero saber revisa revisar ' +
    'resumen reporte datos dato total hoy mes ano anio auditoria auditorias rechazo rechazos calidad sistema sistemas ' +
    'proceso costura acabados acabado artes final interno planta corte liquidacion merma op ops').split(' ');
  function filtros(t){
    var f = { palabras: [] };
    var m;
    if ((m = t.match(/semana\s*(?:n[°ºo]?\s*)?(\d{1,2})\b/))){ f.semana = +m[1]; f.anio = +hoyStr().slice(0, 4); if (semanaISO(hoyStr()).sem < f.semana) f.anio--; }
    if ((m = t.match(/linea\s*(?:n[°ºo]?\s*)?(\d{1,2})\b/))) f.linea = +m[1];
    if ((m = t.match(/\b([a-z]{2,4})\s?-\s?(\d{2,4})\b/))) f.grupo = m[1].toUpperCase() + '-' + m[2];
    var palabras = t.replace(/[^a-z0-9ñ\s-]/g, ' ').split(/\s+/);
    if (!f.grupo){
      Object.keys(CLIENTES).forEach(function(p){
        var n = norm(CLIENTES[p]);
        if (palabras.indexOf(p.toLowerCase()) >= 0 || (' ' + t + ' ').indexOf(' ' + n + ' ') >= 0 || (n.split(' ')[0].length > 4 && palabras.indexOf(n.split(' ')[0]) >= 0)) f.pref = p;
      });
    }
    if (/empaque/.test(t)) f.tipo = 'EMPAQUE';
    else if (/servicio de insp|servinsp|inspeccion de servicio/.test(t)) f.tipo = 'SERVINSP';
    else if (/auditoria de cliente|aud\w* cliente/.test(t)) f.tipo = 'CLIENTE';
    else if (/auditoria de linea|en linea|lineas de costura/.test(t) || f.linea) f.tipo = 'LINEAS';
    if (/acabados? final/.test(t)) f.proceso = 'Acabados Final(interno)';
    else if (/acabados? (de |del )?taller/.test(t)) f.proceso = 'Acabados(taller)';
    else if (/costura/.test(t)) f.proceso = 'Costura(taller)';
    else if (/\bartes?\b/.test(t)) f.proceso = 'Artes';
    f.palabras = palabras.filter(function(w){ return w.length >= 4 && VACIAS.indexOf(w) < 0 && !/^\d+$/.test(w); });
    return f;
  }
  function pasaGrupo(f, g){
    g = String(g || '').toUpperCase().replace(/\s/g, '');
    if (f.grupo) return g === f.grupo;
    if (f.pref) return g.indexOf(f.pref + '-') === 0 || g.indexOf(f.pref) === 0;
    return true;
  }
  function textoFiltro(f, extra){
    var p = [];
    if (f.semana) p.push('semana ' + f.semana + ' de ' + f.anio);
    if (f.linea) p.push('línea ' + f.linea);
    if (f.grupo) p.push('grupo ' + f.grupo);
    else if (f.pref) p.push('cliente ' + CLIENTES[f.pref]);
    if (extra) p.push(extra);
    return p.length ? '<div class="lvc-filtro">Filtro: ' + esc(p.join(' · ')) + '</div>' : '';
  }
  /* Período: 7 días (o la semana pedida) frente a las N semanas anteriores */
  function periodo(f, semanasAntes){
    var hoy = hoyStr(), a, b;
    if (f.semana){ a = lunesISO(f.anio, f.semana); b = sumar(a, 6); }
    else { a = sumar(hoy, -6); b = hoy; }
    return { ini: sumar(a, -7 * semanasAntes), a: a, b: b,
             etq: f.semana ? 'semana ' + f.semana + ' (' + fcc(a) + ' al ' + fcc(b) + ')' : 'los últimos 7 días (' + fcc(a) + ' al ' + fcc(b) + ')',
             antes: 'las ' + semanasAntes + ' semanas anteriores' };
  }

  /* ============================================================
     1. Calidad en planta (Dashboards de Calidad · Registro de auditorías)
     ============================================================ */
  function calidadPlanta(f){
    f = f || {}; var P = periodo(f, 4), hoy = hoyStr();
    return leer('publico_auditorias?select=tipo_auditoria,fecha,resultado,linea,grupo&fecha=gte.' + P.ini + '&fecha=lte.' + P.b)
      .then(function(rows){
        var ult = rows.reduce(function(m, r){ return r.fecha > m ? r.fecha : m; }, '');
        rows = rows.filter(function(r){
          return TIPOS[r.tipo_auditoria] && (r.resultado === 'APROBADO' || r.resultado === 'RECHAZADO') &&
            (!f.tipo || r.tipo_auditoria === f.tipo) && (!f.linea || numLinea(r.linea) === f.linea) && pasaGrupo(f, r.grupo);
        });
        var res = { alertas: [], filas: [] };
        if (!rows.length) return sinDatos('Calidad en planta');
        var act = rows.filter(function(r){ return r.fecha >= P.a; });
        Object.keys(TIPOS).forEach(function(t){
          var a = { n: 0, r: 0 }, p = { n: 0, r: 0 };
          rows.forEach(function(x){ if (x.tipo_auditoria !== t) return; var o = x.fecha >= P.a ? a : p; o.n++; if (x.resultado === 'RECHAZADO') o.r++; });
          if (!a.n && !p.n) return;
          var pa = pct(a.r, a.n), pp = pct(p.r, p.n);
          var j = a.n ? juicio(pa, pp, a.n, p.n, true) : { txt: 'Sin auditorías en el período.', alerta: false, clase: 'neu' };
          res.filas.push([TIPOS[t], a.n ? a.r + ' de ' + a.n : '—', fp(pa), fp(pp), chip(j)]);
          if (j.alerta) res.alertas.push(TIPOS[t] + (f.linea ? ' (línea ' + f.linea + ')' : '') + ': el rechazo subió a ' + fp(pa) + ' (' + a.r + ' de ' + a.n + ') en ' + P.etq + ', frente a ' + fp(pp) + ' en ' + P.antes + '.');
        });
        if (!f.semana && ult && dias(ult, hoy) > R.diasSinDatos)
          res.alertas.push('Calidad en planta: no hay auditorías registradas desde el ' + fc(ult) + ' (hace ' + dias(ult, hoy) + ' días).');
        var lin = {}, gru = {};
        act.forEach(function(x){
          if (x.resultado !== 'RECHAZADO') return;
          if (x.tipo_auditoria === 'LINEAS' && x.linea && !f.linea) lin[x.linea] = (lin[x.linea] || 0) + 1;
          if (x.grupo && !f.grupo) gru[x.grupo] = (gru[x.grupo] || 0) + 1;
        });
        res.html = '<b>Calidad en planta</b> · ' + P.etq + ' frente a ' + P.antes + '.' + textoFiltro(f) +
          tabla(['Auditoría', 'Rechazadas', '% rechazo', '% antes', 'Opinión'], res.filas) +
          (top(lin).length ? sub('Líneas con más rechazos: ' + top(lin).map(function(x){ return '<b>' + esc(x[0]) + '</b> ' + x[1]; }).join(' · ')) : '') +
          (top(gru).length ? sub('Grupos con más rechazos: ' + top(gru).map(function(x){ return '<b>' + esc(x[0]) + '</b> ' + x[1]; }).join(' · ')) : '') +
          regla('% rechazo = auditorías rechazadas ÷ auditorías (por número de auditorías, no por prendas). Última auditoría registrada: ' + fc(ult) + '. La Auditoría Final se registra en el aplicativo de Sistemas desde el 10/11/2026: pregunta por «auditorías de Sistemas».');
        return res;
      });
  }

  /* ============================================================
     2. Auditorías de Sistemas (Avances de Packing · auditorías del aplicativo)
     ============================================================ */
  function auditoriasSistemas(f){
    f = f || {}; var P = periodo(f, 3), hoy = hoyStr(), ini14 = sumar(P.b, -13);
    return leer('encajado_aud_sistemas?select=id_sistemas,proceso,fecha,estado,taller,grupo&fecha=gte.' + P.ini + '&fecha=lte.' + P.b)
      .then(function(rows){
        var vistos = {}, ult = '';
        rows = rows.filter(function(r){
          if (r.fecha > ult) ult = r.fecha;
          var k = r.id_sistemas + '|' + r.proceso; if (vistos[k]) return false; vistos[k] = 1;
          return (r.estado === 'Aprobado' || r.estado === 'Rechazado') && pasaGrupo(f, r.grupo) && (!f.proceso || r.proceso === f.proceso);
        });
        var talleres = {}, tallerFiltro = '';
        rows.forEach(function(r){ if (r.taller) talleres[r.taller] = 1; });
        if (f.palabras.length){
          var elegidos = Object.keys(talleres).filter(function(tn){ var n = norm(tn); return f.palabras.some(function(w){ return n.indexOf(w) >= 0; }); });
          if (elegidos.length){ rows = rows.filter(function(r){ return elegidos.indexOf(r.taller) >= 0; }); tallerFiltro = 'taller ' + elegidos.join(', '); }
        }
        if (!rows.length) return sinDatos('Auditorías de Sistemas');
        var res = { alertas: [], filas: [] }, procs = {};
        rows.forEach(function(r){ procs[r.proceso] = 1; });
        Object.keys(procs).sort().forEach(function(pr){
          var a = { n: 0, r: 0 }, p = { n: 0, r: 0 };
          rows.forEach(function(x){ if (x.proceso !== pr) return; var o = x.fecha >= P.a ? a : p; o.n++; if (x.estado === 'Rechazado') o.r++; });
          var pa = pct(a.r, a.n), pp = pct(p.r, p.n);
          var j = a.n ? juicio(pa, pp, a.n, p.n, true) : { txt: 'Sin auditorías en el período.', alerta: false, clase: 'neu' };
          res.filas.push([esc(pr), a.n ? a.r + ' de ' + a.n : '—', fp(pa), fp(pp), chip(j)]);
          if (j.alerta) res.alertas.push('Sistemas · ' + pr + ': el rechazo subió a ' + fp(pa) + ' (' + a.r + ' de ' + a.n + ') en ' + P.etq + ', frente a ' + fp(pp) + ' en ' + P.antes + '.');
        });
        var tal = {};
        rows.forEach(function(x){
          if (x.fecha < ini14 || !x.taller) return;
          var t = tal[x.taller] || (tal[x.taller] = { n: 0, r: 0 }); t.n++; if (x.estado === 'Rechazado') t.r++;
        });
        var tops = Object.keys(tal).map(function(k){ return [k, tal[k]]; }).filter(function(x){ return x[1].r > 0; })
          .sort(function(a, b){ return b[1].r - a[1].r || pct(b[1].r, b[1].n) - pct(a[1].r, a[1].n); }).slice(0, 5);
        tops.forEach(function(x){
          if (x[1].n >= 5 && pct(x[1].r, x[1].n) >= 30)
            res.alertas.push('Taller ' + x[0] + ': ' + x[1].r + ' rechazos de ' + x[1].n + ' auditorías (' + fp(pct(x[1].r, x[1].n)) + ') en 14 días.');
        });
        if (!f.semana && ult && dias(ult, hoy) > R.diasSinDatos)
          res.alertas.push('Auditorías de Sistemas: la última cargada es del ' + fc(ult) + '. Deja el Excel «Buscar auditorías» en Descargas y di «actualiza reportes».');
        res.html = '<b>Auditorías de Sistemas</b> · ' + P.etq + ' frente a ' + P.antes + '.' + textoFiltro(f, tallerFiltro) +
          tabla(['Proceso', 'Rechazadas', '% rechazo', '% antes', 'Opinión'], res.filas) +
          (tops.length ? sub('Talleres con más rechazos (14 días hasta ' + fcc(P.b) + '): ' + tops.map(function(x){ return '<b>' + esc(x[0]) + '</b> ' + x[1].r + ' de ' + x[1].n; }).join(' · ')) : '') +
          regla('% rechazo = auditorías rechazadas ÷ auditorías. Datos del aplicativo de Sistemas tal como se cargaron; la última es del ' + fc(ult) + '. Alerta por taller: 5 auditorías o más y 30% o más rechazadas en 14 días.');
        return res;
      });
  }

  /* ============================================================
     3. Liquidación de Corte
     ============================================================ */
  function liquidacion(f){
    f = f || {}; var hoy = hoyStr(), anio = hoy.slice(0, 4);
    return leer('publico_liqc_lineas?select=fecha,oc,op,grupo,liquidada,cortadas,habilitadas&cuenta=is.true&fecha=gte.' + anio + '-01-01')
      .then(function(rows){
        rows = rows.filter(function(r){ return pasaGrupo(f, r.grupo); });
        if (!rows.length) return sinDatos('Liquidación de Corte');
        var res = { alertas: [] };
        var liq = rows.filter(function(r){ return r.liquidada; }), pend = rows.filter(function(r){ return !r.liquidada; });
        var viejas = pend.filter(function(r){ return dias(r.fecha, hoy) > R.diasPorLiquidar; }).sort(function(a, b){ return a.fecha < b.fecha ? -1 : 1; });
        var lh = lunes(hoy), c4 = sumar(lh, -28), c12 = sumar(lh, -84), a = { c: 0, m: 0, n: 0 }, p = { c: 0, m: 0, n: 0 };
        liq.forEach(function(r){
          if (r.fecha >= lh || r.fecha < c12 || !(r.cortadas > 0)) return;
          var o = r.fecha >= c4 ? a : p; o.c += r.cortadas; o.m += (r.cortadas - (r.habilitadas || 0)); o.n++;
        });
        var ma = pct(a.m, a.c), mp = pct(p.m, p.c), j = { txt: 'Muy pocos registros para opinar.', clase: 'neu', alerta: false };
        if (a.n >= R.minN && p.n >= R.minN){
          if (ma >= mp * R.subeVeces && ma - mp >= 0.5) j = { txt: 'Subió la merma de corte.', clase: 'mal', alerta: true };
          else if (ma <= mp / R.subeVeces) j = { txt: 'Bajó la merma de corte.', clase: 'bien', alerta: false };
          else j = { txt: 'Merma estable.', clase: 'neu', alerta: false };
        }
        if (j.alerta) res.alertas.push('Liquidación de Corte: la merma de corte subió a ' + fp(ma) + ' (' + fn(a.m) + ' de ' + fn(a.c) + ' prendas cortadas) en las 4 últimas semanas completas, frente a ' + fp(mp) + ' en las 8 anteriores.');
        if (viejas.length) res.alertas.push('Liquidación de Corte: ' + viejas.length + ' telas de ' + anio + ' siguen por liquidar con más de ' + R.diasPorLiquidar + ' días (la más antigua: OC ' + viejas[0].oc + ', OP ' + viejas[0].op + ', del ' + fc(viejas[0].fecha) + ').');
        var pg = {};
        pend.forEach(function(r){ var g = r.grupo || 'Sin grupo'; pg[g] = (pg[g] || 0) + 1; });
        res.html = '<b>Liquidación de Corte ' + anio + '</b>' + textoFiltro(f) +
          kpis([[fp(pct(liq.length, rows.length)), 'liquidado'], [fn(liq.length), 'liquidadas'], [fn(pend.length), 'por liquidar']]) +
          tabla(['Merma de corte', '4 últimas sem.', '8 sem. antes', 'Opinión'], [['% de prendas cortadas', fp(ma), fp(mp), chip(j)]]) +
          (viejas.length ? sub('Por liquidar con más de ' + R.diasPorLiquidar + ' días: <b>' + viejas.length + '</b>. Las más antiguas: ' +
            viejas.slice(0, 3).map(function(r){ return 'OC ' + esc(r.oc) + ' (OP ' + esc(r.op) + ', ' + esc(r.grupo || 'sin grupo') + ', ' + fcc(r.fecha) + ')'; }).join(' · ')) : '') +
          (!f.grupo && top(pg).length ? sub('Grupos con más telas por liquidar: ' + top(pg).map(function(x){ return '<b>' + esc(x[0]) + '</b> ' + x[1]; }).join(' · ')) : '') +
          regla('% liquidado = telas liquidadas ÷ telas que cuentan, como en la pantalla de Liquidación de Corte. Merma de corte = cortadas − habilitadas (en prendas), solo telas liquidadas, por fecha de la orden de corte; semanas de lunes a domingo, sin la semana en curso.');
        return res;
      });
  }

  /* ============================================================
     4. Inspección Final de Costura
     ============================================================ */
  function inspeccionFinal(f){
    f = f || {}; var hoy = hoyStr();
    return leer('ifc_registros?select=fecha,carga,primeras,linea,inspectora&anulado=is.false&fecha=gte.' + sumar(hoy, -90))
      .then(function(rows){
        var res = { alertas: [] };
        var ult = rows.reduce(function(m, r){ return r.fecha > m ? r.fecha : m; }, '');
        if (!ult){ res.alertas.push('Inspección Final de Costura: sin registros en los últimos 90 días.'); res.html = '<b>Inspección Final de Costura</b><br>No hay registros en los últimos 90 días.'; return res; }
        var sin = dias(ult, hoy);
        if (sin > R.diasSinDatos) res.alertas.push('Inspección Final de Costura: sin registros desde el ' + fc(ult) + ' (hace ' + sin + ' días).');
        if (f.linea){ rows = rows.filter(function(r){ return numLinea(r.linea) === f.linea; }); if (!rows.length) return sinDatos('Inspección Final de Costura'); }
        var c4 = sumar(ult, -27), c8 = sumar(ult, -55), a = { c: 0, p: 0, n: 0 }, p = { c: 0, p: 0, n: 0 }, ins = {};
        rows.forEach(function(r){
          if (!(r.carga > 0) || r.fecha < c8) return;
          var o = r.fecha >= c4 ? a : p; o.c += r.carga; o.p += (r.primeras || 0); o.n++;
          if (r.fecha >= c4 && r.inspectora){ var i = ins[r.inspectora] || (ins[r.inspectora] = { c: 0, p: 0 }); i.c += r.carga; i.p += (r.primeras || 0); }
        });
        var pa = pct(a.p, a.c), pp = pct(p.p, p.c), j = juicio(pa, pp, a.n, p.n, false);
        if (j.alerta) res.alertas.push('Inspección Final de Costura: las primeras bajaron a ' + fp(pa) + ' en las 4 últimas semanas con datos, frente a ' + fp(pp) + ' en las 4 anteriores.');
        var li = Object.keys(ins).map(function(k){ return [k, pct(ins[k].p, ins[k].c), ins[k].c]; }).filter(function(x){ return x[2] >= 100; }).sort(function(x, y){ return x[1] - y[1]; });
        res.html = '<b>Inspección Final de Costura</b> · 4 semanas hasta el último registro (' + fc(ult) + ') frente a las 4 anteriores.' + textoFiltro(f) +
          tabla(['Indicador', '4 últimas', '4 antes', 'Opinión'], [['% primeras', fp(pa), fp(pp), chip(j)], ['Prendas inspeccionadas', fn(a.c), fn(p.c), '']]) +
          (li.length ? sub('Menor % de primeras por inspectora (100 prendas o más): ' + li.slice(0, 3).map(function(x){ return '<b>' + esc(x[0]) + '</b> ' + fp(x[1]); }).join(' · ')) : '') +
          regla('% primeras = primeras ÷ carga. Cálculo simple: no separa las prendas de servicio, así que puede diferir unas décimas del tablero de la herramienta.');
        return res;
      });
  }

  /* ============================================================
     5. Una OP
     ============================================================ */
  function consultarOP(op){
    var e = encodeURIComponent(op);
    return Promise.all([
      leer('ops?select=grupo,estilo,e_cliente,color,po,desc_tela,destino,pedido,fecha_creacion&op=eq.' + e),
      leer('publico_auditorias?select=tipo_auditoria,fecha,resultado&op=eq.' + e),
      leer('encajado_aud_sistemas?select=id_sistemas,proceso,fecha,estado,taller&op=eq.' + e),
      leer('publico_liqc_lineas?select=oc,fecha,cortadas,habilitadas,liquidada,cuenta&op=eq.' + e),
      leer('publico_encajado_avances?select=po,color,cantidad_pedido,cantidad_lista,estatus_cliente&op=eq.' + e)
    ]).then(function(r){
      var ops = r[0], aud = r[1].filter(function(x){ return x.resultado === 'APROBADO' || x.resultado === 'RECHAZADO'; }), sis = r[2], liq = r[3], enc = r[4];
      if (!ops.length && !aud.length && !sis.length && !liq.length && !enc.length)
        return { html: 'No encuentro la OP <b>' + esc(op) + '</b> en la base de OPs ni en las herramientas. Revisa el número.' };
      var h = '<b>OP ' + esc(op) + '</b>', op1 = ops[0], lineas = [];
      if (op1){
        var colores = {}, pos = {}, ped = 0;
        ops.forEach(function(x){ if (x.color) colores[x.color] = 1; if (x.po) pos[x.po] = 1; ped += Number(x.pedido) || 0; });
        h += sub(esc(op1.e_cliente || '') + ' · grupo <b>' + esc(op1.grupo || '—') + '</b> · estilo ' + esc(op1.estilo || '—') +
          '<br>' + Object.keys(colores).length + ' color(es), ' + Object.keys(pos).length + ' PO · pedido ' + fn(ped) + ' prendas · ' + esc(op1.desc_tela || '') +
          (op1.fecha_creacion ? ' · creada el ' + fc(op1.fecha_creacion) : ''));
      } else h += sub('No está en la base de OPs (puede ser anterior a la carga).');
      var todos = aud.map(function(x){ return { f: x.fecha, q: TIPOS[x.tipo_auditoria] || x.tipo_auditoria, r: x.resultado === 'RECHAZADO' }; })
        .concat(sis.map(function(x){ return { f: x.fecha, q: x.proceso + (x.taller ? ' · ' + x.taller : ''), r: x.estado === 'Rechazado' }; }))
        .sort(function(a, b){ return a.f < b.f ? 1 : -1; });
      if (todos.length){
        var rech = todos.filter(function(x){ return x.r; }).length;
        h += tabla(['Fecha', 'Auditoría', 'Resultado'], todos.slice(0, 6).map(function(x){
          return [fcc(x.f), esc(x.q), x.r ? '<span class="lvc-j lvc-mal">Rechazada</span>' : '<span class="lvc-j lvc-bien">Aprobada</span>']; }));
        if (todos.length > 6) h += regla('Se muestran las 6 más recientes de ' + todos.length + '.');
        lineas.push(rech ? 'Tuvo ' + rech + ' rechazo(s) en ' + todos.length + ' auditorías; la última quedó ' + (todos[0].r ? '<b>rechazada</b>' : 'aprobada') + ' el ' + fc(todos[0].f) + '.'
                         : 'Todas sus ' + todos.length + ' auditorías están aprobadas.');
      } else lineas.push('Todavía no tiene auditorías registradas.');
      var lc = liq.filter(function(x){ return x.cuenta; });
      if (lc.length){
        var cort = 0, hab = 0, nl = 0;
        lc.forEach(function(x){ cort += x.cortadas || 0; hab += x.habilitadas || 0; if (x.liquidada) nl++; });
        lineas.push('Corte: ' + nl + ' de ' + lc.length + ' telas liquidadas; ' + fn(cort) + ' prendas cortadas y ' + fn(hab) + ' habilitadas (merma de corte ' + fn(cort - hab) + ', ' + fp(pct(cort - hab, cort)) + ').');
      }
      if (enc.length){
        var pe = 0, li = 0, ap = 0, re = 0;
        enc.forEach(function(x){ pe += +x.cantidad_pedido || 0; li += Math.min(+x.cantidad_lista || 0, +x.cantidad_pedido || 0); if (x.estatus_cliente === 'APROBADO_CLIENTE') ap++; if (x.estatus_cliente === 'RECHAZADO_CLIENTE') re++; });
        lineas.push('Encajado: ' + fp(pct(li, pe)) + ' listo (' + fn(li) + ' de ' + fn(pe) + ' prendas) en ' + enc.length + ' PO-color' + (ap || re ? '; cliente: ' + ap + ' aprobado(s), ' + re + ' rechazado(s)' : '') + '.');
      }
      h += sub(lineas.join('<br>'));
      return { html: h };
    });
  }

  /* Un estilo: en qué OP está (para elegir una) */
  function consultarEstilo(est){
    var e = String(est).toUpperCase();
    return leer('ops?select=op,grupo,e_cliente,color,pedido&estilo=eq.' + encodeURIComponent(e)).then(function(rows){
      if (!rows.length) return { html: 'No encuentro el estilo <b>' + esc(e) + '</b> en la base de OPs. Si es un número de OP, escríbelo como «OP ' + esc(e) + '».' };
      var ops = {};
      rows.forEach(function(r){ var o = ops[r.op] || (ops[r.op] = { g: r.grupo, c: {}, p: 0, cli: r.e_cliente }); if (r.color) o.c[r.color] = 1; o.p += +r.pedido || 0; });
      var lista = Object.keys(ops).sort().reverse();
      return { html: '<b>Estilo ' + esc(e) + '</b> · está en ' + lista.length + ' OP' + (lista.length > 1 ? 's' : '') + ':' +
        tabla(['OP', 'Grupo', 'Colores', 'Pedido'], lista.slice(0, 8).map(function(o){ return [esc(o), esc(ops[o].g || '—'), Object.keys(ops[o].c).length, fn(ops[o].p)]; })) +
        (lista.length > 8 ? regla('Se muestran 8 de ' + lista.length + '.') : '') + sub('Toca una para ver su detalle:'),
        botones: lista.slice(0, 4).map(function(o){ return 'OP ' + o; }) };
    });
  }

  /* ============================================================
     6. Avances de Packing (encajado y estatus del cliente)
     ============================================================ */
  function encajado(f){
    f = f || {};
    return leer('publico_encajado_avances?select=grupo,po,color,op,cantidad_pedido,cantidad_lista,estatus_cliente,fecha_cliente_iso')
      .then(function(rows){
        rows = rows.filter(function(r){ return pasaGrupo(f, r.grupo); });
        if (!rows.length) return sinDatos('Avances de Packing');
        var pe = 0, li = 0, comp = 0, sin = 0, ap = 0, re = 0, faltan = {};
        rows.forEach(function(r){
          var p = +r.cantidad_pedido || 0, l = +r.cantidad_lista || 0;
          pe += p; li += Math.min(l, p);
          if (p && l >= p) comp++; else if (!l) sin++;
          if (r.estatus_cliente === 'APROBADO_CLIENTE') ap++;
          if (r.estatus_cliente === 'RECHAZADO_CLIENTE') re++;
          if (p && l < p && r.grupo) faltan[r.grupo] = (faltan[r.grupo] || 0) + (p - l);
        });
        var res = { alertas: [] };
        res.html = '<b>Avances de Packing</b> · encajado por PO y color' + textoFiltro(f) +
          kpis([[fp(pct(li, pe)), 'listo'], [fn(comp), 'PO-color completos'], [fn(rows.length - comp - sin), 'en avance'], [fn(sin), 'sin avance']]) +
          sub('Estatus del cliente: <b>' + ap + '</b> aprobados, <b>' + re + '</b> rechazados, ' + (rows.length - ap - re) + ' sin respuesta.') +
          (top(faltan).length ? sub('Grupos con más prendas por encajar: ' + top(faltan).map(function(x){ return '<b>' + esc(x[0]) + '</b> ' + fn(x[1]); }).join(' · ')) : '') +
          regla('% listo = prendas listas ÷ prendas pedidas (lo que pasa del pedido no suma). Datos de lo último que subió Encajados.');
        return res;
      });
  }

  /* ============================================================
     7. Movilidades
     ============================================================ */
  function movilidad(f){
    var hoy = hoyStr(), ini = sumar(hoy, -60);
    return leer('mov_solicitudes?select=num,fecha_hora_solicitud,area_solicitante,estado,fecha_necesidad,fecha_programada,tipo_servicio,prioridad,zona&fecha_hora_solicitud=gte.' + ini)
      .then(function(rows){
        var res = { alertas: [] };
        var semana = rows.filter(function(r){ return String(r.fecha_hora_solicitud).slice(0, 10) >= sumar(hoy, -6); });
        var abiertas = function(r){ return r.estado === 'PENDIENTE' || r.estado === 'PROGRAMADO' || r.estado === 'EN_ESPERA'; };
        var sinCerrar = rows.filter(function(r){ return abiertas(r) && r.fecha_necesidad && r.fecha_necesidad < hoy; });
        var ent60 = rows.filter(function(r){ return r.estado === 'ENTREGADO'; }).length;
        var vivas60 = rows.filter(function(r){ return r.estado !== 'CANCELADO'; }).length;
        var est = contar(semana, function(r){ return r.estado; });
        var noEnt = semana.filter(function(r){ return r.estado === 'NO ENTREGADO'; }).length;
        var hoyN = rows.filter(function(r){ return abiertas(r) && r.fecha_necesidad === hoy; }).length;
        if (sinCerrar.length) res.alertas.push('Movilidades: de las solicitudes de los últimos 60 días, solo ' + ent60 + ' figuran como entregadas (' + fp(pct(ent60, vivas60)) + ' de las no canceladas); ' + fn(sinCerrar.length) + ' siguen como pendientes o programadas con su fecha ya pasada.');
        var areas = contar(sinCerrar, function(r){ return r.area_solicitante; });
        res.html = '<b>Movilidades</b> · solicitudes de los últimos 7 días' +
          kpis([[fn(semana.length), 'solicitudes'], [fn(est.ENTREGADO || 0), 'figuran entregadas'], [fn(hoyN), 'para hoy'], [fn(sinCerrar.length), 'sin cerrar (60 d)']]) +
          sub('Estado de las de la semana: ' + top(est, 6).map(function(x){ return esc(x[0].replace('_', ' ').toLowerCase()) + ' ' + x[1]; }).join(' · ') + (noEnt ? ' · <b>' + noEnt + ' no entregadas</b>' : '')) +
          sub('En los últimos 60 días figuran entregadas <b>' + fp(pct(ent60, vivas60)) + '</b> de las solicitudes no canceladas (' + fn(ent60) + ' de ' + fn(vivas60) + ').') +
          (top(areas).length ? sub('Áreas con más solicitudes sin cerrar: ' + top(areas).map(function(x){ return '<b>' + esc(x[0]) + '</b> ' + fn(x[1]); }).join(' · ')) : '') +
          regla('Sin cerrar = sigue como pendiente, programada o en espera en el sistema y su fecha de necesidad ya pasó. Solo digo lo que figura registrado: no sé si se entregó y no se marcó.');
        return res;
      });
  }

  /* ============================================================
     8. Círculo de Mejoras
     ============================================================ */
  function mejoras(f){
    var hoy = hoyStr();
    return rpc('mejoras_listar', {}).then(function(rows){
      rows = Array.isArray(rows) ? rows : (rows.filas || rows.mejoras || []);
      var area = '';
      if (f && f.palabras.length){
        var areas = {}; rows.forEach(function(r){ areas[r.area] = 1; });
        var el = Object.keys(areas).filter(function(a){ var n = norm(a); return f.palabras.some(function(w){ return n.indexOf(w) >= 0; }); });
        if (el.length){ rows = rows.filter(function(r){ return el.indexOf(r.area) >= 0; }); area = el.join(', '); }
      }
      var res = { alertas: [] };
      if (!rows.length) return sinDatos('Círculo de Mejoras');
      var cerr = rows.filter(function(r){ return +r.pct >= 1; });
      var venc = rows.filter(function(r){ return +r.pct < 1 && r.fechaCierre && r.fechaCierre < hoy; });
      var suma = rows.reduce(function(a, r){ return a + (+r.pct || 0); }, 0);
      var vArea = contar(venc, function(r){ return r.area; });
      var din = rows.reduce(function(a, r){ return a + (parseFloat(r.ahorroMonto) || 0); }, 0);
      if (venc.length && !area) res.alertas.push('Círculo de Mejoras: ' + venc.length + ' mejoras vencidas (fecha de cierre pasada y sin terminar). Área con más: ' + (top(vArea, 1)[0] || ['—'])[0] + '.');
      res.html = '<b>Círculo de Mejoras</b>' + (area ? '<div class="lvc-filtro">Filtro: área ' + esc(area) + '</div>' : '') +
        kpis([[fn(rows.length), 'mejoras'], [fp(pct(suma, rows.length)), 'avance'], [fn(cerr.length), 'cerradas'], [fn(venc.length), 'vencidas']]) +
        (top(vArea).length ? sub('Áreas con más vencidas: ' + top(vArea).map(function(x){ return '<b>' + esc(x[0]) + '</b> ' + x[1]; }).join(' · ')) : '') +
        (din ? sub('Ahorro en dinero registrado: ' + sol(din) + ' al mes (mejoras de tipo Costo).') : '') +
        regla('Avance = suma de avances ÷ mejoras, como en la herramienta. Vencida = fecha de cierre pasada y avance menor a 1.');
      return res;
    });
  }

  /* ============================================================
     9. Check List de Orden y Limpieza
     ============================================================ */
  function ordenLimpieza(){
    var hoy = hoyStr(), ini = sumar(hoy, -34);
    return leer('ol_checklists?select=id,fecha,sede,reemplaza,anulado&fecha=gte.' + ini).then(function(cl){
      var reemp = {}; cl.forEach(function(c){ if (c.reemplaza) reemp[c.reemplaza] = 1; });
      cl = cl.filter(function(c){ return !c.anulado && !reemp[c.id]; });
      if (!cl.length) return sinDatos('Orden y Limpieza');
      var ids = cl.map(function(c){ return '"' + c.id + '"'; }).join(',');
      return leer('ol_marcas?select=checklist,item,seccion,res&checklist=in.(' + encodeURIComponent(ids) + ')').then(function(m){
        var fecha = {}; cl.forEach(function(c){ fecha[c.id] = c.fecha; });
        var corte = sumar(hoy, -6), a = { n: 0, x: 0 }, p = { n: 0, x: 0 }, items = {};
        m.forEach(function(x){
          if (x.res !== 'OK' && x.res !== 'X') return;
          var o = fecha[x.checklist] >= corte ? a : p; o.n++;
          if (x.res === 'X'){ o.x++; if (fecha[x.checklist] >= sumar(hoy, -13)) items[x.item] = (items[x.item] || 0) + 1; }
        });
        var res = { alertas: [] };
        var pa = pct(a.x, a.n), pp = pct(p.x, p.n), j = juicio(pa, pp, a.n, p.n, true);
        if (j.alerta) res.alertas.push('Orden y Limpieza: los ítems observados subieron a ' + fp(pa) + ' en los últimos 7 días, frente a ' + fp(pp) + ' antes.');
        var sedes = {}; cl.forEach(function(c){ if (!sedes[c.sede] || c.fecha > sedes[c.sede]) sedes[c.sede] = c.fecha; });
        Object.keys(sedes).forEach(function(s){ if (dias(sedes[s], hoy) > R.diasSinDatos) res.alertas.push('Orden y Limpieza: ' + s + ' no tiene check list desde el ' + fc(sedes[s]) + '.'); });
        res.html = '<b>Check List de Orden y Limpieza</b> · últimos 7 días frente a las 4 semanas anteriores' +
          tabla(['Indicador', '7 días', 'antes', 'Opinión'], [['% ítems observados (X)', fp(pa), fp(pp), chip(j)]]) +
          sub('Último check list: ' + Object.keys(sedes).map(function(s){ return '<b>' + esc(s) + '</b> ' + fc(sedes[s]); }).join(' · ')) +
          (top(items).length ? sub('Lo más observado (14 días):<ul class="lvc-al">' + top(items).map(function(x){ return '<li>' + esc(x[0].charAt(0) + x[0].slice(1).toLowerCase()) + ' (' + x[1] + ')</li>'; }).join('') + '</ul>') : '') +
          regla('% observados = ítems con X ÷ ítems evaluados (sin contar N/A). Solo el check list vigente de cada día y fábrica.');
        return res;
      });
    });
  }

  /* ============================================================
     10. Tienda LIVES
     ============================================================ */
  function tienda(){
    var hoy = hoyStr(), d = new Date(hoy + 'T12:00:00');
    var iniMes = hoy.slice(0, 8) + '01', ant = new Date(d.getFullYear(), d.getMonth() - 1, 1, 12), iniAnt = iso(ant);
    var mismoDiaAnt = iso(new Date(ant.getFullYear(), ant.getMonth(), Math.min(d.getDate(), new Date(ant.getFullYear(), ant.getMonth() + 1, 0).getDate()), 12));
    return rpc('tienda_api', { p: { action: 'ventas', desde: iniAnt } }).then(function(r){
      var v = (r && r.ventas) || [];
      function suma(desde, hasta){
        var o = { s: 0, u: 0, t: {} };
        v.forEach(function(x){ if (x[0] < desde || x[0] > hasta) return; o.s += (+x[7] || 0) * (+x[8] || 0); o.u += +x[7] || 0; if (x[11]) o.t[x[11]] = 1; });
        o.n = Object.keys(o.t).length; return o;
      }
      var m = suma(iniMes, hoy), a = suma(iniAnt, mismoDiaAnt), h = suma(hoy, hoy), mc = suma(iniAnt, sumar(iniMes, -1));
      var dif = a.s ? (m.s - a.s) / a.s * 100 : null;
      var j = dif == null ? { txt: 'Esos días del mes anterior no hubo ventas.', clase: 'neu' } : dif <= -20 ? { txt: 'Va ' + f1(-dif) + '% por debajo del mes anterior.', clase: 'vig' } : dif >= 20 ? { txt: 'Va ' + f1(dif) + '% por encima del mes anterior.', clase: 'bien' } : { txt: 'Parecido al mes anterior.', clase: 'neu' };
      return { alertas: [], html: '<b>Tienda LIVES</b>' +
        kpis([[sol(h.s), 'hoy'], [fn(h.u), 'prendas hoy'], [sol(m.s), 'en el mes'], [fn(m.n), 'tickets del mes']]) +
        tabla(['Período', 'Venta', 'Prendas', 'Opinión'], [['Del 1 al ' + fcc(hoy), sol(m.s), fn(m.u), chip(j)], ['Mes anterior, mismos días', sol(a.s), fn(a.u), ''], ['Mes anterior completo', sol(mc.s), fn(mc.u), '']]) +
        regla('Venta = cantidad × precio cobrado, como en la caja. Compara el mes en curso con los mismos días del mes anterior; es alerta «a vigilar» si va 20% o más abajo.') };
    });
  }

  /* ============================================================
     11. Tablero de Proyectos (Datos e IA)
     ============================================================ */
  function proyectos(){
    var FAC = { diaria: 6, semanal: 1, quincenal: 0.5, mensual: 0.23, unica: 0 };
    return rpc('tablero_leer', {}).then(function(r){
      var it = (r && r.items) || [], h = 0, porArea = {};
      it.forEach(function(x){
        if (x.estado !== 'aplicado' && x.estado !== 'aplicando') return;
        var s = (+x.horasPorVez || 0) * (FAC[x.frecuencia] == null ? 1 : FAC[x.frecuencia]); h += s; porArea[x.area] = (porArea[x.area] || 0) + s;
      });
      var e = contar(it, function(x){ return x.estado; });
      return { alertas: [], html: '<b>Tablero de Proyectos de Datos e IA</b>' +
        kpis([[f1(h), 'h/semana ganadas'], [f1(h * 4.33), 'h/mes'], [f1(h / 48), 'personas equiv.']]) +
        sub('Proyectos: <b>' + (e.aplicado || 0) + '</b> terminados, <b>' + (e.aplicando || 0) + '</b> en aplicación, <b>' + (e.pendiente || 0) + '</b> por hacer' + (e.nologrado ? ', ' + e.nologrado + ' no logrados' : '') + '.') +
        sub('Áreas con más horas ganadas: ' + top(porArea).map(function(x){ return '<b>' + esc(x[0]) + '</b> ' + f1(x[1]) + ' h'; }).join(' · ')) +
        regla('Productividad ganada = suma de (horas por vez × factor de frecuencia) de los proyectos Terminados o En aplicación, como en el tablero. Mes = × 4,33; personas = ÷ 48 h.') };
    });
  }

  /* ============================================================
     12. Potenciales de Planta
     ============================================================ */
  function potenciales(f){
    var anio = +hoyStr().slice(0, 4), sem = semanaISO(hoyStr()).sem;
    var desde = sem > 12 ? 'anio=eq.' + anio + '&semana=gte.' + (sem - 12) : 'anio=gte.' + (anio - 1);
    return leer('potenciales?select=area,anio,semana,potencial,linea_proceso&' + desde).then(function(rows){
      if (f && f.linea) rows = rows.filter(function(r){ return numLinea(r.linea_proceso) === f.linea; });
      if (!rows.length) return sinDatos('Potenciales');
      var res = { alertas: [], filas: [] };
      ['COSTURA', 'CORTE', 'ACABADOS'].forEach(function(a){
        var s = {}; rows.forEach(function(r){ if (r.area !== a || r.potencial == null) return; var k = r.anio * 100 + r.semana; var o = s[k] || (s[k] = { t: 0, n: 0 }); o.t += +r.potencial; o.n++; });
        var ks = Object.keys(s).map(Number).sort(function(x, y){ return y - x; });
        if (!ks.length) return;
        var u = s[ks[0]], p = ks[1] ? s[ks[1]] : null, pu = u.t / u.n, pp = p ? p.t / p.n : null;
        var d = pp == null ? null : pu - pp;
        var j = d == null ? { txt: 'Sin semana anterior.', clase: 'neu' } : Math.abs(d) < 0.5 ? { txt: 'Igual que la semana anterior.', clase: 'neu' } : d < -R.subePts ? { txt: 'Bajó ' + f1(-d) + ' puntos.', clase: 'mal', alerta: true } : d < 0 ? { txt: 'Bajó ' + f1(-d) + ' puntos.', clase: 'vig' } : { txt: 'Subió ' + f1(d) + ' puntos.', clase: 'bien' };
        if (j.alerta) res.alertas.push('Potenciales · ' + a + ': el promedio bajó a ' + fp(pu) + ' en la semana ' + (ks[0] % 100) + ', frente a ' + fp(pp) + ' la semana anterior con datos.');
        res.filas.push([a.charAt(0) + a.slice(1).toLowerCase(), 'S' + (ks[0] % 100), fp(pu), fp(pp), u.n, chip(j)]);
      });
      res.html = '<b>Potenciales de Planta</b> · última semana cargada de cada área' + textoFiltro(f || {}) +
        tabla(['Área', 'Semana', 'Promedio', 'Sem. anterior', 'Mediciones', 'Opinión'], res.filas) +
        regla('Promedio simple de lo medido (suma de potenciales ÷ mediciones), como en la herramienta. No hay meta fijada; diferencias menores a 0,5 puntos se leen como «igual».');
      return res;
    });
  }

  /* ============================================================
     13. Contramuestras
     ============================================================ */
  function contramuestras(){
    return rpc('cm_inicio', {}).then(function(r){
      var inv = (r && r.inventario) || [], umbral = r.umbral || 12, cap = r.capacidad || 50;
      var est = contar(inv, function(x){ return x.estado; });
      var porDep = inv.filter(function(x){ return x.estado === 'DISPONIBLE' && +x.meses >= umbral; }).length;
      var tap = {}; inv.forEach(function(x){ if (x.estado !== 'DEPURADA' && x.taper) tap[x.taper] = (tap[x.taper] || 0) + (+x.cantidad || 1); });
      var llenos = Object.keys(tap).filter(function(k){ return tap[k] >= cap; });
      var cli = contar(inv.filter(function(x){ return x.estado === 'DISPONIBLE'; }), function(x){ return x.cliente; });
      return { alertas: [], html: '<b>Contramuestras</b> · almacén de Desarrollo' +
        kpis([[fn(est.DISPONIBLE || 0), 'disponibles'], [fn(est.PRESTADA || 0), 'prestadas'], [fn(porDep), 'para depurar'], [fn(llenos.length), 'tapers llenos']]) +
        sub('Clientes con más prendas guardadas: ' + top(cli).map(function(x){ return '<b>' + esc(x[0]) + '</b> ' + x[1]; }).join(' · ')) +
        (llenos.length ? sub('Tapers en su capacidad (' + cap + '): ' + llenos.slice(0, 8).join(', ')) : '') +
        regla('Para depurar = disponibles con ' + umbral + ' meses o más (parámetro de la herramienta). Taper lleno = ' + cap + ' prendas o más.') };
    });
  }

  /* ============================================================
     14. WIP de Muestras
     ============================================================ */
  function wip(f){
    return leer('wm_ordenes?select=status,cliente,fase,grupo').then(function(rows){
      rows = rows.filter(function(r){ return r.status && r.status !== 'ENTREGADO' && r.status !== 'CANCELADO' && pasaGrupo(f || {}, r.grupo); });
      if (!rows.length) return sinDatos('WIP de Muestras');
      var st = contar(rows, function(r){ return r.status; }), cli = contar(rows, function(r){ return r.cliente; });
      return { alertas: [], html: '<b>WIP de Muestras</b> · protos en proceso' + textoFiltro(f || {}) +
        kpis([[fn(rows.length), 'en proceso'], [fn(st['X STAND BY'] || 0), 'en stand by']]) +
        tabla(['Etapa en la que está', 'Protos'], top(st, 10).map(function(x){ return [esc(x[0].replace(/^X /, 'Por ').toLowerCase().replace(/^./, function(c){ return c.toUpperCase(); })), fn(x[1])]; })) +
        sub('Clientes con más protos en proceso: ' + top(cli).map(function(x){ return '<b>' + esc(x[0]) + '</b> ' + x[1]; }).join(' · ')) +
        regla('Cuenta los protos que no están entregados ni cancelados, según su estado en el WIP.') };
    });
  }

  /* ============================================================
     15. Calidad Textil (Corte, Defectos textiles, Tintorería)
     ============================================================ */
  var MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SETIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
  function ordMes(x){ return x.anio * 100 + MESES.indexOf(x.mes); }
  function calidadTextil(){
    return Promise.all([rpc('ctex_leer', { p_accion: 'tint_res', p: {} }), rpc('ctex_leer', { p_accion: 'corte_res', p: {} })]).then(function(r){
      var t = (r[0].mes || []).slice().sort(function(a, b){ return ordMes(b) - ordMes(a); });
      var c = (r[1].mes || []).slice().sort(function(a, b){ return ordMes(b) - ordMes(a); });
      var filas = [], res = { alertas: [] };
      if (t.length){
        var a = t[0], p = t[1];
        var j = p ? juicio(pct(a.rech, a.n), pct(p.rech, p.n), a.n, p.n, true) : { txt: '—', clase: 'neu' };
        filas.push(['Tintorería · % partidas rechazadas', esc(a.mes.toLowerCase()) + ' ' + a.anio, fp(pct(a.rech, a.n)) + ' (' + a.rech + ' de ' + a.n + ')', p ? fp(pct(p.rech, p.n)) : '—', chip(j)]);
        if (j.alerta) res.alertas.push('Calidad Textil · Tintorería: rechazo de ' + fp(pct(a.rech, a.n)) + ' en ' + a.mes.toLowerCase() + ', frente a ' + fp(pct(p.rech, p.n)) + ' el mes anterior.');
      }
      if (c.length){
        var a2 = c[0], p2 = c[1];
        var j2 = p2 ? juicio(pct(a2.rech, a2.oc), pct(p2.rech, p2.oc), a2.oc, p2.oc, true) : { txt: '—', clase: 'neu' };
        filas.push(['Corte · % órdenes con rechazo', esc(a2.mes.toLowerCase()) + ' ' + a2.anio, fp(pct(a2.rech, a2.oc)) + ' (' + a2.rech + ' de ' + a2.oc + ')', p2 ? fp(pct(p2.rech, p2.oc)) : '—', chip(j2)]);
      }
      var tin = (r[0].tint || []).filter(function(x){ return t[0] && x.anio === t[0].anio && x.mes === t[0].mes && x.n >= 5; })
        .sort(function(a, b){ return pct(b.rech, b.n) - pct(a.rech, a.n); }).slice(0, 3);
      res.html = '<b>Calidad Textil</b> · último mes con datos frente al anterior' +
        tabla(['Indicador', 'Mes', 'Resultado', 'Mes anterior', 'Opinión'], filas) +
        (tin.length ? sub('Tintorerías con más rechazo ese mes (5 partidas o más): ' + tin.map(function(x){ return '<b>' + esc(x.nombre) + '</b> ' + fp(pct(x.rech, x.n)); }).join(' · ')) : '') +
        regla('Leído de la herramienta Calidad Textil, que ya pasó a ser pantalla de Sistemas: aquí solo está lo que quedó registrado en el banco de pruebas.');
      return res;
    });
  }

  /* ============================================================
     16. Avance Textil PCP · 17. Seguimiento de Partidas · 18. Programa de Corte
     (ya son de Sistemas: se lee lo que quedó en el banco de pruebas)
     ============================================================ */
  function avanceTextil(){
    return rpc('avtex_leer', {}).then(function(r){
      var c = (r.cortes && r.cortes.filas) || [], cols = (r.cortes && r.cortes.cols) || [];
      if (!c.length) return sinDatos('Avance Textil PCP');
      c = c.slice().sort(function(a, b){ return a[0] < b[0] ? 1 : -1; });
      var i = function(n){ return cols.indexOf(n); }, u = c[0];
      return { alertas: [], html: '<b>Avance Textil PCP</b> · último corte cargado: ' + fc(u[i('CORTE')]) +
        kpis([[fp(pct(u[i('KG_AV_TINTO')], u[i('KG_REQ_TINTO')])), 'tintorería'], [fn(u[i('KG_PENDIENTE')]), 'kg pendientes'], [fn(u[i('KG_VENCIDO')]), 'kg vencidos'], [fn(u[i('GRUPOS')]), 'grupos']]) +
        regla('Tintorería = kg avanzados ÷ kg requeridos (ponderado), como en el tablero. Avance Textil ya es pantalla propia de Sistemas: el último dato cargado aquí es del ' + fc(u[i('CORTE')]) + '.') };
    });
  }
  function seguimientoPartidas(f){
    return rpc('sp_libre_listar', {}).then(function(r){
      var rows = ((r && r.rows) || []).filter(function(x){ return x.Estado === 'Activo' && pasaGrupo(f || {}, x.Grupo); });
      if (!rows.length) return sinDatos('Seguimiento de Partidas');
      var urg = rows.filter(function(x){ return x.Prioridad === 'URGENTE'; });
      var pa = rows.filter(function(x){ return x.EstadoAprobacion === 'Pendiente'; }), pl = rows.filter(function(x){ return x.LlegadaConfirmada !== 'Sí'; });
      var kg = rows.reduce(function(a, x){ return a + (+x.Kg || 0); }, 0);
      var urgSin = urg.filter(function(x){ return x.LlegadaConfirmada !== 'Sí'; });
      return { alertas: [], html: '<b>Seguimiento de Partidas</b> · partidas activas' + textoFiltro(f || {}) +
        kpis([[fn(rows.length), 'partidas'], [fn(urg.length), 'urgentes'], [fn(pa.length), 'por aprobar'], [fn(pl.length), 'sin llegada']]) +
        sub(fn(kg) + ' kg en total. Urgentes que aún no llegan: <b>' + urgSin.length + '</b>.') +
        regla('Seguimiento de Partidas vive en el sistema de la empresa desde el 20/11/2026: aquí está lo último que quedó en el banco de pruebas.') };
    });
  }
  function programaCorte(){
    return Promise.resolve({ alertas: [], html: '<b>Programa de Corte PCP</b><br>Ya es pantalla propia de Sistemas y su listado de órdenes no se puede leer desde aquí. Para el avance de corte pregúntame por «liquidación de corte» o por una OP.' });
  }

  /* ============================================================
     19. Acabados · 20. Corte (eficiencia e incentivos)
     ============================================================ */
  function acabados(){
    return leer('acabados_hist_persona_semana?select=anio,semana,area,operario&anio=gte.' + (+hoyStr().slice(0, 4) - 1)).then(function(rows){
      if (!rows.length) return sinDatos('Acabados');
      var sem = {}; rows.forEach(function(r){ var k = r.anio * 100 + r.semana; (sem[k] = sem[k] || []).push(r); });
      var ks = Object.keys(sem).map(Number).sort(function(a, b){ return b - a; }).slice(0, 4);
      var filas = ['PLANCHA', 'VAPOR', 'DOBLADO'].map(function(a){
        return [a.charAt(0) + a.slice(1).toLowerCase()].concat(ks.map(function(k){ return fn(sem[k].filter(function(r){ return r.area === a; }).length); }));
      });
      return { alertas: [], html: '<b>Acabados</b> · personas con registro en las últimas semanas cerradas' +
        tabla(['Área'].concat(ks.map(function(k){ return 'S' + (k % 100); })), filas) +
        regla('Personas con producción en cada semana ya cerrada en la herramienta de Acabados. La eficiencia, las prendas y el incentivo están en su dashboard: no los recalculo aquí para no dar una cifra distinta a la suya.') };
    });
  }
  function corteEficiencia(){
    return leer('corte_v_ef_semana?select=semana,lunes,min_prod,min_trab,inc_real').then(function(rows){
      if (!rows.length) return sinDatos('Corte · eficiencia');
      var s = {}; rows.forEach(function(r){ var o = s[r.lunes] || (s[r.lunes] = { p: 0, t: 0, i: 0, n: 0, sem: r.semana }); o.p += +r.min_prod || 0; o.t += +r.min_trab || 0; o.i += +r.inc_real || 0; o.n++; });
      var ks = Object.keys(s).sort().reverse().slice(0, 4);
      return { alertas: [], html: '<b>Corte · Eficiencia e Incentivos</b>' +
        tabla(['Semana', 'Personas', 'Eficiencia', 'Incentivo'], ks.map(function(k){ return [esc(s[k].sem) + ' (' + fcc(k) + ')', s[k].n, fp(pct(s[k].p, s[k].t)), sol(s[k].i)]; })) +
        regla('Eficiencia = minutos producidos ÷ minutos trabajados de todas las personas (ponderada). Hay pocas semanas registradas en la herramienta.') };
    });
  }

  /* ============================================================
     21. Fichas Técnicas · 22. Captura de Auditorías de Taller · 23. Reportes digitalizados
     ============================================================ */
  function fichas(){
    var ini = sumar(hoyStr(), -30);
    return leer('fichas_mediciones?select=id_envio,auditora,taller,dia&dia=gte.' + ini).then(function(rows){
      var env = {}; rows.forEach(function(r){ env[r.id_envio || (r.dia + r.auditora)] = r; });
      var lista = Object.keys(env).map(function(k){ return env[k]; });
      var au = contar(lista, function(r){ return r.auditora; }), ta = contar(lista, function(r){ return r.taller; });
      return { alertas: [], html: '<b>Fichas Técnicas</b> · mediciones de los últimos 30 días' +
        kpis([[fn(lista.length), 'mediciones'], [fn(Object.keys(au).length), 'auditoras'], [fn(Object.keys(ta).length), 'talleres']]) +
        (top(ta).length ? sub('Talleres más medidos: ' + top(ta).map(function(x){ return '<b>' + esc(x[0]) + '</b> ' + x[1]; }).join(' · ')) : '') +
        regla('Cuenta cada medición guardada (un envío). Los puntos fuera de tolerancia están en el dashboard de medidas de Fichas Técnicas.') };
    });
  }
  function fotosTaller(){
    var hoy = hoyStr();
    return leer('fotos_registros?select=fecha,auditora,taller,n_fotos&fecha=gte.' + sumar(hoy, -13)).then(function(rows){
      var res = { alertas: [] };
      var a = rows.filter(function(r){ return r.fecha >= sumar(hoy, -6); }), ult = rows.reduce(function(m, r){ return r.fecha > m ? r.fecha : m; }, '');
      var au = contar(a, function(r){ return r.auditora; });
      res.html = '<b>Captura de Auditorías de Taller</b> · últimos 7 días' +
        kpis([[fn(a.length), 'envíos'], [fn(a.reduce(function(s, r){ return s + (+r.n_fotos || 0); }, 0)), 'fotos'], [fn(rows.length - a.length), 'semana anterior']]) +
        (top(au).length ? sub('Auditoras con más envíos: ' + top(au).map(function(x){ return '<b>' + esc(x[0]) + '</b> ' + x[1]; }).join(' · ')) : '') +
        regla('Último envío: ' + (ult ? fc(ult) : 'ninguno en 14 días') + '.');
      return res;
    });
  }
  function escaneos(){
    return rpc('escaneos_catalogo', {}).then(function(r){
      return { alertas: [], html: '<b>Reportes digitalizados de Calidad</b><br>Archivo histórico de papeles escaneados: <b>' + fn(r.nDoc) + '</b> documentos (' + fn(r.nArch) + ' archivos), copiados el ' + esc(r.fecha) + '. Tipos: ' + (r.tip || []).map(function(x){ return esc(x.toLowerCase()); }).join(', ') + '.' +
        regla('Es un archivo cerrado: no se agregan documentos nuevos, así que no hay tendencia que opinar.') };
    });
  }

  /* ============================================================
     24. Recursos Humanos (solo conteos: nunca datos personales) · 25. Avíos
     ============================================================ */
  function recursosHumanos(){
    return rpc('rh_api', { p_accion: 'padron', p: {} }).then(function(r){
      var cols = r.columnas || [], filas = r.filas || [], ic = cols.indexOf('Feche Cese'), ia = cols.indexOf('Descripción Area'), ip = cols.indexOf('Planilla');
      var act = filas.filter(function(f){ return !f[ic]; });
      var ar = contar(act, function(f){ return f[ia]; });
      return { alertas: [], html: '<b>Recursos Humanos · Personal</b>' +
        kpis([[fn(filas.length), 'en el padrón'], [fn(act.length), 'activos'], [fn(filas.length - act.length), 'cesados']]) +
        sub('Activos por área: ' + top(ar, 5).map(function(x){ return esc(x[0]) + ' ' + x[1]; }).join(' · ')) +
        regla('Solo conteos: nunca muestro nombres, DNI ni datos personales. El padrón cargado tiene ' + filas.length + ' trabajadores (es parcial).') };
    });
  }
  function avios(){
    return leer('avios_artes?select=*&limit=5').then(function(rows){
      return { alertas: [], html: '<b>Artes de Avíos</b><br>' + (rows.length ? 'Hay artes registrados; el detalle está en la herramienta.' : 'No hay artes registrados todavía en la herramienta.') };
    });
  }

  /* Herramientas que leen un Excel en el navegador: no guardan nada en la base */
  function soloExcel(nombre, que){
    return function(){ return Promise.resolve({ alertas: [], html: '<b>' + nombre + '</b><br>' + que + '<br><br>Esta herramienta no guarda nada: lee un Excel que arrastras en la pantalla y lo muestra. Por eso no tengo sus datos para responderte.' }); };
  }

  /* Un grupo (THY-1080) o un cliente (THY): lo que dicen de él varias herramientas */
  function resumenGrupo(f){
    var partes = [calidadPlanta, auditoriasSistemas, liquidacion, encajado];
    return Promise.all(partes.map(function(p){ return p(f).then(function(r){ return r.html; }, function(){ return ''; }); }))
      .then(function(hs){
        hs = hs.filter(function(h){ return h && h.indexOf('No encuentro registros') < 0; });
        var quien = f.grupo ? 'del grupo ' + f.grupo : 'del cliente ' + CLIENTES[f.pref];
        if (!hs.length) return { html: 'No encuentro registros ' + esc(quien) + ' en calidad, auditorías de Sistemas, liquidación de corte ni encajado.' };
        return { html: '<b>Todo lo que encontré ' + esc(quien) + '</b><hr class="lvc-hr">' + hs.join('<hr class="lvc-hr">') };
      });
  }

  /* ============================================================
     Alertas: corre todo y junta lo anormal
     ============================================================ */
  function alertas(){
    var fuentes = [['Calidad en planta', calidadPlanta], ['Auditorías de Sistemas', auditoriasSistemas], ['Liquidación de Corte', liquidacion],
                   ['Inspección Final de Costura', inspeccionFinal], ['Movilidades', movilidad], ['Círculo de Mejoras', mejoras],
                   ['Orden y Limpieza', ordenLimpieza], ['Potenciales', potenciales]];
    return Promise.all(fuentes.map(function(f){
      return f[1]({ palabras: [] }).then(function(r){ return r; }, function(){ return { alertas: [], fallo: f[0] }; });
    })).then(function(rs){
      var al = [], fallos = [];
      rs.forEach(function(r){ al = al.concat(r.alertas || []); if (r.fallo) fallos.push(r.fallo); });
      var h = al.length
        ? '<b>Encontré ' + al.length + ' cosa' + (al.length > 1 ? 's' : '') + ' que conviene mirar:</b><ul class="lvc-al">' + al.map(function(a){ return '<li>' + esc(a) + '</li>'; }).join('') + '</ul>'
        : '<b>Todo en orden.</b> No encontré anomalías con las reglas de abajo.';
      if (fallos.length) h += sub('No pude leer: ' + fallos.join(', ') + '.');
      h += regla('Reviso: ' + fuentes.map(function(f){ return f[0]; }).join(', ') + '. ' +
        'Es alerta si un % empeora ' + R.subePts + ' puntos o más y además 1,3 veces o más frente a su propio período anterior (con ' + R.minN + ' registros o más en cada período), ' +
        'si una fuente no tiene registros hace más de ' + R.diasSinDatos + ' días, si hay telas por liquidar con más de ' + R.diasPorLiquidar + ' días, movilidades vencidas o mejoras vencidas. No uso metas: comparo cada cifra con su propia historia.');
      return { html: h };
    });
  }

  /* ============================================================
     Catálogo de temas: palabras, ejemplos y respuesta
     (el orden importa: lo más específico va primero)
     ============================================================ */
  var TEMAS = [
    { cod: 'ALERTAS', nom: '🚨 Alertas', re: /alerta|anomal|problema|raro|revisa todo|como vamos|como estamos|algo mal/, fn: alertas,
      ej: ['¿Hay alertas?', '¿Cómo vamos?'] },
    { cod: 'MOVILIDAD', nom: 'Movilidades', re: /movilid|chofer|envio|recojo|traslado|delivery/, fn: movilidad,
      ej: ['¿Cómo van las movilidades?', '¿Hay envíos vencidos?'] },
    { cod: 'MEJORAS', nom: 'Círculo de Mejoras', re: /mejora|circulo/, fn: mejoras,
      ej: ['¿Cómo va el círculo de mejoras?', 'Mejoras de servicio'] },
    { cod: 'ORDEN_LIMPIEZA', nom: 'Orden y Limpieza', re: /limpieza|orden y limp|check ?list/, fn: ordenLimpieza,
      ej: ['¿Cómo va orden y limpieza?'] },
    { cod: 'TIENDA', nom: 'Tienda', re: /tienda|venta|vendi|ticket/, fn: tienda,
      ej: ['¿Cuánto vendió la tienda?'] },
    { cod: 'PROYECTOS', nom: 'Proyectos de IA', re: /proyecto|horas ahorr|automatiz|productividad ganada|tablero de proy/, fn: proyectos,
      ej: ['¿Cuántas horas ahorran los proyectos?'] },
    { cod: 'POTENCIALES', nom: 'Potenciales', re: /potencial|habilidad/, fn: potenciales,
      ej: ['¿Cómo están los potenciales?', 'Potenciales línea 3'] },
    { cod: 'CONTRAMUESTRAS', nom: 'Contramuestras', re: /contramuestra|taper|depur/, fn: contramuestras,
      ej: ['¿Cuántas contramuestras hay prestadas?'] },
    { cod: 'WIP', nom: 'WIP de Muestras', re: /\bwip\b|proto|muestras?\b|desarrollo/, fn: wip,
      ej: ['¿Cuántos protos hay en proceso?', 'WIP de THY'] },
    { cod: 'ENCAJADO', nom: 'Avances de Packing', re: /encaj|packing|estatus (del )?cliente|aprobado (por el )?cliente/, fn: encajado,
      ej: ['¿Cómo va el encajado?', 'Encajado EFI-134'] },
    { cod: 'AVANCE_TEXTIL', nom: 'Avance Textil', re: /avance textil|hilado|tejedur|tejido/, fn: avanceTextil,
      ej: ['¿Cómo va el avance textil?'] },
    { cod: 'CAL_TEXTIL', nom: 'Calidad Textil', re: /tintor|textil|rechazos? de corte/, fn: calidadTextil,
      ej: ['¿Cómo va tintorería?', 'Rechazos de corte textil'] },
    { cod: 'SEG_PARTIDAS', nom: 'Seguimiento de Partidas', re: /seguimiento de partida|partidas? urgente|aprobacion de partida|llegada de tela|partidas/, fn: seguimientoPartidas,
      ej: ['¿Cuántas partidas urgentes hay?'] },
    { cod: 'PROG_CORTE', nom: 'Programa de Corte', re: /programa de corte|tizado|programacion de corte/, fn: programaCorte, ej: [] },
    { cod: 'CORTE_EFIC', nom: 'Eficiencia de Corte', re: /eficiencia de corte|incentivos? de corte|cortador/, fn: corteEficiencia,
      ej: ['¿Cuál es la eficiencia de corte?'] },
    { cod: 'LIQ_CORTE', nom: 'Liquidación de corte', re: /liquid|merma/, fn: liquidacion,
      ej: ['¿Cómo va la liquidación de corte?', 'Merma de THY'] },
    { cod: 'IFC', nom: 'Inspección final', re: /inspeccion final|primeras|inspectora|\bifc\b/, fn: inspeccionFinal,
      ej: ['¿Cómo va la inspección final?', 'Inspección final línea 2'] },
    { cod: 'ACABADOS', nom: 'Acabados', re: /plancha|vapor|doblado|eficiencia de acabados|produccion de acabados|^acabados$/, fn: acabados,
      ej: ['¿Cuántas prendas hizo plancha?'] },
    { cod: 'FICHAS', nom: 'Fichas Técnicas', re: /ficha|medicion|medidas/, fn: fichas,
      ej: ['¿Cuántas mediciones de fichas hubo?'] },
    { cod: 'FOTOS_TALLER', nom: 'Fotos de taller', re: /foto|captura/, fn: fotosTaller,
      ej: ['¿Cuántas fotos de taller se enviaron?'] },
    { cod: 'ESCANEOS', nom: 'Reportes escaneados', re: /escane|digitaliz|papeles/, fn: escaneos, ej: [] },
    { cod: 'RRHH', nom: 'Recursos Humanos', re: /recursos humanos|rrhh|trabajador|personal activo|planilla|padron/, fn: recursosHumanos,
      ej: ['¿Cuántos trabajadores hay?'] },
    { cod: 'AVIOS', nom: 'Avíos', re: /avio/, fn: avios, ej: [] },
    { cod: 'FLUJO_TELA', nom: 'Flujo de tela PCP', re: /flujo|torre de control|tela te\b/, ej: [],
      fn: soloExcel('Flujo de tela PCP', 'Son cinco tableros de PCP (Flujo de Corte, de Costura, de Acabados, Tela TE y Torre de control) para ver dónde se traba la producción.') },
    { cod: 'APROB_TONO', nom: 'Aprobación de Tono', re: /\btono/, ej: [],
      fn: soloExcel('Aprobación de Tono', 'Muestra las partidas enviadas al cliente para aprobar el tono.') },
    { cod: 'SISTEMAS', nom: 'Auditorías de Sistemas', re: /sistema|taller|auditoria final|auditorias? de acabado|auditorias? de costura|\bartes?\b|acabados/, fn: auditoriasSistemas,
      ej: ['Auditorías de Sistemas', 'Rechazos del taller Hurtadito', 'Auditorías de costura semana 48'] },
    { cod: 'CAL_PLANTA', nom: 'Calidad en planta', re: /planta|linea|servicio de insp|servinsp|empaque|cliente|calidad|rechaz|auditor/, fn: calidadPlanta,
      ej: ['Calidad en planta', 'Rechazos línea 6', 'Auditoría de empaque de THY', 'Calidad semana 47'] },
    { cod: 'LIQ_CORTE', nom: '', re: /\bcorte\b/, fn: liquidacion, ej: [] }
  ];
  var CHIPS = ['ALERTAS', 'CAL_PLANTA', 'SISTEMAS', 'LIQ_CORTE', 'MOVILIDAD', 'MEJORAS'];

  /* ============================================================
     Palabras relacionadas: si la pregunta no calza con un tema, se buscan
     estas palabras (y parecidas, con errores de tipeo) para SUGERIR cómo
     preguntar. Nunca responden solas: solo proponen ejemplos que se tocan.
     Se escriben sin tildes y en minúsculas. Una raíz con «*» vale para
     todas las palabras que empiezan así (ej. «cortad*» = cortadas, cortado).
     ============================================================ */
  var REL = {
    ALERTAS: ['produccion', 'situacion', 'general', 'alerta', 'alarma', 'urgente', 'preocup*', 'atencion', 'critic*', 'riesgo', 'peligro', 'novedad*', 'anomalia', 'pendientes', 'mal'],
    MOVILIDAD: ['movilidad', 'carro', 'camioneta', 'auto', 'movil', 'mandar', 'enviar', 'llevar', 'recoger', 'courier', 'paquete', 'conductor', 'logistica', 'entrega*', 'transporte', 'ruta'],
    MEJORAS: ['mejora', 'idea*', 'kaizen', 'propuesta*', 'ahorro', 'reunion', 'compromiso*', 'circulo', 'vencida*'],
    ORDEN_LIMPIEZA: ['limpieza', 'limpio', 'sucio', 'aseo', '5s', 'ordenado', 'desorden', 'checklist', 'sede', 'fabrica', 'barranco', 'chorrillos'],
    TIENDA: ['tienda', 'venta*', 'plata', 'dinero', 'caja', 'boleta*', 'vendedora', 'cobr*', 'precio*', 'ingreso*', 'recaud*', 'soles'],
    PROYECTOS: ['proyecto*', 'automatiz*', 'inteligencia', 'robot', 'horas', 'tiempo ahorrado', 'kanban', 'productividad'],
    POTENCIALES: ['potencial*', 'rendimiento', 'habilidad*', 'operari*', 'maquinista*', 'desempeno', 'destreza'],
    CONTRAMUESTRAS: ['contramuestra*', 'prestamo', 'prest*', 'devolucion', 'devolver', 'referencia', 'taper*', 'depurar'],
    WIP: ['wip', 'proto*', 'muestra*', 'modelista*', 'molde*', 'prototipo*', 'sample*', 'fit', 'sms', 'desarrollo'],
    ENCAJADO: ['encajado', 'encaj*', 'packing', 'cajas', 'empac*', 'despacho*', 'embarque', 'listo para despachar'],
    CAL_TEXTIL: ['segundas', 'tintoreria', 'tinte', 'tenido', 'teñido', 'mancha*', 'barrado', 'tela defectuosa', 'partida rechazada', 'textil'],
    AVANCE_TEXTIL: ['avance textil', 'kilos', 'kg', 'hilo', 'hilado', 'tejeduria', 'tejido', 'compra de tela', 'tela pendiente'],
    SEG_PARTIDAS: ['partida*', 'llegada', 'llega', 'aprobacion', 'tela que llega'],
    PROG_CORTE: ['programar', 'programacion', 'tizado', 'tendido', 'programa de corte'],
    CORTE_EFIC: ['cortador*', 'incentivo*', 'bono*', 'eficiencia', 'minutos'],
    LIQ_CORTE: ['liquidacion', 'liquid*', 'merma', 'cortad*', 'habilitad*', 'orden de corte', 'desbalance', 'sobrante*', 'faltante*', 'tela'],
    IFC: ['inspeccion', 'inspector*', 'primeras', 'segundas', 'defectuosa*', 'revisad*'],
    ACABADOS: ['acabados', 'planch*', 'vapor*', 'dobla*'],
    FICHAS: ['ficha*', 'medida*', 'tolerancia*', 'talla*', 'especificacion*', 'medicion*'],
    FOTOS_TALLER: ['foto*', 'imagen*', 'evidencia*', 'captura*'],
    ESCANEOS: ['escane*', 'papel*', 'hoja fisica', 'archivo historico', 'digitaliz*'],
    RRHH: ['personal', 'gente', 'personas', 'empleado*', 'obrero*', 'cesado*', 'trabajador*', 'plantilla', 'recursos humanos', 'rrhh'],
    AVIOS: ['avio*', 'etiqueta*', 'boton*', 'cierre*', 'hangtag*'],
    FLUJO_TELA: ['flujo*', 'cuello de botella', 'torre'],
    APROB_TONO: ['tono*', 'lab dip', 'color aprobado'],
    SISTEMAS: ['sistema*', 'taller*', 'confeccionista*', 'servicio de costura', 'auditoria final', 'aql', 'lote*', 'artes'],
    CAL_PLANTA: ['produccion', 'calidad', 'defecto*', 'falla*', 'auditora*', 'aprobada*', 'rechazada*', 'rechazo*', 'linea*', 'empaque', 'auditoria*'],
    OP: ['op', 'orden de produccion', 'pedido*', 'estilo*', 'grupo*']
  };

  function distancia(a, b){
    if (Math.abs(a.length - b.length) > 2) return 9;
    var p = [], i, j;
    for (j = 0; j <= b.length; j++) p[j] = j;
    for (i = 1; i <= a.length; i++){
      var prev = p[0]; p[0] = i;
      for (j = 1; j <= b.length; j++){
        var tmp = p[j];
        p[j] = Math.min(p[j] + 1, p[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = tmp;
      }
    }
    return p[b.length];
  }
  /* ¿La palabra w se parece a la relacionada r? Devuelve 2 = igual, 1 = parecida, 0 = no */
  function parecido(w, r){
    if (r.slice(-1) === '*'){ var raiz = r.slice(0, -1); if (w.indexOf(raiz) === 0) return 2; r = raiz; if (w.length > r.length + 3) w = w.slice(0, r.length + 1); }
    if (w === r) return 2;
    if (w.length < 5 || r.length < 5) return 0;
    var d = distancia(w, r);
    return d <= (r.length >= 8 ? 2 : 1) ? 1 : 0;
  }
  function sugerir(t){
    var palabras = t.replace(/[^a-z0-9ñ\s]/g, ' ').split(/\s+/).filter(function(w){ return w.length >= 2; });
    var hall = [];
    Object.keys(REL).forEach(function(cod){
      var mejor = null;
      REL[cod].forEach(function(r){
        if (r.indexOf(' ') > 0){ if (t.indexOf(r) >= 0 && (!mejor || mejor.p < 2)) mejor = { cod: cod, palabra: r, p: 2 }; return; }
        palabras.forEach(function(w){ var p = parecido(w, r); if (p && (!mejor || p > mejor.p)) mejor = { cod: cod, palabra: w, ref: r.replace('*', ''), p: p }; });
      });
      if (mejor) hall.push(mejor);
    });
    hall.sort(function(a, b){ return b.p - a.p; });
    return hall.slice(0, 3);
  }
  function nombreTema(cod){ if (cod === 'OP') return 'una OP'; var tm = temaPorCod(cod); return tm ? tm.nom.replace(/^\W+\s*/, '') : cod; }
  function ejemplosTema(cod){
    if (cod === 'OP') return ['OP 25392', 'THY-1080'];
    var tm = temaPorCod(cod); if (!tm) return [];
    return tm.ej.length ? tm.ej.slice(0, 2) : [tm.nom];
  }

  function responder(txt){
    var t = norm(txt).trim();
    if (/que (puedo|se puede) preguntar|que puedes|que sabes|ayuda|como funciona|menu|ejemplo/.test(t)) return Promise.resolve({ html: ayuda(), ejemplos: true, tema: 'AYUDA' });
    if (/^(hola|buen[oa]s?|hey|que tal)\b/.test(t) && t.split(/\s+/).length <= 5 && !/\d/.test(t)) return Promise.resolve({ html: saludo(), chips: true, tema: 'SALUDO' });
    var f = filtros(t);
    var mop = t.match(/\bop\s*(?:n[°ºo]?\s*)?(\d{4,6})\b/);
    if (mop) return consultarOP(mop[1]).then(function(r){ r.tema = 'OP'; return r; });
    var mes = t.match(/\bestilo\s*(?:n[°ºo]?\s*)?([a-z0-9][a-z0-9-]{2,})\b/);
    if (mes) return consultarEstilo(mes[1]).then(function(r){ r.tema = 'ESTILO'; return r; });
    for (var i = 0; i < TEMAS.length; i++){
      if (TEMAS[i].re.test(t)){
        var tm = TEMAS[i];
        return tm.fn(f).then(function(r){ r.tema = tm.cod; return r; });
      }
    }
    if (f.grupo) return resumenGrupo(f).then(function(r){ r.tema = 'GRUPO'; return r; });
    var num = t.match(/\b(\d{4,6})\b/);
    if (num) return consultarOP(num[1]).then(function(r){ r.tema = 'OP'; return r; });
    if (f.pref) return resumenGrupo(f).then(function(r){ r.tema = 'CLIENTE'; return r; });
    var sg = sugerir(t);
    if (sg.length){
      var porPal = [], idx = {};
      sg.forEach(function(s){
        if (idx[s.palabra] == null){ idx[s.palabra] = porPal.length; porPal.push({ s: s, temas: [] }); }
        porPal[idx[s.palabra]].temas.push('<b>' + esc(nombreTema(s.cod)) + '</b>');
      });
      var y = function(a){ return a.length > 1 ? a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1] : a[0]; };
      var dice = porPal.map(function(x){ var s = x.s; return '<b>«' + esc(s.palabra) + '»</b>' + (s.p === 1 ? ' (parecida a «' + esc(s.ref) + '»)' : '') + ', que tiene que ver con ' + y(x.temas); });
      return Promise.resolve({
        html: 'No entendí del todo, pero veo ' + (dice.length > 1 ? dice.slice(0, -1).join('; ') + ' y ' + dice[dice.length - 1] : dice[0]) + '. Puedes preguntarme así (toca uno):',
        sug: sg.map(function(s){ return s.cod; }), tema: 'SUGERIDO:' + sg.map(function(s){ return s.cod; }).join('+').slice(0, 30), noEntendio: true });
    }
    return Promise.resolve({ html: 'No entendí esa pregunta. Soy un asistente guiado: respondo sobre las herramientas del portal con lo que está registrado en ellas. Toca <b>¿Qué puedo preguntar?</b> para ver ejemplos.', chips: true, tema: 'NO_ENTENDIO', noEntendio: true });
  }

  function saludo(){
    var n = (window.SESION && (SESION.nombre || SESION.usuario)) || '';
    return '¡Hola' + (n ? ', ' + esc(String(n).split(' ')[0]) : '') + '! Soy <b>Algodín</b>, tu asistente de datos LIVES. ' +
      'Respondo sobre las herramientas del portal con lo que está registrado en ellas; si algo no está registrado, te lo digo. ¿Qué quieres revisar?';
  }
  function ayuda(){
    return '<b>¿Qué puedo preguntar?</b> Escribe con tus palabras usando el nombre del tema. Puedo filtrar por <b>semana 48</b>, <b>línea 6</b>, un grupo como <b>THY-1080</b>, un cliente (THY, EFI, PAK, VIN…) o el nombre de un taller. Para una OP escribe su número.' +
      regla('Toca un ejemplo para probarlo. No conversa libremente ni inventa: si la pregunta no calza con un tema, te lo dice. Las preguntas se guardan para mejorar las respuestas.');
  }

  /* ============================================================
     Pantalla
     ============================================================ */
  var CSS = '' +
  '#lvcLanz{position:fixed;right:18px;bottom:18px;z-index:9990;display:flex;align-items:flex-end;font-family:inherit}' +
  '#lvcLanz .lvc-masc{position:absolute;right:30px;bottom:52px;width:112px;cursor:pointer;animation:lvcFlota 3.2s ease-in-out infinite;filter:drop-shadow(0 6px 10px rgba(0,0,0,.15))}' +
  '#lvcLanz .lvc-x{position:absolute;right:150px;bottom:150px;width:30px;height:30px;border-radius:50%;border:0;background:#fff;box-shadow:0 2px 8px rgba(0,0,0,.18);color:#24433C;font-size:15px;cursor:pointer}' +
  '#lvcLanz .lvc-globo{display:flex;align-items:center;gap:14px;background:#fff;border-radius:18px;padding:12px 12px 12px 18px;box-shadow:0 6px 24px rgba(0,0,0,.14);cursor:pointer;margin-top:90px}' +
  '#lvcLanz .lvc-globo b{display:block;color:#0F7A5A;font-size:15px}#lvcLanz .lvc-globo small{color:#4B5563;font-size:13px}' +
  '#lvcLanz .lvc-btn{width:46px;height:46px;border-radius:50%;background:#0F7A5A;display:flex;align-items:center;justify-content:center;flex:none}' +
  '#lvcLanz.lvc-mini .lvc-globo>div,#lvcLanz.lvc-mini .lvc-x{display:none}#lvcLanz.lvc-mini .lvc-globo{padding:8px;border-radius:50%}#lvcLanz.lvc-mini .lvc-masc{width:72px;right:2px;bottom:58px}' +
  '@keyframes lvcFlota{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}' +
  '#lvcPanel{position:fixed;right:18px;bottom:18px;width:400px;height:min(640px,calc(100vh - 36px));z-index:9991;background:#fff;border-radius:22px;box-shadow:0 12px 40px rgba(0,0,0,.22);display:none;flex-direction:column;overflow:hidden;font-family:inherit;color:#1F2937}' +
  '#lvcPanel.lvc-abierto{display:flex;animation:lvcSube .18s ease-out}@keyframes lvcSube{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}' +
  '#lvcPanel header{display:flex;align-items:center;gap:12px;padding:14px 16px;border-bottom:1px solid #E5ECE9;background:#fff}' +
  '#lvcPanel header button{width:34px;height:34px;border-radius:50%;border:0;background:#F1F5F3;color:#0F7A5A;font-size:20px;cursor:pointer;line-height:1}' +
  '#lvcPanel .lvc-av{position:relative;width:42px;height:42px}#lvcPanel .lvc-av img{width:42px;height:42px;object-fit:contain}' +
  '#lvcPanel .lvc-av i{position:absolute;right:0;bottom:2px;width:11px;height:11px;border-radius:50%;background:#22C55E;border:2px solid #fff}' +
  '#lvcPanel header b{display:block;font-size:17px;color:#0A1C19}#lvcPanel header small{color:#16A34A;font-size:12px}' +
  '#lvcCuerpo{flex:1;overflow-y:auto;padding:14px;background:#EEF3F1;display:flex;flex-direction:column;gap:10px}' +
  '.lvc-m{max-width:94%;padding:10px 12px;border-radius:14px;font-size:13.5px;line-height:1.45;box-shadow:0 1px 2px rgba(0,0,0,.06)}' +
  '.lvc-bot{background:#fff;align-self:flex-start;border-top-left-radius:4px}.lvc-yo{background:#0F7A5A;color:#fff;align-self:flex-end;border-top-right-radius:4px}' +
  '.lvc-aviso{align-self:stretch;background:#DCE7E3;color:#24433C;font-size:11.5px;font-weight:600;text-transform:uppercase;letter-spacing:.3px;border-radius:10px;padding:8px 12px;text-align:center}' +
  '.lvc-t{width:100%;border-collapse:collapse;margin:8px 0 4px;font-size:12px}.lvc-t th{text-align:left;color:#4B5563;font-weight:600;border-bottom:1px solid #E5ECE9;padding:4px}' +
  '.lvc-t td{padding:5px 4px;border-bottom:1px solid #F1F5F3;vertical-align:top}' +
  '.lvc-j{display:inline-block;font-size:11px;padding:2px 7px;border-radius:10px;font-weight:600}.lvc-mal{background:#FDE8E8;color:#B42318}.lvc-bien{background:#E3F4EC;color:#0F7A5A}.lvc-neu{background:#F1F5F3;color:#4B5563}.lvc-vig{background:#FEF3C7;color:#92400E}' +
  '.lvc-sub{margin-top:6px;font-size:12.5px}.lvc-regla{margin-top:8px;font-size:11px;color:#6B7280;border-top:1px dashed #E5ECE9;padding-top:6px}' +
  '.lvc-filtro{display:inline-block;margin-top:6px;font-size:11.5px;background:#E3F4EC;color:#0F7A5A;border-radius:10px;padding:2px 8px;font-weight:600}' +
  '.lvc-hr{border:0;border-top:1px solid #E5ECE9;margin:10px 0}' +
  '.lvc-al{margin:6px 0 0;padding-left:18px}.lvc-al li{margin-bottom:5px}' +
  '.lvc-kpis{display:flex;gap:8px;margin:8px 0}.lvc-kpis div{flex:1;background:#F4F8F6;border-radius:10px;padding:6px 8px;font-size:11px;color:#4B5563}.lvc-kpis span{display:block;font-size:16px;font-weight:700;color:#0A1C19;white-space:nowrap}' +
  '.lvc-chips{display:flex;flex-wrap:wrap;gap:6px;align-self:flex-start}.lvc-chips button{border:1px solid #0F7A5A;background:#fff;color:#0F7A5A;border-radius:16px;padding:6px 11px;font-size:12.5px;cursor:pointer;font-family:inherit}' +
  '.lvc-chips button:hover{background:#0F7A5A;color:#fff}.lvc-chips button.lvc-ayu{background:#0F7A5A;color:#fff}' +
  '.lvc-ej{align-self:stretch;background:#fff;border-radius:14px;padding:6px 12px}.lvc-ej details{border-bottom:1px solid #F1F5F3;padding:6px 0}.lvc-ej details:last-child{border:0}' +
  '.lvc-ej summary{cursor:pointer;font-size:13px;font-weight:600;color:#0A1C19}.lvc-ej button{display:block;margin:6px 0 0 8px;border:0;background:none;color:#0F7A5A;font-size:12.5px;cursor:pointer;text-align:left;font-family:inherit;padding:0}' +
  '.lvc-ej button:before{content:"› "}.lvc-sugt{font-size:13px;font-weight:600;color:#0A1C19;margin-top:8px}.lvc-sugt:first-child{margin-top:2px}' +
  '.lvc-ej button.lvc-otro{margin:10px 0 4px;color:#6B7280}' +
  '.lvc-ej .lvc-nota{font-size:12px;color:#6B7280;margin:4px 0 0 8px}' +
  '.lvc-esc{display:flex;gap:4px;padding:12px 14px}.lvc-esc i{width:7px;height:7px;border-radius:50%;background:#9CA3AF;animation:lvcPunto 1s infinite}.lvc-esc i:nth-child(2){animation-delay:.15s}.lvc-esc i:nth-child(3){animation-delay:.3s}' +
  '@keyframes lvcPunto{0%,80%,100%{opacity:.3}40%{opacity:1}}' +
  '#lvcPanel form{display:flex;gap:10px;padding:12px 14px;border-top:1px solid #E5ECE9;background:#fff}' +
  '#lvcPanel input{flex:1;border:0;background:#F3F4F6;border-radius:22px;padding:12px 16px;font-size:14px;font-family:inherit;outline:none}' +
  '#lvcPanel form button{width:44px;height:44px;border-radius:50%;border:0;background:#0F7A5A;cursor:pointer;display:flex;align-items:center;justify-content:center}' +
  '#lvcPanel form button:disabled{background:#9FC9B9;cursor:default}' +
  '@media (max-width:700px){#lvcPanel{right:0;bottom:0;width:100vw;height:100vh;height:100dvh;border-radius:0}#lvcLanz{right:10px;bottom:10px}}' +
  '@media print{#lvcLanz,#lvcPanel{display:none!important}}';

  var ICO_CHAT = '<svg width="22" height="22" viewBox="0 0 24 24" fill="#fff"><path d="M12 3C6.5 3 2 6.9 2 11.7c0 2.3 1 4.4 2.8 6L4 21l3.9-1.6c1.3.5 2.7.8 4.1.8 5.5 0 10-3.9 10-8.6S17.5 3 12 3z"/></svg>';
  var ICO_ENV = '<svg width="20" height="20" viewBox="0 0 24 24" fill="#fff"><path d="M3 20.5 21 12 3 3.5v6.6L15 12 3 13.9z"/></svg>';

  var cuerpo, entrada, enviar, ocupado = false, saludado = false;

  function el(html){ var d = document.createElement('div'); d.innerHTML = html; return d.firstChild; }
  function bajar(){ cuerpo.scrollTop = cuerpo.scrollHeight; }
  function burbuja(html, quien){ var d = document.createElement('div'); d.className = 'lvc-m ' + (quien === 'yo' ? 'lvc-yo' : 'lvc-bot'); d.innerHTML = html; cuerpo.appendChild(d); bajar(); return d; }
  function temaPorCod(c){ for (var i = 0; i < TEMAS.length; i++) if (TEMAS[i].cod === c) return TEMAS[i]; }
  function chips(){
    var d = document.createElement('div'); d.className = 'lvc-chips';
    var b0 = document.createElement('button'); b0.type = 'button'; b0.className = 'lvc-ayu'; b0.textContent = '¿Qué puedo preguntar?';
    b0.onclick = function(){ preguntar('¿Qué puedo preguntar?'); }; d.appendChild(b0);
    CHIPS.forEach(function(c){
      var tm = temaPorCod(c), b = document.createElement('button'); b.type = 'button'; b.textContent = tm.nom;
      b.onclick = function(){ preguntar(tm.nom.replace(/^\W+\s*/, '')); }; d.appendChild(b);
    });
    var bo = document.createElement('button'); bo.type = 'button'; bo.textContent = 'Buscar una OP';
    bo.onclick = function(){ entrada.value = 'OP '; entrada.focus(); }; d.appendChild(bo);
    cuerpo.appendChild(d); bajar();
  }
  function botones(lista){
    var d = document.createElement('div'); d.className = 'lvc-chips';
    lista.forEach(function(q){ var b = document.createElement('button'); b.type = 'button'; b.textContent = q; b.onclick = function(){ preguntar(q); }; d.appendChild(b); });
    cuerpo.appendChild(d); bajar();
  }
  function sugerencias(cods){
    var d = document.createElement('div'); d.className = 'lvc-ej';
    cods.forEach(function(c){
      var s = document.createElement('div'); s.className = 'lvc-sugt'; s.textContent = nombreTema(c).replace(/^./, function(x){ return x.toUpperCase(); }); d.appendChild(s);
      ejemplosTema(c).forEach(function(q){ var b = document.createElement('button'); b.type = 'button'; b.textContent = q; b.onclick = function(){ preguntar(q); }; d.appendChild(b); });
    });
    var b0 = document.createElement('button'); b0.type = 'button'; b0.className = 'lvc-otro'; b0.textContent = 'Ninguno: ver todo lo que puedo preguntar';
    b0.onclick = function(){ preguntar('¿Qué puedo preguntar?'); }; d.appendChild(b0);
    cuerpo.appendChild(d); bajar();
  }
  function ejemplos(){
    var d = document.createElement('div'), vistos = {}; d.className = 'lvc-ej';
    TEMAS.forEach(function(tm){
      if (!tm.nom || vistos[tm.nom]) return; vistos[tm.nom] = 1;
      var det = document.createElement('details'), s = document.createElement('summary'); s.textContent = tm.nom; det.appendChild(s);
      if (tm.ej.length) tm.ej.forEach(function(q){ var b = document.createElement('button'); b.type = 'button'; b.textContent = q; b.onclick = function(){ preguntar(q); }; det.appendChild(b); });
      else { var b = document.createElement('button'); b.type = 'button'; b.textContent = tm.nom; b.onclick = function(){ preguntar(tm.nom); }; det.appendChild(b); }
      d.appendChild(det);
    });
    var det = document.createElement('details'), s = document.createElement('summary'); s.textContent = 'Una OP'; det.appendChild(s);
    var b = document.createElement('button'); b.type = 'button'; b.textContent = 'OP 25392'; b.onclick = function(){ preguntar('OP 25392'); }; det.appendChild(b);
    d.appendChild(det);
    cuerpo.appendChild(d); bajar();
  }

  function preguntar(texto){
    if (ocupado) return;
    burbuja(esc(texto), 'yo');
    ocupado = true; enviar.disabled = true;
    var t0 = Date.now(), esp = el('<div class="lvc-m lvc-bot lvc-esc"><i></i><i></i><i></i></div>'); cuerpo.appendChild(esp); bajar();
    var p;
    try { p = responder(texto); } catch (e) { p = Promise.reject(e); }
    p.then(function(r){
      esp.remove(); burbuja(r.html); if (r.sug) sugerencias(r.sug); if (r.botones) botones(r.botones); if (r.ejemplos) ejemplos(); if (r.chips) chips();
      anotar(texto, r.tema || 'OTRO', !r.noEntendio, Date.now() - t0);
    }, function(e){
      esp.remove(); burbuja('No pude leer los datos ahora (' + esc(e && e.message || 'sin conexión') + '). Inténtalo de nuevo en un momento.');
      anotar(texto, 'ERROR', true, Date.now() - t0);
    }).then(function(){ ocupado = false; enviar.disabled = false; });
  }

  function abrir(){
    document.getElementById('lvcPanel').classList.add('lvc-abierto');
    document.getElementById('lvcLanz').style.display = 'none';
    if (!saludado){
      saludado = true;
      cuerpo.appendChild(el('<div class="lvc-aviso">Conectado a los datos de las herramientas LIVES · solo lectura</div>'));
      burbuja(saludo()); chips();
    }
    setTimeout(function(){ entrada.focus(); }, 50);
  }
  function cerrar(){
    document.getElementById('lvcPanel').classList.remove('lvc-abierto');
    document.getElementById('lvcLanz').style.display = '';
  }

  function montar(){
    if (document.getElementById('lvcLanz')) return;
    var st = document.createElement('style'); st.id = 'lvcCss'; st.textContent = CSS; document.head.appendChild(st);
    var lanz = el('<div id="lvcLanz">' +
      '<img class="lvc-masc" src="' + BASE + 'mascota.png" alt="Algodín, asistente LIVES">' +
      '<button class="lvc-x" type="button" title="Achicar" aria-label="Achicar">✕</button>' +
      '<div class="lvc-globo" role="button" tabindex="0"><div><b>¡Hola! soy Algodín</b><small>¿En qué te puedo ayudar?</small></div><span class="lvc-btn">' + ICO_CHAT + '</span></div>' +
      '</div>');
    document.body.appendChild(lanz);
    lanz.querySelector('.lvc-masc').onclick = abrir;
    lanz.querySelector('.lvc-globo').onclick = abrir;
    lanz.querySelector('.lvc-x').onclick = function(e){ e.stopPropagation(); lanz.classList.add('lvc-mini'); };
    var panel = el('<section id="lvcPanel" aria-label="Algodín, asistente de datos">' +
      '<header><button type="button" title="Cerrar" aria-label="Cerrar">‹</button>' +
      '<div class="lvc-av"><img src="' + BASE + 'mascota_cara.png" alt=""><i></i></div>' +
      '<div><b>Algodín · Datos LIVES</b><small>En línea</small></div></header>' +
      '<div id="lvcCuerpo"></div>' +
      '<form autocomplete="off"><input type="text" placeholder="Escribe un mensaje" aria-label="Mensaje" maxlength="300">' +
      '<button type="submit" aria-label="Enviar">' + ICO_ENV + '</button></form></section>');
    document.body.appendChild(panel);
    cuerpo = panel.querySelector('#lvcCuerpo'); entrada = panel.querySelector('input'); enviar = panel.querySelector('form button');
    panel.querySelector('header button').onclick = cerrar;
    panel.querySelector('form').onsubmit = function(e){ e.preventDefault(); var v = entrada.value.trim(); if (!v) return; entrada.value = ''; preguntar(v); };
    document.addEventListener('keydown', function(e){ if (e.key === 'Escape' && panel.classList.contains('lvc-abierto')) cerrar(); });
    /* Clientes al día con el catálogo (si falla, quedan los de arriba) */
    leer('publico_ref_clientes?select=prefijo,cliente').then(function(rs){ rs.forEach(function(c){ if (c.prefijo && c.cliente) CLIENTES[String(c.prefijo).toUpperCase()] = String(c.cliente).toUpperCase(); }); }, function(){});
  }

  window.lvChatIniciar = function(sesion){
    var u = String((sesion && sesion.usuario) || '').toLowerCase();
    if (u !== 'ctalepcio') return;   /* prueba: solo Christian */
    USUARIO = u;
    if (document.body) montar(); else document.addEventListener('DOMContentLoaded', montar);
  };
  /* Para pruebas locales */
  window.lvChatPrueba = { responder: responder, filtros: filtros, temas: TEMAS };
  if (window.lvChatPendiente) window.lvChatIniciar(window.lvChatPendiente);
})();
