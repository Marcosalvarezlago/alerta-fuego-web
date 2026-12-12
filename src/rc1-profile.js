export function perfilRc1(resultado, distancia, esc, formatearTiempo, fuentes = {}) {
  const filas = resultado.rows;
  if (!filas.length || !Number.isFinite(distancia) || distancia <= 0) return null;

  const ancho = 640;
  const alto = 52;
  const x = metros => +(ancho * metros / distancia).toFixed(4);
  const numero = valor => Number.isFinite(valor) ?
    valor.toLocaleString('es-ES', { maximumFractionDigits: 2 }) : 'sin dato';
  const tiempo = valor => Number.isFinite(valor) ? formatearTiempo(valor) : 'sin dato';
  const etiqueta = fila => fila.label || 'sin clase de combustible';
  const estado = fila => {
    if (fila.status === 'manual') return 'clase';
    if (fila.nodata_flags?.fuel) return 'sin-dato';
    if (fila.conflict) return 'conflicto';
    if (fila.fallback || fila.gap_flag || fila.assumption_flags?.fuel) return 'supuesto';
    return 'clase';
  };
  const velocidadViento = periodo => {
    const velocidades = (periodo.wind_points ?? []).map(punto => punto.velocidadKmh)
      .filter(Number.isFinite);
    return velocidades.length && !periodo.sinViento ? Math.max(...velocidades) : null;
  };
  const combustible = [];
  const pendiente = [];
  const altitudes = [];
  const viento = [];
  const vpif = [];
  const tiempos = [];
  const llegadas = [];
  const horas = [];
  let acumulado = 0;
  let horaAnterior;
  for (const fila of filas) {
    const inicio = fila.chainage_start_m;
    const fin = fila.chainage_end_m;
    const tipo = estado(fila);
    const relleno = tipo === 'clase' && [3, 4, 6, 8].includes(fila.v0) ?
      `v${fila.v0}` : tipo;
    combustible.push(`<rect class="perfil-${relleno}" x="${x(inicio)}" y="1" width="${x(fin) - x(inicio)}" height="${alto - 2}"/>`);
    pendiente.push([inicio, fin, fila.slope_signed_pct, fila.slope_signed_pct]);
    altitudes.push([inicio, fin,
      fuentes.slope_mode === 'manual' ? null : fila.z_start_m,
      fuentes.slope_mode === 'manual' ? null : fila.z_end_m]);
    let posicion = inicio;
    let tiempoPeriodo = acumulado;
    const supuesto = Boolean(fila.assumption_flags?.fuel || fila.assumption_flags?.elevation ||
      fila.assumption_flags?.crossing || fila.fallback === 'untyped_v0_8');
    const periodos = (fila.wind_periods ?? []).filter(p => Number.isFinite(p.distancia_m) && p.distancia_m > 0);
    for (const [i, periodo] of periodos.entries()) {
      const limite = i === periodos.length - 1 ? fin : Math.min(fin, posicion + periodo.distancia_m);
      if (horaAnterior && periodo.horaUtc && horaAnterior !== periodo.horaUtc) horas.push(posicion);
      horaAnterior = periodo.horaUtc;
      const kmh = velocidadViento(periodo);
      viento.push([posicion, limite, kmh, kmh]);
      vpif.push([posicion, limite, periodo.vpif, periodo.vpif, supuesto || periodo.sinViento]);
      const siguienteTiempo = Number.isFinite(tiempoPeriodo) && Number.isFinite(periodo.minutos) ?
        tiempoPeriodo + periodo.minutos : null;
      tiempos.push([posicion, limite, tiempoPeriodo, siguienteTiempo]);
      tiempoPeriodo = siguienteTiempo;
      posicion = limite;
    }
    if (!periodos.length) vpif.push([inicio, fin, fila.vpif, fila.vpif, supuesto]);
    const llegada = Number.isFinite(acumulado) && Number.isFinite(fila.t_i_min) ?
      acumulado + fila.t_i_min : null;
    if (!periodos.length) tiempos.push([inicio, fin, acumulado, llegada]);
    llegadas.push(llegada);
    acumulado = llegada;
  }

  const cursor = '<rect class="perfil-cursor" x="0" y="0" width="0" height="52"/>';
  const svg = (contenido, marcas = false) => {
    const rejilla = [160, 320, 480].map(pos =>
      '<path class="perfil-rejilla" d="M' + pos + ',0V52"/>').join('');
    const cortes = marcas ? horas.map(m => `<path class="perfil-hora" d="M${x(m)},0V${alto}"/>`).join('') : '';
    return `<svg viewBox="0 0 ${ancho} ${alto}" preserveAspectRatio="none" aria-hidden="true">${rejilla}${contenido}${cortes}${cursor}</svg>`;
  };
  const panel = (titulo, datos, unidad, { marcas = false, desdeCero = false, ajustarRango = false } = {}) => {
    let min = ajustarRango ? Infinity : 0;
    let max = ajustarRango ? -Infinity : 0;
    let hayDatos = false;
    for (const [, , a, b] of datos) {
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
      hayDatos = true;
      min = Math.min(min, a, b);
      max = Math.max(max, a, b);
    }
    const y = valor => max === min ? alto / 2 : +(4 + (max - valor) * (alto - 8) / (max - min)).toFixed(2);
    const escala = hayDatos ? `${numero(min)} a ${numero(max)} ${unidad}` : 'sin datos disponibles';
    const rutas = { observado: '', supuesto: '' };
    let anterior;
    for (const [inicio, fin, a, b, supuesto] of datos) {
      if (!Number.isFinite(a) || !Number.isFinite(b)) {
        anterior = null;
        continue;
      }
      const tipo = supuesto ? 'supuesto' : 'observado';
      const empalme = anterior?.fin === inicio && anterior.tipo === tipo;
      rutas[tipo] += empalme ? `L${x(inicio)},${y(a)}` : `M${x(inicio)},${y(a)}`;
      rutas[tipo] += `L${x(fin)},${y(b)}`;
      anterior = { fin, tipo };
    }
    const linea = Object.entries(rutas).map(([tipo, d]) =>
      d ? `<path class="perfil-linea perfil-linea-${tipo}" d="${d}"/>` : '').join('');
    const cero = desdeCero && hayDatos ? `<path class="perfil-cero" d="M0,${y(0)}H${ancho}"/>` : '';
    return `<div class="perfil-panel"><div><b>${titulo}</b> <small>${esc(escala)}</small></div><div class="perfil-trazado"><span class="perfil-escala" aria-hidden="true"><span>${hayDatos ? numero(max) : "—"}</span><span>${hayDatos ? numero(min) : "—"}</span></span>${svg(cero + linea, marcas)}</div></div>`;
  };
  const patrones = `<defs>
    <pattern id="perfil-conflicto" width="9" height="9" patternUnits="userSpaceOnUse"><rect width="9" height="9" fill="#f9dc93"/><path d="M0 9L9 0" stroke="#714708" stroke-width="2"/></pattern>
    <pattern id="perfil-supuesto" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#fae9d1"/><circle cx="4" cy="4" r="1.6" fill="#874b18"/></pattern>
    <pattern id="perfil-sin-dato" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#e5e9ef"/><path d="M0 4H8" stroke="#4a566a" stroke-width="2"/></pattern>
  </defs>`;
  const porcentaje = filtro => numero(100 * filas.filter(filtro).reduce(
    (sum, fila) => sum + fila.chainage_end_m - fila.chainage_start_m, 0) / distancia);
  const estadisticas = [
    ['Con conflicto de combustible', porcentaje(fila => fila.conflict)],
    ['Con supuestos de cálculo', porcentaje(fila => Object.values(fila.assumption_flags ?? {}).some(Boolean))],
    ['Sin clase de combustible', porcentaje(fila => fila.nodata_flags?.fuel)]
  ];
  const html = `<section class="perfil-rc1" aria-label="Perfil del recorrido">
    <h3>Explora el recorrido</h3>
    <p>Toca un punto de la gráfica o mueve el selector para ver los datos de ese tramo.</p>
    <div class="perfil-graficas">
      <div class="perfil-panel"><b>Combustible y velocidad base</b><div class="perfil-trazado"><span class="perfil-escala" aria-hidden="true"></span>${svg(patrones + combustible.join(''))}</div></div>
      ${panel('Altitud', altitudes, 'm', { ajustarRango: true })}
      ${fuentes.slope_mode === 'manual' ? '<p class="perfil-nota">Altitud no disponible con pendiente manual.</p>' : ''}
      ${panel('Pendiente', pendiente, '%', { desdeCero: true })}
      ${panel('Viento aplicado', viento, 'km/h', { marcas: true })}
      ${panel('Velocidad de propagación', vpif, 'm/min', { marcas: true })}
      ${panel('Tiempo acumulado', tiempos, 'min', { marcas: true })}
      <div class="perfil-eje">${[0, .25, .5, .75, 1].map(t => '<span style="left:' + (t * 100) + '%">' + esc(numero(distancia * t)) + "</span>").join("")}</div>
      <div class="perfil-direccion"><span>Incendio</span><span>Distancia en metros</span><span>Zona vulnerable</span></div>
    </div>
    <ul class="perfil-leyenda" aria-label="Leyenda de combustible">
      ${[3, 4, 6, 8].map(v => `<li><span class="perfil-muestra perfil-v${v}"></span> V0 ${v} m/min</li>`).join('')}
      <li><span class="perfil-muestra leyenda-conflicto"></span> Conflicto</li><li><span class="perfil-muestra leyenda-supuesto"></span> Supuesto</li><li><span class="perfil-muestra leyenda-sindato"></span> Sin dato</li>
    </ul>
    <p class="perfil-nota">V0 es la velocidad base del combustible. Las líneas verticales discontinuas marcan cambios de hora; la curva discontinua de propagación indica supuestos. Los huecos indican datos ausentes. El viento muestra el máximo de los puntos consultados. La longitud de cálculo de los tramos no determina la precisión cartográfica.</p>
    <div class="perfil-estadisticas" aria-label="Cobertura de datos">${estadisticas.map(([nombre, valor]) =>
      "<div><strong>" + esc(valor) + " %</strong><span>" + esc(nombre) + "</span></div>").join("")}</div>
    <p class="perfil-nota">Porcentajes de la distancia total; estas situaciones pueden coincidir en un mismo tramo.</p>
    <label class="perfil-selector">Explorar por tramo
      <input type="range" min="1" max="${filas.length}" value="1" step="1" ${filas.length === 1 ? 'disabled' : ''}>
    </label>
    <div class="perfil-lectura" aria-live="polite" aria-atomic="true"></div>
  </section>`;
  return {
    html,
    conectar(contenedor) {
      const perfil = contenedor.querySelector('.perfil-rc1');
      const selector = perfil.querySelector('input');
      const lectura = perfil.querySelector('.perfil-lectura');
      const graficas = perfil.querySelector('.perfil-graficas');
      const cursores = perfil.querySelectorAll('.perfil-cursor');
      const tabla = contenedor.querySelector('.tramos').tBodies[0];
      let activa;
      function seleccionar(i) {
        const fila = filas[i];
        selector.value = i + 1;
        const rango = `${numero(fila.chainage_start_m)}–${numero(fila.chainage_end_m)} m`;
        const tramo = `Tramo ${i + 1} de ${filas.length} · ${rango}`;
        selector.setAttribute('aria-valuetext', tramo);
        const periodos = (fila.wind_periods ?? []).map(p => {
          const kmh = velocidadViento(p);
          const dato = kmh === null ? 'viento sin dato' : `${numero(kmh)} km/h`;
          return `${dato}, FV ${numero(p.fv)}${p.sinViento ? ' supuesto' : ''}`;
        });
        const procedencia = fila.source?.join(', ');
        const datos = [
          ['Combustible', etiqueta(fila)],
          ['Procedencia', fila.status === 'manual' ? 'Selección manual' : procedencia || 'sin dato'],
          ['Altitud de inicio / fin', fuentes.slope_mode === 'manual' ? 'sin cota real; pendiente manual' :
            numero(fila.z_start_m) + ' / ' + numero(fila.z_end_m) + ' m'],
          ['Velocidad base · V0', numero(fila.v0) + ' m/min'],
          ['Pendiente', Number.isFinite(fila.slope_signed_pct) ? numero(fila.slope_signed_pct) + ' %' : 'sin dato'],
          ['Viento · factor FV', periodos.length ? periodos.join(' → ') : 'sin dato'],
          ['Factor de pendiente · FP', numero(fila.fp)],
          ['Velocidad efectiva', numero(fila.vpif) + ' m/min'],
          ['Tiempo del tramo', tiempo(fila.t_i_min)],
          ['Tiempo acumulado', tiempo(llegadas[i])]
        ];
        lectura.innerHTML = '<strong>' + esc(tramo) + '</strong><dl>' +
          datos.map(([nombre, valor]) => '<div><dt>' + esc(nombre) + '</dt><dd>' +
            esc(valor) + '</dd></div>').join('') + '</dl>';
        activa?.classList.remove('perfil-tramo-activo');
        activa = tabla.rows[i];
        activa.classList.add('perfil-tramo-activo');
        for (const rect of cursores) {
          rect.setAttribute('x', x(fila.chainage_start_m));
          rect.setAttribute('width', x(fila.chainage_end_m) - x(fila.chainage_start_m));
        }
      }
      selector.addEventListener('input', () => seleccionar(Number(selector.value) - 1));
      graficas.addEventListener('click', event => {
        const grafica = event.target.closest('svg');
        if (!grafica) return;
        const rect = grafica.getBoundingClientRect();
        if (rect.width <= 0) return;
        const metros = (event.clientX - rect.left) * distancia / rect.width;
        const indice = filas.findIndex(fila => fila.chainage_end_m > metros);
        seleccionar(indice === -1 ? filas.length - 1 : indice);
      });
      seleccionar(0);
    }
  };
}
