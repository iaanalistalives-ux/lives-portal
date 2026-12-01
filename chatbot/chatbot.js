/* ============================================================
   Algodón · asistente de datos LIVES (PRUEBA, solo portal antiguo)
   - Solo se activa cuando entra ctalepcio (lo llama entrarAlPortal).
   - Guiado, sin IA: entiende palabras clave y botones de respuesta rápida.
   - Solo LEE lo mismo que ven las herramientas (lectura libre de la base).
   - Opiniones y alertas con reglas fijas, escritas en cada respuesta.
   Fuentes:
     Calidad en planta ......... publico_auditorias (líneas, servicio de inspección, empaque, cliente)
     Auditorías de Sistemas .... encajado_aud_sistemas (taller, acabados, artes; desde el 10/11/2026)
     Liquidación de Corte ...... publico_liqc_lineas
     Inspección Final Costura .. ifc_registros
     OP ........................ ops + las tres anteriores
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

  /* Reglas de alerta (se muestran tal cual en las respuestas) */
  var R = { subePts: 5, subeVeces: 1.3, minN: 10, diasSinDatos: 5, diasPorLiquidar: 30 };

  var TIPOS = { LINEAS: 'Auditoría de líneas', SERVINSP: 'Servicio de inspección',
                EMPAQUE: 'Auditoría de empaque', CLIENTE: 'Auditoría de cliente' };

  /* ---------- utilidades ---------- */
  function hoyStr(){ var d = new Date(); return iso(d); }
  function iso(d){ return d.getFullYear() + '-' + ('0'+(d.getMonth()+1)).slice(-2) + '-' + ('0'+d.getDate()).slice(-2); }
  function sumar(s, n){ var d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); }
  function dias(a, b){ return Math.round((new Date(b+'T12:00:00') - new Date(a+'T12:00:00')) / 864e5); }
  function fc(s){ if(!s) return '—'; var p = String(s).slice(0,10).split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
  function fcc(s){ return fc(s).slice(0,5); }
  function pct(n, d){ return d ? (n / d * 100) : null; }
  function fp(v){ return v == null ? '—' : v.toFixed(1).replace('.', ',') + '%'; }
  function fn(v){ return String(Math.round(v || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
  function norm(s){ return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }

  function leer(ruta){
    var todo = [], paso = 1000;
    function pag(desde){
      return fetch(URL + ruta, { headers: { apikey: KEY, Accept: 'application/json',
                                            Range: desde + '-' + (desde + paso - 1) } })
        .then(function(r){
          if (!r.ok && r.status !== 206) throw new Error('La base respondió ' + r.status);
          return r.json();
        })
        .then(function(filas){
          todo = todo.concat(filas);
          return filas.length === paso ? pag(desde + paso) : todo;
        });
    }
    return pag(0);
  }

  /* Comparación con regla fija: ¿empeoró? */
  function juicio(actual, previo, nAct, nPrev, menosEsMejor){
    if (actual == null || previo == null || nAct < R.minN || nPrev < R.minN)
      return { txt: 'Muy pocos registros para opinar.', alerta: false, clase: 'neu' };
    var dif = actual - previo;
    var peor = menosEsMejor ? dif : -dif;
    var veces = menosEsMejor ? (previo ? actual / previo : 99) : (actual ? previo / actual : 99);
    if (peor >= R.subePts && veces >= R.subeVeces)
      return { txt: 'Empeoró: ' + fp(Math.abs(dif)).replace('%', '') + ' puntos peor que antes.', alerta: true, clase: 'mal' };
    if (peor >= R.subePts)
      return { txt: 'Subió ' + fp(Math.abs(dif)).replace('%', '') + ' puntos: a vigilar.', alerta: false, clase: 'vig' };
    if (peor <= -R.subePts) return { txt: 'Mejoró: ' + fp(Math.abs(dif)).replace('%', '') + ' puntos mejor que antes.', alerta: false, clase: 'bien' };
    return { txt: 'Estable frente al período anterior.', alerta: false, clase: 'neu' };
  }

  function tabla(cab, filas){
    return '<table class="lvc-t"><thead><tr>' + cab.map(function(c){ return '<th>' + c + '</th>'; }).join('') +
      '</tr></thead><tbody>' + filas.map(function(f){
        return '<tr>' + f.map(function(c){ return '<td>' + c + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table>';
  }
  function chip(j){ return '<span class="lvc-j lvc-' + j.clase + '">' + j.txt + '</span>'; }
  function regla(t){ return '<div class="lvc-regla">' + t + '</div>'; }

  /* ============================================================
     A. Calidad en planta
     ============================================================ */
  function calidadPlanta(){
    var hoy = hoyStr(), ini = sumar(hoy, -34), corte = sumar(hoy, -6);
    return leer('publico_auditorias?select=tipo_auditoria,fecha,resultado,linea&fecha=gte.' + ini)
      .then(function(rows){
        rows = rows.filter(function(r){ return TIPOS[r.tipo_auditoria] && (r.resultado === 'APROBADO' || r.resultado === 'RECHAZADO'); });
        var ult = rows.reduce(function(m, r){ return r.fecha > m ? r.fecha : m; }, '');
        var res = { alertas: [], filas: [], ult: ult, lineas: {} };
        Object.keys(TIPOS).forEach(function(t){
          var a = { n: 0, r: 0 }, p = { n: 0, r: 0 };
          rows.forEach(function(x){
            if (x.tipo_auditoria !== t) return;
            var o = x.fecha >= corte ? a : p;
            o.n++; if (x.resultado === 'RECHAZADO') o.r++;
            if (t === 'LINEAS' && x.fecha >= corte && x.linea){
              var l = res.lineas[x.linea] || (res.lineas[x.linea] = { n: 0, r: 0 });
              l.n++; if (x.resultado === 'RECHAZADO') l.r++;
            }
          });
          if (!a.n && !p.n) return;
          var pa = pct(a.r, a.n), pp = pct(p.r, p.n);
          var j = a.n ? juicio(pa, pp, a.n, p.n, true) : { txt: 'Sin auditorías en 7 días.', alerta: false, clase: 'neu' };
          res.filas.push([TIPOS[t], a.n ? a.r + ' de ' + a.n : '—', fp(pa), fp(pp), chip(j)]);
          if (j.alerta) res.alertas.push(TIPOS[t] + ': el rechazo subió a ' + fp(pa) + ' (' + a.r + ' de ' + a.n + ' auditorías) en los últimos 7 días, frente a ' + fp(pp) + ' en las 4 semanas anteriores.');
        });
        if (ult && dias(ult, hoy) > R.diasSinDatos)
          res.alertas.push('Calidad en planta: no hay auditorías registradas desde el ' + fc(ult) + ' (hace ' + dias(ult, hoy) + ' días).');
        res.html = '<b>Calidad en planta</b> · últimos 7 días (' + fcc(corte) + ' al ' + fcc(hoy) + ') frente a las 4 semanas anteriores.' +
          tabla(['Auditoría', 'Rechazadas', '% rechazo 7 d', '% antes', 'Opinión'], res.filas);
        var top = Object.keys(res.lineas).map(function(k){ return [k, res.lineas[k]]; })
          .filter(function(x){ return x[1].r > 0; })
          .sort(function(a, b){ return b[1].r - a[1].r || b[1].n - a[1].n; }).slice(0, 3);
        if (top.length) res.html += '<div class="lvc-sub">Líneas con más rechazos en la auditoría de líneas (7 días): ' +
          top.map(function(x){ return '<b>' + esc(x[0]) + '</b> ' + x[1].r + ' de ' + x[1].n; }).join(' · ') + '</div>';
        res.html += regla('% rechazo = auditorías rechazadas ÷ auditorías (por número de auditorías, no por prendas). Último registro: ' + fc(ult) + '. La Auditoría Final se registra en el aplicativo de Sistemas desde el 10/11/2026: está en «Auditorías de Sistemas».');
        return res;
      });
  }

  /* ============================================================
     B. Auditorías de Sistemas
     ============================================================ */
  function auditoriasSistemas(){
    var hoy = hoyStr(), ini = sumar(hoy, -27), corte = sumar(hoy, -6), corte14 = sumar(hoy, -13);
    return leer('encajado_aud_sistemas?select=id_sistemas,proceso,fecha,estado,taller&fecha=gte.' + ini)
      .then(function(rows){
        var vistos = {};
        rows = rows.filter(function(r){
          var k = r.id_sistemas + '|' + r.proceso;
          if (vistos[k]) return false; vistos[k] = 1;
          return r.estado === 'Aprobado' || r.estado === 'Rechazado';
        });
        var ult = rows.reduce(function(m, r){ return r.fecha > m ? r.fecha : m; }, '');
        var res = { alertas: [], filas: [], ult: ult };
        var procs = {};
        rows.forEach(function(r){ procs[r.proceso] = 1; });
        Object.keys(procs).sort().forEach(function(pr){
          var a = { n: 0, r: 0 }, p = { n: 0, r: 0 };
          rows.forEach(function(x){
            if (x.proceso !== pr) return;
            var o = x.fecha >= corte ? a : p; o.n++; if (x.estado === 'Rechazado') o.r++;
          });
          var pa = pct(a.r, a.n), pp = pct(p.r, p.n), j = juicio(pa, pp, a.n, p.n, true);
          res.filas.push([esc(pr), a.r + ' de ' + a.n, fp(pa), fp(pp), chip(j)]);
          if (j.alerta) res.alertas.push('Sistemas · ' + pr + ': el rechazo subió a ' + fp(pa) + ' (' + a.r + ' de ' + a.n + ') en los últimos 7 días, frente a ' + fp(pp) + ' en las 3 semanas anteriores.');
        });
        var tal = {};
        rows.forEach(function(x){
          if (x.fecha < corte14 || !x.taller) return;
          var t = tal[x.taller] || (tal[x.taller] = { n: 0, r: 0 }); t.n++; if (x.estado === 'Rechazado') t.r++;
        });
        var top = Object.keys(tal).map(function(k){ return [k, tal[k]]; }).filter(function(x){ return x[1].r > 0; })
          .sort(function(a, b){ return b[1].r - a[1].r || pct(b[1].r, b[1].n) - pct(a[1].r, a[1].n); }).slice(0, 5);
        top.forEach(function(x){
          if (x[1].n >= 5 && pct(x[1].r, x[1].n) >= 30)
            res.alertas.push('Taller ' + x[0] + ': ' + x[1].r + ' rechazos de ' + x[1].n + ' auditorías (' + fp(pct(x[1].r, x[1].n)) + ') en los últimos 14 días.');
        });
        if (ult && dias(ult, hoy) > R.diasSinDatos)
          res.alertas.push('Auditorías de Sistemas: la última cargada es del ' + fc(ult) + '. Deja el Excel «Buscar auditorías» en Descargas y di «actualiza reportes».');
        res.html = '<b>Auditorías de Sistemas</b> · últimos 7 días (' + fcc(corte) + ' al ' + fcc(hoy) + ') frente a las 3 semanas anteriores.' +
          tabla(['Proceso', 'Rechazadas', '% rechazo 7 d', '% antes', 'Opinión'], res.filas) +
          (top.length ? '<div class="lvc-sub">Talleres con más rechazos (14 días): ' + top.map(function(x){
            return '<b>' + esc(x[0]) + '</b> ' + x[1].r + ' de ' + x[1].n; }).join(' · ') + '</div>' : '') +
          regla('% rechazo = auditorías rechazadas ÷ auditorías. Datos del aplicativo de Sistemas tal como se cargaron; la última es del ' + fc(ult) + '. Alerta por taller: 5 auditorías o más y 30% o más rechazadas en 14 días.');
        return res;
      });
  }

  /* ============================================================
     C. Liquidación de Corte
     ============================================================ */
  function lunes(s){ var d = new Date(s + 'T12:00:00'); var w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w); return iso(d); }
  function liquidacion(){
    var hoy = hoyStr(), anio = hoy.slice(0, 4);
    return leer('publico_liqc_lineas?select=fecha,oc,op,grupo,liquidada,cortadas,habilitadas&cuenta=is.true&fecha=gte.' + anio + '-01-01')
      .then(function(rows){
        var res = { alertas: [] };
        var liq = rows.filter(function(r){ return r.liquidada; });
        var pend = rows.filter(function(r){ return !r.liquidada; });
        var viejas = pend.filter(function(r){ return dias(r.fecha, hoy) > R.diasPorLiquidar; })
          .sort(function(a, b){ return a.fecha < b.fecha ? -1 : 1; });
        /* Merma de corte = cortadas − habilitadas, en prendas, solo telas liquidadas.
           Se usan semanas completas: las 4 últimas frente a las 8 anteriores. */
        var lunesHoy = lunes(hoy), c4 = sumar(lunesHoy, -28), c12 = sumar(lunesHoy, -84);
        var a = { c: 0, m: 0, n: 0 }, p = { c: 0, m: 0, n: 0 };
        liq.forEach(function(r){
          if (r.fecha >= lunesHoy || r.fecha < c12 || !(r.cortadas > 0)) return;
          var o = r.fecha >= c4 ? a : p;
          o.c += r.cortadas; o.m += (r.cortadas - (r.habilitadas || 0)); o.n++;
        });
        var ma = pct(a.m, a.c), mp = pct(p.m, p.c);
        var j = { txt: 'Muy pocos registros para opinar.', clase: 'neu', alerta: false };
        if (a.n >= R.minN && p.n >= R.minN){
          if (ma >= mp * R.subeVeces && ma - mp >= 0.5) j = { txt: 'Subió la merma de corte.', clase: 'mal', alerta: true };
          else if (ma <= mp / R.subeVeces) j = { txt: 'Bajó la merma de corte.', clase: 'bien', alerta: false };
          else j = { txt: 'Merma estable.', clase: 'neu', alerta: false };
        }
        if (j.alerta) res.alertas.push('Liquidación de Corte: la merma de corte subió a ' + fp(ma) + ' (' + fn(a.m) + ' de ' + fn(a.c) + ' prendas cortadas) en las 4 últimas semanas completas, frente a ' + fp(mp) + ' en las 8 anteriores.');
        if (viejas.length) res.alertas.push('Liquidación de Corte: ' + viejas.length + ' telas de ' + anio + ' siguen por liquidar con más de ' + R.diasPorLiquidar + ' días (la más antigua: OC ' + viejas[0].oc + ', OP ' + viejas[0].op + ', del ' + fc(viejas[0].fecha) + ').');
        var pl = pct(liq.length, rows.length);
        res.html = '<b>Liquidación de Corte ' + anio + '</b>' +
          '<div class="lvc-kpis"><div><span>' + fp(pl) + '</span>liquidado</div><div><span>' + fn(liq.length) + '</span>liquidadas</div><div><span>' + fn(pend.length) + '</span>por liquidar</div></div>' +
          tabla(['Merma de corte', '4 últimas sem.', '8 sem. antes', 'Opinión'],
                [['% de prendas cortadas', fp(ma), fp(mp), chip(j)]]) +
          (viejas.length ? '<div class="lvc-sub">Por liquidar con más de ' + R.diasPorLiquidar + ' días: <b>' + viejas.length + '</b>. Las más antiguas: ' +
            viejas.slice(0, 3).map(function(r){ return 'OC ' + esc(r.oc) + ' (OP ' + esc(r.op) + ', ' + esc(r.grupo || 'sin grupo') + ', ' + fcc(r.fecha) + ')'; }).join(' · ') + '</div>' : '') +
          regla('% liquidado = telas liquidadas ÷ telas que cuentan, como en la pantalla de Liquidación de Corte. Merma de corte = cortadas − habilitadas (en prendas), solo telas liquidadas, por fecha de la orden de corte; semanas de lunes a domingo, sin la semana en curso.');
        return res;
      });
  }

  /* ============================================================
     D. Inspección Final de Costura
     ============================================================ */
  function inspeccionFinal(){
    var hoy = hoyStr();
    return leer('ifc_registros?select=fecha,carga,primeras&anulado=is.false&fecha=gte.' + sumar(hoy, -90))
      .then(function(rows){
        var res = { alertas: [] };
        var ult = rows.reduce(function(m, r){ return r.fecha > m ? r.fecha : m; }, '');
        if (!ult){ res.html = '<b>Inspección Final de Costura</b><br>No hay registros en los últimos 90 días.'; res.alertas.push('Inspección Final de Costura: sin registros en los últimos 90 días.'); return res; }
        var c4 = sumar(ult, -27), c8 = sumar(ult, -55);
        var a = { c: 0, p: 0, n: 0 }, p = { c: 0, p: 0, n: 0 };
        rows.forEach(function(r){
          if (!(r.carga > 0) || r.fecha < c8) return;
          var o = r.fecha >= c4 ? a : p; o.c += r.carga; o.p += (r.primeras || 0); o.n++;
        });
        var pa = pct(a.p, a.c), pp = pct(p.p, p.c), j = juicio(pa, pp, a.n, p.n, false);
        if (j.alerta) res.alertas.push('Inspección Final de Costura: las primeras bajaron a ' + fp(pa) + ' en las 4 últimas semanas con datos, frente a ' + fp(pp) + ' en las 4 anteriores.');
        var sin = dias(ult, hoy);
        if (sin > R.diasSinDatos) res.alertas.push('Inspección Final de Costura: sin registros desde el ' + fc(ult) + ' (hace ' + sin + ' días). Si la inspección ya se registra en otro sistema, ignora esta alerta.');
        res.html = '<b>Inspección Final de Costura</b> · 4 semanas hasta el último registro (' + fc(ult) + ') frente a las 4 anteriores.' +
          tabla(['Indicador', '4 últimas', '4 antes', 'Opinión'], [['% primeras', fp(pa), fp(pp), chip(j)], ['Prendas inspeccionadas', fn(a.c), fn(p.c), '']]) +
          regla('% primeras = primeras ÷ carga. Cálculo simple: no separa las prendas de servicio, así que puede diferir unas décimas del tablero de la herramienta.');
        return res;
      });
  }

  /* ============================================================
     E. Una OP
     ============================================================ */
  function consultarOP(op){
    var e = encodeURIComponent(op);
    return Promise.all([
      leer('ops?select=grupo,estilo,e_cliente,color,po,desc_tela,destino,pedido,fecha_creacion&op=eq.' + e),
      leer('publico_auditorias?select=tipo_auditoria,fecha,resultado&op=eq.' + e),
      leer('encajado_aud_sistemas?select=id_sistemas,proceso,fecha,estado,taller&op=eq.' + e),
      leer('publico_liqc_lineas?select=oc,fecha,cortadas,habilitadas,liquidada,cuenta&op=eq.' + e)
    ]).then(function(r){
      var ops = r[0], aud = r[1].filter(function(x){ return x.resultado === 'APROBADO' || x.resultado === 'RECHAZADO'; }),
          sis = r[2], liq = r[3];
      if (!ops.length && !aud.length && !sis.length && !liq.length)
        return { html: 'No encuentro la OP <b>' + esc(op) + '</b> en la base de OPs ni en las herramientas. Revisa el número.' };
      var h = '<b>OP ' + esc(op) + '</b>';
      var op1 = ops[0];
      if (op1){
        var colores = {}, pos = {}, ped = 0;
        ops.forEach(function(x){ if (x.color) colores[x.color] = 1; if (x.po) pos[x.po] = 1; ped += Number(x.pedido) || 0; });
        h += '<div class="lvc-sub">' + esc(op1.e_cliente || '') + ' · grupo <b>' + esc(op1.grupo || '—') + '</b> · estilo ' + esc(op1.estilo || '—') +
          '<br>' + Object.keys(colores).length + ' color(es), ' + Object.keys(pos).length + ' PO · pedido ' + fn(ped) + ' prendas · ' + esc(op1.desc_tela || '') +
          (op1.fecha_creacion ? ' · creada el ' + fc(op1.fecha_creacion) : '') + '</div>';
      } else h += '<div class="lvc-sub">No está en la base de OPs (puede ser anterior a la carga).</div>';
      var op_ = [];
      /* Calidad */
      var todos = aud.map(function(x){ return { f: x.fecha, q: TIPOS[x.tipo_auditoria] || x.tipo_auditoria, r: x.resultado === 'RECHAZADO' }; })
        .concat(sis.map(function(x){ return { f: x.fecha, q: x.proceso + (x.taller ? ' · ' + x.taller : ''), r: x.estado === 'Rechazado' }; }))
        .sort(function(a, b){ return a.f < b.f ? 1 : -1; });
      if (todos.length){
        var rech = todos.filter(function(x){ return x.r; }).length;
        h += tabla(['Fecha', 'Auditoría', 'Resultado'], todos.slice(0, 6).map(function(x){
          return [fcc(x.f), esc(x.q), x.r ? '<span class="lvc-j lvc-mal">Rechazada</span>' : '<span class="lvc-j lvc-bien">Aprobada</span>']; }));
        if (todos.length > 6) h += '<div class="lvc-regla">Se muestran las 6 más recientes de ' + todos.length + '.</div>';
        op_.push(rech ? 'Tuvo ' + rech + ' rechazo(s) en ' + todos.length + ' auditorías; la última quedó ' + (todos[0].r ? '<b>rechazada</b>' : 'aprobada') + ' el ' + fc(todos[0].f) + '.'
                      : 'Todas sus ' + todos.length + ' auditorías están aprobadas.');
      } else op_.push('Todavía no tiene auditorías registradas.');
      /* Corte */
      var lc = liq.filter(function(x){ return x.cuenta; });
      if (lc.length){
        var cort = 0, hab = 0, nl = 0;
        lc.forEach(function(x){ cort += x.cortadas || 0; hab += x.habilitadas || 0; if (x.liquidada) nl++; });
        op_.push('Corte: ' + nl + ' de ' + lc.length + ' telas liquidadas; ' + fn(cort) + ' prendas cortadas y ' + fn(hab) + ' habilitadas (merma de corte ' + fn(cort - hab) + ', ' + fp(pct(cort - hab, cort)) + ').');
      }
      h += '<div class="lvc-sub">' + op_.join('<br>') + '</div>';
      return { html: h };
    });
  }

  /* ============================================================
     F. Alertas: corre todo y junta lo anormal
     ============================================================ */
  function alertas(){
    var fuentes = [['Calidad en planta', calidadPlanta], ['Auditorías de Sistemas', auditoriasSistemas],
                   ['Liquidación de Corte', liquidacion], ['Inspección Final de Costura', inspeccionFinal]];
    return Promise.all(fuentes.map(function(f){
      return f[1]().then(function(r){ return r; }, function(){ return { alertas: [], fallo: f[0] }; });
    })).then(function(rs){
      var al = [], fallos = [];
      rs.forEach(function(r){ al = al.concat(r.alertas || []); if (r.fallo) fallos.push(r.fallo); });
      var h = al.length
        ? '<b>Encontré ' + al.length + ' cosa' + (al.length > 1 ? 's' : '') + ' que conviene mirar:</b><ul class="lvc-al">' + al.map(function(a){ return '<li>' + esc(a) + '</li>'; }).join('') + '</ul>'
        : '<b>Todo en orden.</b> No encontré anomalías con las reglas de abajo.';
      if (fallos.length) h += '<div class="lvc-sub">No pude leer: ' + fallos.join(', ') + '.</div>';
      h += regla('Reviso: calidad en planta, auditorías de Sistemas, liquidación de corte e inspección final de costura. ' +
        'Es alerta si un % empeora ' + R.subePts + ' puntos o más y además 1,3 veces o más frente a su propio período anterior (con ' + R.minN + ' registros o más en cada período), ' +
        'si una fuente no tiene registros hace más de ' + R.diasSinDatos + ' días, o si hay telas por liquidar con más de ' + R.diasPorLiquidar + ' días. No uso metas: comparo cada cifra con su propia historia.');
      return { html: h };
    });
  }

  /* ============================================================
     Entender lo escrito
     ============================================================ */
  var CHIPS = [['🚨 Alertas', 'alertas'], ['Calidad en planta', 'calidad en planta'], ['Auditorías de Sistemas', 'auditorias de sistemas'],
               ['Liquidación de corte', 'liquidacion de corte'], ['Inspección final', 'inspeccion final'], ['Buscar una OP', '__op']];

  function responder(txt){
    var t = norm(txt);
    var num = t.match(/\b(\d{4,6})\b/);
    if (/^(hola|buen|hey|que tal)/.test(t) && !num) return Promise.resolve({ html: saludo(), chips: true });
    if (/ayuda|que puedes|que sabes|como funciona|menu/.test(t)) return Promise.resolve({ html: ayuda(), chips: true });
    if (num) return consultarOP(num[1]);
    if (/alerta|anomal|problema|raro|revisa todo|resumen|como vamos|como estamos/.test(t)) return alertas();
    if (/liquid|merma|corte/.test(t)) return liquidacion();
    if (/sistema|taller|acabado|artes/.test(t)) return auditoriasSistemas();
    if (/inspeccion final|ifc|primeras|inspectora/.test(t)) return inspeccionFinal();
    if (/planta|linea|servicio|servinsp|empaque|cliente|calidad|rechaz|auditor/.test(t)) return calidadPlanta();
    if (/\bop\b/.test(t)) return Promise.resolve({ html: 'Escríbeme el número de la OP, por ejemplo <b>OP 21500</b>.' });
    return Promise.resolve({ html: 'No entendí eso todavía. Soy una prueba guiada: puedo darte resultados de estas herramientas, opinar y avisarte si veo algo raro.', chips: true });
  }

  function saludo(){
    var n = (window.SESION && (SESION.nombre || SESION.usuario)) || '';
    return '¡Hola' + (n ? ', ' + esc(String(n).split(' ')[0]) : '') + '! Soy <b>Algodón</b>, tu asistente de datos LIVES. ¿Qué quieres revisar?';
  }
  function ayuda(){
    return 'Puedo responder sobre:<ul class="lvc-al">' +
      '<li><b>Alertas</b>: reviso todo y te digo qué está fuera de lo normal.</li>' +
      '<li><b>Calidad en planta</b>: rechazo en auditoría de líneas, servicio de inspección, empaque y cliente.</li>' +
      '<li><b>Auditorías de Sistemas</b>: rechazo por proceso y talleres con más rechazos.</li>' +
      '<li><b>Liquidación de corte</b>: % liquidado, merma de corte y lo que lleva tiempo por liquidar.</li>' +
      '<li><b>Inspección final</b>: % primeras de costura.</li>' +
      '<li><b>Una OP</b>: escribe su número (ej. «21500») y te doy su ficha, auditorías y corte.</li></ul>' +
      'Solo leo lo que muestran las herramientas; no cambio nada.';
  }

  /* ============================================================
     Pantalla
     ============================================================ */
  var CSS = '' +
  '#lvcLanz{position:fixed;right:18px;bottom:18px;z-index:9990;display:flex;align-items:flex-end;gap:0;font-family:inherit}' +
  '#lvcLanz .lvc-masc{position:absolute;right:30px;bottom:52px;width:112px;cursor:pointer;animation:lvcFlota 3.2s ease-in-out infinite;filter:drop-shadow(0 6px 10px rgba(0,0,0,.15))}' +
  '#lvcLanz .lvc-x{position:absolute;right:150px;bottom:150px;width:30px;height:30px;border-radius:50%;border:0;background:#fff;box-shadow:0 2px 8px rgba(0,0,0,.18);color:#24433C;font-size:15px;cursor:pointer}' +
  '#lvcLanz .lvc-globo{display:flex;align-items:center;gap:14px;background:#fff;border-radius:18px;padding:12px 12px 12px 18px;box-shadow:0 6px 24px rgba(0,0,0,.14);cursor:pointer;margin-top:90px}' +
  '#lvcLanz .lvc-globo b{display:block;color:#0F7A5A;font-size:15px}#lvcLanz .lvc-globo small{color:#4B5563;font-size:13px}' +
  '#lvcLanz .lvc-btn{width:46px;height:46px;border-radius:50%;background:#0F7A5A;display:flex;align-items:center;justify-content:center;flex:none}' +
  '#lvcLanz.lvc-mini .lvc-globo>div,#lvcLanz.lvc-mini .lvc-x{display:none}#lvcLanz.lvc-mini .lvc-globo{padding:8px;border-radius:50%}#lvcLanz.lvc-mini .lvc-masc{width:72px;right:2px;bottom:58px}' +
  '@keyframes lvcFlota{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}' +
  '#lvcPanel{position:fixed;right:18px;bottom:18px;width:390px;height:min(620px,calc(100vh - 36px));z-index:9991;background:#fff;border-radius:22px;box-shadow:0 12px 40px rgba(0,0,0,.22);display:none;flex-direction:column;overflow:hidden;font-family:inherit;color:#1F2937}' +
  '#lvcPanel.lvc-abierto{display:flex;animation:lvcSube .18s ease-out}@keyframes lvcSube{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}' +
  '#lvcPanel header{display:flex;align-items:center;gap:12px;padding:14px 16px;border-bottom:1px solid #E5ECE9;background:#fff}' +
  '#lvcPanel header button{width:34px;height:34px;border-radius:50%;border:0;background:#F1F5F3;color:#0F7A5A;font-size:20px;cursor:pointer;line-height:1}' +
  '#lvcPanel .lvc-av{position:relative;width:42px;height:42px}#lvcPanel .lvc-av img{width:42px;height:42px;object-fit:contain}' +
  '#lvcPanel .lvc-av i{position:absolute;right:0;bottom:2px;width:11px;height:11px;border-radius:50%;background:#22C55E;border:2px solid #fff}' +
  '#lvcPanel header b{display:block;font-size:17px;color:#0A1C19}#lvcPanel header small{color:#16A34A;font-size:12px}' +
  '#lvcCuerpo{flex:1;overflow-y:auto;padding:14px;background:#EEF3F1;display:flex;flex-direction:column;gap:10px}' +
  '.lvc-m{max-width:92%;padding:10px 12px;border-radius:14px;font-size:13.5px;line-height:1.45;box-shadow:0 1px 2px rgba(0,0,0,.06)}' +
  '.lvc-bot{background:#fff;align-self:flex-start;border-top-left-radius:4px}.lvc-yo{background:#0F7A5A;color:#fff;align-self:flex-end;border-top-right-radius:4px}' +
  '.lvc-aviso{align-self:stretch;background:#DCE7E3;color:#24433C;font-size:11.5px;font-weight:600;text-transform:uppercase;letter-spacing:.3px;border-radius:10px;padding:8px 12px;text-align:center}' +
  '.lvc-t{width:100%;border-collapse:collapse;margin:8px 0 4px;font-size:12px}.lvc-t th{text-align:left;color:#4B5563;font-weight:600;border-bottom:1px solid #E5ECE9;padding:4px 4px}' +
  '.lvc-t td{padding:5px 4px;border-bottom:1px solid #F1F5F3;vertical-align:top}' +
  '.lvc-j{display:inline-block;font-size:11px;padding:2px 7px;border-radius:10px;font-weight:600}.lvc-mal{background:#FDE8E8;color:#B42318}.lvc-bien{background:#E3F4EC;color:#0F7A5A}.lvc-neu{background:#F1F5F3;color:#4B5563}.lvc-vig{background:#FEF3C7;color:#92400E}' +
  '.lvc-sub{margin-top:6px;font-size:12.5px}.lvc-regla{margin-top:8px;font-size:11px;color:#6B7280;border-top:1px dashed #E5ECE9;padding-top:6px}' +
  '.lvc-al{margin:6px 0 0;padding-left:18px}.lvc-al li{margin-bottom:5px}' +
  '.lvc-kpis{display:flex;gap:8px;margin:8px 0}.lvc-kpis div{flex:1;background:#F4F8F6;border-radius:10px;padding:6px 8px;font-size:11px;color:#4B5563}.lvc-kpis span{display:block;font-size:17px;font-weight:700;color:#0A1C19}' +
  '.lvc-chips{display:flex;flex-wrap:wrap;gap:6px;align-self:flex-start}.lvc-chips button{border:1px solid #0F7A5A;background:#fff;color:#0F7A5A;border-radius:16px;padding:6px 11px;font-size:12.5px;cursor:pointer;font-family:inherit}' +
  '.lvc-chips button:hover{background:#0F7A5A;color:#fff}' +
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
  function chips(){
    var d = document.createElement('div'); d.className = 'lvc-chips';
    CHIPS.forEach(function(c){
      var b = document.createElement('button'); b.type = 'button'; b.textContent = c[0];
      b.onclick = function(){
        if (c[1] === '__op'){ entrada.value = 'OP '; entrada.focus(); return; }
        preguntar(c[0], c[1]);
      };
      d.appendChild(b);
    });
    cuerpo.appendChild(d); bajar();
  }

  function preguntar(visible, texto){
    if (ocupado) return;
    burbuja(esc(visible), 'yo');
    ocupado = true; enviar.disabled = true;
    var esp = el('<div class="lvc-m lvc-bot lvc-esc"><i></i><i></i><i></i></div>'); cuerpo.appendChild(esp); bajar();
    responder(texto || visible).then(function(r){
      esp.remove(); burbuja(r.html); if (r.chips) chips();
    }, function(e){
      esp.remove(); burbuja('No pude leer los datos ahora (' + esc(e && e.message || 'sin conexión') + '). Inténtalo de nuevo en un momento.');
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
      '<img class="lvc-masc" src="' + BASE + 'mascota.png" alt="Algodón, asistente LIVES">' +
      '<button class="lvc-x" type="button" title="Achicar" aria-label="Achicar">✕</button>' +
      '<div class="lvc-globo" role="button" tabindex="0"><div><b>¡Hola! soy Algodón</b><small>¿En qué te puedo ayudar?</small></div><span class="lvc-btn">' + ICO_CHAT + '</span></div>' +
      '</div>');
    document.body.appendChild(lanz);
    lanz.querySelector('.lvc-masc').onclick = abrir;
    lanz.querySelector('.lvc-globo').onclick = abrir;
    lanz.querySelector('.lvc-x').onclick = function(e){ e.stopPropagation(); lanz.classList.add('lvc-mini'); };

    var panel = el('<section id="lvcPanel" aria-label="Algodón, asistente de datos">' +
      '<header><button type="button" title="Cerrar" aria-label="Cerrar">‹</button>' +
      '<div class="lvc-av"><img src="' + BASE + 'mascota_cara.png" alt=""><i></i></div>' +
      '<div><b>Algodón · Datos LIVES</b><small>En línea</small></div></header>' +
      '<div id="lvcCuerpo"></div>' +
      '<form autocomplete="off"><input type="text" placeholder="Escribe un mensaje" aria-label="Mensaje">' +
      '<button type="submit" aria-label="Enviar">' + ICO_ENV + '</button></form></section>');
    document.body.appendChild(panel);
    cuerpo = panel.querySelector('#lvcCuerpo'); entrada = panel.querySelector('input'); enviar = panel.querySelector('form button');
    panel.querySelector('header button').onclick = cerrar;
    panel.querySelector('form').onsubmit = function(e){
      e.preventDefault(); var v = entrada.value.trim(); if (!v) return; entrada.value = ''; preguntar(v);
    };
    document.addEventListener('keydown', function(e){ if (e.key === 'Escape' && panel.classList.contains('lvc-abierto')) cerrar(); });
  }

  window.lvChatIniciar = function(sesion){
    var u = String((sesion && sesion.usuario) || '').toLowerCase();
    if (u !== 'ctalepcio') return;   /* prueba: solo Christian */
    if (document.body) montar(); else document.addEventListener('DOMContentLoaded', montar);
  };
  /* Para pruebas locales sin sesión */
  window.lvChatPrueba = { responder: responder, montar: montar };
  /* Si el portal entró antes de que cargara este archivo */
  if (window.lvChatPendiente) window.lvChatIniciar(window.lvChatPendiente);
})();
