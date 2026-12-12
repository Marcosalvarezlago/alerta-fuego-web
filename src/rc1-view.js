import { perfilRc1 } from './rc1-profile.js?v=fua-3';

const numero = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });

export function formatearTiempoDetalle(minutos) {
  if (!Number.isFinite(minutos) || minutos < 0) return 'sin dato';
  return minutos > 0 && minutos < 0.01 ? '<0,01 min' : numero.format(minutos) + ' min';
}

// Una sola ETA: el viento horario cambia cuando el cálculo alcanza cada tramo.
export function pintarResultadoRc1(r, { Core, TEXTO_CUADRANTE, PROTOCOLOS, formatearMetros,
  contenedor = document.getElementById('resultado') }) {
  const esc = Core.escaparHtml;
  const resultado = r.scenarios[0];
  const exposicion = resultado.exposure?.cuadrante ?? resultado.exposure;
  const area = TEXTO_CUADRANTE[exposicion] || {
    clase: 'alerta', etiqueta: 'Orientación no disponible',
    titulo: 'Sin dirección de viento', desc: 'La ETA conserva una hipótesis de viento en los detalles técnicos.'
  };
  const temporal = Core.clasificarEscenario(resultado.eta_min);
  const clave = resultado.status === 'provisional' && temporal === 'vigilancia_preventiva' ?
    'provisional' : temporal;
  const protocolo = PROTOCOLOS[clave];
  const sv = r.source_versions ?? {};
  const combustibleManual = sv.fuel_mode === 'manual' ||
    sv.fuel_source === 'combustible manual homogéneo';
  const pendienteManual = sv.slope_mode === 'manual';
  const vientoManual = sv.wind_mode === 'manual';
  const descripcionExposicion = vientoManual ?
    'La orientación usa la dirección manual, aplicada de forma constante al recorrido.' : area.desc;
  const cuenta = flag => resultado.rows.filter(row => row.nodata_flags?.[flag]).length;
  const combustibleSinDato = cuenta('fuel');
  const pendienteSinDato = cuenta('elevation');
  const vientoSinDato = cuenta('wind');
  const noTipificado = resultado.rows.filter(row => row.fallback === 'untyped_v0_8').length;
  const crucesInciertos = resultado.rows.filter(row => row.gap_flag).length;
  const fuentes = [];
  if (!combustibleManual) fuentes.push('<a href="https://sigpac-hubcloud.es/" target="_blank" rel="noopener noreferrer">SIGPAC/FEGA</a>');
  if (sv.mfe_count > 0) fuentes.push('<a href="https://www.miteco.gob.es/" target="_blank" rel="noopener noreferrer">MITECO</a>');
  if (r.profile_source?.startsWith('IGN')) fuentes.push('<a href="https://www.ign.es/" target="_blank" rel="noopener noreferrer">IGN</a>');
  if (r.profile_source?.includes('Open-Meteo') || sv.wind_source?.startsWith('Open-Meteo')) {
    fuentes.push('<a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>');
  }
  const origen = (titulo, modo, descripcion) =>
    `<div><b>${titulo}:</b> ${modo === 'manual' ? '<span class="origen-manual">Manual</span> ' : ''}${esc(descripcion)}</div>`;
  const fuentesUsadas =
    origen('Combustible', combustibleManual ? 'manual' : 'auto',
      combustibleManual ? 'una clase para todo el corredor' :
        (sv.fuel_source || 'SIGPAC FEGA') +
        (sv.mfe_count > 0 ? ' + MFE25 local' : '; MFE25 no disponible en esta ejecución')) +
    origen('Pendiente', pendienteManual ? 'manual' : 'auto',
      r.profile_source || 'fuente no disponible') +
    origen('Viento', vientoManual ? 'manual' : 'auto',
      sv.wind_source || 'fuente no disponible');
  const cantidadTramos = n => n + (n === 1 ? ' tramo' : ' tramos');
  const suposiciones = [];
  if (combustibleSinDato) suposiciones.push(`${cantidadTramos(combustibleSinDato)} sin clase de combustible: V0 = 8 m/min para el cálculo.`);
  if (noTipificado) suposiciones.push(`${cantidadTramos(noTipificado)} con combustible positivo no tipificado: V0 = 8 m/min.`);
  if (pendienteSinDato) suposiciones.push(`${cantidadTramos(pendienteSinDato)} con elevación incompleta: FP = 2.`);
  if (vientoSinDato) suposiciones.push(`${cantidadTramos(vientoSinDato)} atravesados en horas sin pronóstico: FV = 3.`);
  if (crucesInciertos) suposiciones.push(`${cantidadTramos(crucesInciertos)} de cruce incierto SIGPAC: V0 = 8 m/min.`);
  const notaDiscontinuidad = crucesInciertos ?
    '<p>El tiempo de esos cruces es positivo y usa la pendiente y el viento de cada hora. No es un tiempo de cruce medido ni demuestra que una barrera detenga o deje pasar el incendio; no modeliza pavesas.</p>' : '';
  const errores = [
    sv.elevation_error && 'Perfil: ' + sv.elevation_error,
    sv.wind_error && 'Viento: ' + sv.wind_error,
    sv.usos_error && 'Usos SIGPAC: ' + sv.usos_error,
    sv.source_error && 'Cartografía SIGPAC: ' + sv.source_error
  ].filter(Boolean);
  const aviso = suposiciones.length ?
    `<p><b>Hipótesis provisionales.</b> ${esc(suposiciones.join(' '))} Son los factores más rápidos de la tabla VPIF actual. Acortan la ETA calculada, pero no garantizan un tiempo real de llegada.</p>` :
    '<p>Sin sustituciones por datos ausentes en este cálculo. El modelo VPIF sigue siendo experimental.</p>';
  const horaLocal = hora => {
    const fecha = new Date(hora + 'Z');
    return Number.isFinite(fecha.getTime()) ?
      new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' }).format(fecha) : '—';
  };
  const filas = resultado.rows.map((row, i) => {
    const periodos = row.wind_periods ?? [];
    const viento = periodos.length ?
      periodos.map(p => {
        const velocidades = p.wind_points?.map(x => x.velocidadKmh)
          .filter(Number.isFinite) ?? [];
        const dato = velocidades.length ?
          numero.format(Math.max(...velocidades)) + ' km/h' :
          'sin dato';
        return `${horaLocal(p.horaUtc)} · ${dato} · FV ${p.fv}${p.sinViento ? ' supuesto' : ''}`;
      }).join(' → ') : '—';
    const etiqueta = row.label || 'sin dato';
    const codigos = row.sigpac_codes?.join('/') || '—';
    const reglaCombustible = combustibleManual ? 'Selección manual uniforme' :
      'SIGPAC ' + codigos + ' · ' + (row.rule || '—');
    return `<tr><td>${i + 1}<br><small>${numero.format(row.chainage_start_m)}–${numero.format(row.chainage_end_m)} m</small></td>` +
      `<td>${esc(etiqueta)}<br><small>V0 ${row.v0 ?? '—'} · ${esc(reglaCombustible)}` +
      `${combustibleManual ? ' · <span class="origen-manual">Manual</span>' : ''}</small></td>` +
      `<td>${row.slope_signed_pct === null ? '—' : row.slope_signed_pct.toFixed(1) + ' %'}` +
      `${pendienteManual ? '<br><small class="origen-manual">Manual</small>' : ''}</td>` +
      `<td>${esc(viento)}${vientoManual ? '<br><small class="origen-manual">Manual</small>' : ''}</td>` +
      `<td>${row.vpif === null ? '—' : row.vpif.toFixed(1) + ' m/min'}</td>` +
      `<td>${esc(formatearTiempoDetalle(row.t_i_min))}</td></tr>`;
  }).join('');
  const acciones = protocolo.acciones.map(a => `<li>${esc(a)}</li>`).join('');
  const eta = Core.formatearTiempo(resultado.eta_min);
  const perfil = perfilRc1(resultado, r.distance_m, esc, formatearTiempoDetalle, sv);
  contenedor.innerHTML =
    `<div class="estado ${area.clase}"><div class="etiqueta">${esc(area.etiqueta)}</div>` +
    `<div class="titulo">${esc(area.titulo)}</div><div class="desc">${esc(descripcionExposicion)}</div></div>` +
    `<div class="metricas"><div class="metrica"><div class="l">Tiempo estimado</div><div class="v">${eta}</div>` +
    `<div class="s">${resultado.status === 'provisional' ? '<b>Estimación con supuestos.</b> ' : ''}${vientoManual ? 'Viento manual constante durante el recorrido.' : 'Viento horario integrado durante el recorrido.'}</div></div>` +
    `<div class="metrica"><div class="l">Distancia</div><div class="v">${formatearMetros(r.distance_m)}</div>` +
    '<div class="s">Incendio → zona vulnerable.</div></div></div>' +
    '<section class="estado preparacion" aria-labelledby="preparacion-titulo">' +
    '<h2 id="preparacion-titulo">Preparación y seguimiento</h2>' +
    `<p class="bloque-intro">${esc(protocolo.titulo)} Ante peligro, llama al <strong>112</strong>.</p>` +
    '<details><summary>Ver más</summary>' +
    `<p class="bloque-intro"><strong>${esc(protocolo.encabezado)}</strong></p><ul>${acciones}</ul>` +
    '<p class="bloque-intro"><strong>Antes de la temporada de incendios</strong></p>' +
    '<ul><li>Preparad un plan familiar y vecinal con el ayuntamiento. Acordad cómo comunicar avisos y cómo apoyar a quienes puedan necesitar ayuda.</li>' +
    '<li>Participad en formación y simulacros coordinados por Protección Civil u otros servicios competentes.</li>' +
    '<li>Consultad al ayuntamiento las medidas de prevención recomendadas para viviendas, accesos y entorno.</li></ul>' +
    '<p class="bloque-intro">Estas propuestas de preparación comunitaria se inspiran en las aportaciones de José Antonio Cuadrado. En una emergencia, seguid las instrucciones oficiales de evacuación o confinamiento.</p>' +
    '</details></section>' +
    (errores.length ? '<p class="datos-usados"><b>Incidencias en las fuentes.</b> Consulta el apartado de datos técnicos.</p>' : '') +
    `<details class="bloque" open><summary>Perfil del recorrido · ${cantidadTramos(resultado.rows.length)}</summary><div class="tec">` +
    (perfil?.html ?? '') + '</div></details>' +
    '<details class="bloque avanzado"><summary>Fuentes, supuestos y datos por tramo</summary><div class="tec">' +
    `<div class="origenes">${fuentesUsadas}</div>` +
    `<p>La ETA suma los tiempos de los tramos. ${vientoManual ? 'El viento manual se aplica constante a todo el corredor.' : 'El viento automático cambia al entrar en cada hora del pronóstico, incluso dentro de un tramo; la velocidad mostrada en km/h es la máxima entre los puntos consultados en esa hora.'} El cuadrante del mapa usa la dirección inicial.</p>` +
    '<p>La suma utiliza tiempos sin redondear. El detalle muestra hasta dos decimales en minutos y el resumen redondea hacia abajo a minutos completos.</p>' +
    `${aviso}${notaDiscontinuidad}${errores.length ? `<p><b>Incidencias de las fuentes:</b> ${esc(errores.join(' · '))}</p>` : ''}` +
    `<p>Modelo ${esc(r.model_version)}. Velocidad efectiva = distancia del tramo / tiempo integrado; si cambia el viento dentro del tramo, reúne ambos periodos.</p>` +
    `<div class="tramos-wrap"><table class="tramos"><thead><tr><th>Tramo</th><th>Combustible y regla</th>` +
    '<th>Pendiente</th><th>Viento aplicado (km/h)</th><th>Velocidad efectiva</th><th>Tiempo</th>' +
    `</tr></thead><tbody>${filas}</tbody></table></div>` +
    (fuentes.length ? `<p class="fuentes-enlaces">Fuentes: ${fuentes.join(', ')}.</p>` : '') +
    '</div></details>' +
    '<div class="recordatorio"><strong>Ante peligro, 112.</strong> Sigue las indicaciones oficiales. ' +
    'Esta demo orientativa para conatos o fases iniciales no modeliza pavesas, fuego de copas ni frentes múltiples. ' +
    'No utilices la ETA para apurar una salida.</div>';
  if (perfil && contenedor.querySelector) perfil.conectar(contenedor);
  const resumen = document.getElementById('resumen');
  resumen.className = area.clase;
  document.getElementById('resumen-texto').textContent =
    `${area.titulo} · ${eta} · ${formatearMetros(r.distance_m)}`;
}
