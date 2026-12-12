import { perfilRc1 } from '../src/rc1-profile.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { formatearTiempoDetalle, pintarResultadoRc1 } from '../src/rc1-view.js';

test('el detalle conserva duraciones subminuto y distingue datos ausentes', () => {
  assert.equal(formatearTiempoDetalle(0.375), '0,38 min');
  assert.equal(formatearTiempoDetalle(0.003), '<0,01 min');
  assert.equal(formatearTiempoDetalle(0), '0 min');
  assert.equal(formatearTiempoDetalle(null), 'sin dato');
});

test('la ETA única muestra los tramos, reserva hipótesis al detalle y etiqueta entradas manuales', () => {
  const elements = new Map();
  const previous = globalThis.document;
  globalThis.document = { getElementById(id) {
    if (!elements.has(id)) elements.set(id, { innerHTML: '', className: '',
      style: {}, textContent: '' });
    return elements.get(id);
  } };
  const context = {
    Core: { escaparHtml: x => String(x), formatearTiempo: () => '3 h',
      clasificarEscenario: () => 'vigilancia_preventiva' },
    TEXTO_CUADRANTE: { riesgo: { clase: 'riesgo', etiqueta: 'Viento inicial',
      titulo: 'Exposición principal', desc: 'Prueba' } },
    PROTOCOLOS: {
      provisional: { encabezado: 'Preparación y seguimiento',
        titulo: 'Sigue las indicaciones oficiales.', acciones: ['Prepara una salida.'] },
      vigilancia_preventiva: { encabezado: 'Seguimiento',
        titulo: 'Sigue la evolución.', acciones: ['Consulta fuentes oficiales.'] }
    },
    formatearMetros: () => '30 m'
  };
  try {
    const row = { chainage_start_m: 0, chainage_end_m: 30, label: 'TA · supuesto V0=8',
      sigpac_codes: ['TA'], rule: 'unclassified_domain', v0: 8,
      slope_signed_pct: 0, vpif: 8, t_i_min: 3.75, wind_periods: [
        { horaUtc: '2026-09-27T10:00', fv: 1.5,
          wind_points: [{ velocidadKmh: 12 }, { velocidadKmh: 22 }] }
      ], nodata_flags: { fuel: true, elevation: false, wind: false } };
    const result = { scenarios: [{ eta_min: 180, status: 'provisional',
      exposure: { cuadrante: 'riesgo' }, rows: [row] }],
      source_versions: { fuel_source: 'SIGPAC parcial', mfe_count: 0,
        wind_source: 'Open-Meteo pronóstico horario 10 m' },
      profile_source: 'IGN MDT05 WCS', model_version: 'vpif-rc1-cruce-2',
      distance_m: 30 };
    pintarResultadoRc1(result, context);
    const html = elements.get('resultado').innerHTML;
    const visible = html.split('<details class="bloque" open><summary>Perfil del recorrido')[0];
    assert.match(visible, /Tiempo estimado/);
    assert.match(visible, /<div class="v">3 h/);
    assert.doesNotMatch(visible, /<div class="l">Tramos/);
    assert.match(visible, /<h2[^>]*>Preparación y seguimiento<\/h2><p[^>]*>Sigue las indicaciones oficiales\. Ante peligro, llama al <strong>112<\/strong>\.<\/p>/);
    assert.match(visible, /<details><summary>Ver más<\/summary>/);
    assert.match(visible, /formación y simulacros coordinados por Protección Civil/);
    assert.doesNotMatch(visible, /Hipótesis provisionales|V0 = 8|prudente|Indeterminada/);
    assert.match(html, /<details class="bloque" open><summary>Perfil del recorrido · 1 tramo/);
    assert.match(html, /<details class="bloque avanzado"><summary>Fuentes, supuestos y datos por tramo/);
    assert.ok(html.includes('22 km/h · FV 1.5'));
    assert.match(html, /<td>3,75 min<\/td>/);
    assert.match(html, /La suma utiliza tiempos sin redondear/);
    assert.doesNotMatch(elements.get('resumen-texto').textContent, /tramo/);
    assert.match(html, /Hipótesis provisionales/);
    assert.match(html, /1 tramo sin clase de combustible/);
    assert.doesNotMatch(html, /Comparación de viento por horas|Viento \+1 h/);

    result.scenarios[0].rows[0].gap_flag = true;
    result.scenarios[0].rows[0].label = 'cruce incierto CA';
    pintarResultadoRc1(result, context);
    const cruce = elements.get('resultado').innerHTML;
    assert.match(cruce, /1 tramo de cruce incierto SIGPAC: V0 = 8 m\/min/);
    assert.match(cruce, /tiempo de esos cruces es positivo/);
    assert.doesNotMatch(cruce, /tiempo cero/);

    result.scenarios[0].rows[0].gap_flag = false;
    result.scenarios[0].status = 'ok';
    result.scenarios[0].rows[0].nodata_flags.fuel = false;
    result.source_versions = { fuel_source: 'combustible manual homogéneo',
      fuel_mode: 'manual', slope_mode: 'manual', wind_mode: 'manual',
      wind_source: 'viento manual homogéneo' };
    result.profile_source = 'pendiente manual homogénea';
    pintarResultadoRc1(result, context);
    const manual = elements.get('resultado').innerHTML;
    assert.match(manual, /Combustible:<\/b> <span class="origen-manual">Manual/);
    assert.match(manual, /Pendiente:<\/b> <span class="origen-manual">Manual/);
    assert.match(manual, /Viento:<\/b> <span class="origen-manual">Manual/);
  } finally {
    globalThis.document = previous;
  }
});


test('el perfil sitúa un cambio horario dentro del tramo y distingue un supuesto', () => {
  const fila = {
    chainage_start_m: 0, chainage_end_m: 30, label: 'Conflicto de combustible',
    conflict: true, v0: 6, slope_signed_pct: null, t_i_min: 4,
    assumption_flags: { elevation: true }, wind_periods: [
      { horaUtc: '2026-09-26T10:00', distancia_m: 12, minutos: 2, vpif: 6,
        wind_points: [{ velocidadKmh: 10 }] },
      { horaUtc: '2026-09-26T11:00', distancia_m: 18, minutos: 2, vpif: 9,
        sinViento: true, wind_points: [] }
    ]
  };
  const { html } = perfilRc1({ rows: [fila] }, 30, String, String);
  assert.match(html, /class="perfil-conflicto" x="0"[^>]+width="640"/);
  assert.match(html, /class="perfil-hora" d="M256,0V52"/);
  assert.match(html, /class="perfil-linea perfil-linea-supuesto"/);
  assert.match(html, /Pendiente<\/b> <small>sin datos disponibles/);
  assert.match(html, /Tiempo acumulado<\/b> <small>0 a 4 min/);
  assert.match(html, /M0,48L256,26L256,26L640,4/);
});

test('el perfil usa cotas del motor y oculta la altitud artificial del modo manual', () => {
  const row = {chainage_start_m:0,chainage_end_m:30,z_start_m:420,z_end_m:430,
    slope_signed_pct:100/3,t_i_min:2,vpif:15,v0:6,status:'manual',fallback:'manual_explicit'};
  const automatico = perfilRc1({rows:[row]},30,String,String).html;
  assert.match(automatico, /Altitud<\/b> <small>420 a 430 m/);
  assert.match(automatico, /class="perfil-v6" x="0"/);
  const manual = perfilRc1({rows:[row]},30,String,String,{slope_mode:'manual'}).html;
  assert.match(manual, /Altitud no disponible con pendiente manual/);
  assert.doesNotMatch(manual, /420 a 430/);

  // Verificar también el detalle interactivo, no solo el SVG generado.
  const lectura = { innerHTML: '' };
  const control = { setAttribute() {}, addEventListener() {} };
  const perfil = {
    querySelector: selector => selector === '.perfil-lectura' ? lectura : control,
    querySelectorAll: () => []
  };
  const tabla = { tBodies: [{ rows: [{ classList: { add() {}, remove() {} } }] }] };
  const contenedor = { querySelector: selector => selector === '.perfil-rc1' ? perfil : tabla };
  perfilRc1({ rows: [row] }, 30, String, String, { slope_mode: 'manual' }).conectar(contenedor);
  assert.match(lectura.innerHTML, /sin cota real; pendiente manual/);
  assert.doesNotMatch(lectura.innerHTML, /420 \/ 430 m/);
  perfilRc1({ rows: [row] }, 30, String, String).conectar(contenedor);
  assert.match(lectura.innerHTML, /420 \/ 430 m/);
});

test('el perfil marca solo el periodo sin viento como supuesto', () => {
  const row = {chainage_start_m:0,chainage_end_m:30,v0:6,t_i_min:3,
    assumption_flags:{wind:true},wind_periods:[
      {horaUtc:'2026-09-26T10:00',distancia_m:12,minutos:2,vpif:6,
        sinViento:false,wind_points:[{velocidadKmh:0}]},
      {horaUtc:'2026-09-26T11:00',distancia_m:18,minutos:1,vpif:18,
        sinViento:true,wind_points:[]}
    ]};
  const html = perfilRc1({rows:[row]},30,String,String).html;
  assert.match(html, /class="perfil-linea perfil-linea-observado" d="M0,33.33L256,33.33"/);
  assert.match(html, /class="perfil-linea perfil-linea-supuesto" d="M256,4L640,4"/);
});
