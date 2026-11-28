#!/usr/bin/env node
/**
 * Test de paridad entre los scripts Python (fuente de verdad en CI/planificador)
 * y las utilidades JS del frontend (evaluación en vivo y recálculo de compra).
 *
 * Verifica:
 * 1. Clasificación de todas las recetas del recetario (equilibrio_semanal.py vs equilibrio.js).
 * 2. Evaluación semanal (problemas y resumen) sobre la semana activa, semanas archivadas
 *    y escenarios simulados con cambios de plato (comida laborable y cena).
 * 3. Recálculo de envases en lista de la compra (Compra.articulos vs recalcularLista).
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { clasificarRecetario, evaluarSemana } from '../app/src/utils/equilibrio.js';
import { recalcularLista } from '../app/src/utils/compra.js';

const BASE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(BASE_DIR, 'data');

function cargarJson(ruta) {
  return JSON.parse(fs.readFileSync(ruta, 'utf8'));
}

const recetario = cargarJson(path.join(DATA_DIR, 'recetario.json'));
const reglas = cargarJson(path.join(DATA_DIR, 'reglas_semana.json'));
const nutricion = cargarJson(path.join(DATA_DIR, 'nutricion_recetas.json')).recetas || {};
const base = cargarJson(path.join(DATA_DIR, 'nutricion_base.json'));
const menuActivo = cargarJson(path.join(DATA_DIR, 'menu_semanal.json'));
const listaActiva = cargarJson(path.join(DATA_DIR, 'lista_compra.json'));
const compraRecetas = cargarJson(path.join(DATA_DIR, 'compra_recetas.json'));

// Semanas archivadas en data/semanas/
const semanasDir = path.join(DATA_DIR, 'semanas');
const semanasArchivadas = fs.existsSync(semanasDir)
  ? fs
      .readdirSync(semanasDir)
      .sort()
      .filter((n) => fs.existsSync(path.join(semanasDir, n, 'menu_semanal.json')))
      .map((n) => ({
        nombre: n,
        menu: cargarJson(path.join(semanasDir, n, 'menu_semanal.json')),
      }))
  : [];

// Elegir dos cambios deterministas sobre la semana activa:
// 1) comida laborable (idx 2 = lunes) distinta a la actual y apta para batch cooking
// 2) cena (idx 3 = martes) distinta a la actual y rápida (<=20 min)
const actualLunes = menuActivo.dias[2]?.comida?.receta_id;
const altLunes = recetario.find((r) => r.tipo === 'comida' && r.apto_batch_cooking && r.id !== actualLunes)?.id;
const actualMartesCena = menuActivo.dias[3]?.cena?.receta_id;
const altMartesCena = recetario.find((r) => r.tipo === 'cena' && (r.tiempo_minutos ?? 99) <= 20 && r.id !== actualMartesCena)?.id;

const cambiosEscenario1 = altLunes ? { '2-comida': altLunes } : {};
const cambiosEscenario2 = {
  ...(altLunes ? { '2-comida': altLunes } : {}),
  ...(altMartesCena ? { '3-cena': altMartesCena } : {}),
};

const payloadEntrada = {
  escenarios: [
    { nombre: 'activa', menu: menuActivo, cambios: {} },
    ...semanasArchivadas.map((s) => ({ nombre: `semana:${s.nombre}`, menu: s.menu, cambios: {} })),
    { nombre: 'cambio_comida_laborable', menu: menuActivo, cambios: cambiosEscenario1 },
    { nombre: 'cambio_comida_y_cena', menu: menuActivo, cambios: cambiosEscenario2 },
  ],
  compraTest: {
    cambios: cambiosEscenario2,
  },
};

const pyScript = `
import json, math, os, sys
sys.path.insert(0, ${JSON.stringify(path.join(BASE_DIR, 'scripts'))})
import equilibrio_semanal as eq
from planificar_semana import Compra, REGLAS_COMPRA, DIAS, cargar_json
from generar_lista_compra import cargar_catalogo

payload = json.loads(sys.stdin.read())
recetario = cargar_json(os.path.join(${JSON.stringify(DATA_DIR)}, 'recetario.json'))
reglas = cargar_json(os.path.join(${JSON.stringify(DATA_DIR)}, 'reglas_semana.json'))
nutricion = cargar_json(os.path.join(${JSON.stringify(DATA_DIR)}, 'nutricion_recetas.json')).get('recetas', {})
base = cargar_json(os.path.join(${JSON.stringify(DATA_DIR)}, 'nutricion_base.json'))

clases = {r['id']: eq.clasificar(r, reglas['grupos']) for r in recetario}

resultados = []
for esc in payload['escenarios']:
    probs, res = eq.evaluar(esc['menu'], recetario, nutricion, base, reglas, cambios=esc['cambios'])
    resultados.append({
        'nombre': esc['nombre'],
        'problemas': probs,
        'resumen': res,
    })

# Calcular envases esperados por producto (por id de Mercadona) usando la misma regla de Compra
compra_helper = Compra(cargar_json(REGLAS_COMPRA))
catalogo = cargar_catalogo()
por_id = {str(p.get('id')): p for p in catalogo}
recetas_map = {r['id']: r for r in recetario}

def envases_menu(menu, cambios):
    necesidad = {}
    for idx, d in enumerate(menu.get('dias', [])):
        for tipo in ('comida', 'cena'):
            rid = cambios.get(f'{idx}-{tipo}') or d.get(tipo, {}).get('receta_id')
            if not rid or rid not in recetas_map:
                continue
            for ing in recetas_map[rid].get('ingredientes', []):
                for regla, q in compra_helper.desglosar(ing):
                    if regla is None or regla.get('ignorar') or regla.get('despensa'):
                        continue
                    clave = regla['clave']
                    necesidad[clave] = necesidad.get(clave, 0.0) + compra_helper._en_medida(regla, q)
    por_clave = {}
    for regla in compra_helper.reglas:
        clave = regla['clave']
        if clave not in necesidad:
            continue
        env = compra_helper._envase(regla, por_id.get(str(regla['id'])))
        paq = max(1, math.ceil(necesidad[clave] / env - 0.15)) if env else 1
        por_clave[clave] = {'id': str(regla['id']), 'cantidad': paq}
    return por_clave

env_antes = envases_menu(payload['escenarios'][0]['menu'], {})
env_despues = envases_menu(payload['escenarios'][0]['menu'], payload['compraTest']['cambios'])

print(json.dumps({
    'clases': clases,
    'resultados': resultados,
    'env_antes': env_antes,
    'env_despues': env_despues,
}, ensure_ascii=False))
`;

const salidaRaw = execFileSync(
  process.execPath,
  [path.join(BASE_DIR, 'scripts', 'py.js'), '-c', pyScript],
  {
    input: JSON.stringify(payloadEntrada),
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  }
);

const pyOut = JSON.parse(salidaRaw);

// 1. Paridad en clasificación de todas las recetas
const jsClases = clasificarRecetario(recetario, reglas);
assert.deepStrictEqual(jsClases, pyOut.clases, 'Divergencia en clasificación de recetas entre Python y JS');

// 2. Paridad en evaluación semanal (activa, archivadas y mutaciones)
for (const escPy of pyOut.resultados) {
  const escIn = payloadEntrada.escenarios.find((e) => e.nombre === escPy.nombre);
  const escJs = evaluarSemana({
    menu: escIn.menu,
    recetario,
    nutricion,
    base,
    reglas,
    cambios: escIn.cambios,
    clases: jsClases,
  });
  assert.deepStrictEqual(
    escJs.resumen,
    escPy.resumen,
    `Divergencia en resumen semanal (${escPy.nombre}) entre Python y JS`
  );
  assert.deepStrictEqual(
    escJs.problemas,
    escPy.problemas,
    `Divergencia en problemas semanales (${escPy.nombre}) entre Python y JS`
  );
}

// 3. Paridad en deltas de envases al recalcular la lista de la compra
const rec = recalcularLista({
  listaData: listaActiva,
  menuData: menuActivo,
  recetarioData: recetario,
  cambios: cambiosEscenario2,
  compraRecetas,
});

const cantOriginal = new Map();
for (const p of listaActiva.pasillos || []) {
  for (const i of p.items || []) {
    cantOriginal.set(String(i.id), (cantOriginal.get(String(i.id)) || 0) + i.cantidad);
  }
}

const cantRecalculada = new Map();
for (const p of rec.pasillos || []) {
  for (const i of p.items || []) {
    cantRecalculada.set(String(i.id), (cantRecalculada.get(String(i.id)) || 0) + i.cantidad);
  }
}

// Para cada producto implicado en el delta, la variación neta de envases en recalcularLista
// debe coincidir exactamente con (env_despues - env_antes) calculado en Python por clave.
const deltaPyPorId = new Map();
for (const clave of new Set([...Object.keys(pyOut.env_antes), ...Object.keys(pyOut.env_despues)])) {
  const a = pyOut.env_antes[clave];
  const d = pyOut.env_despues[clave];
  const prodId = (d || a).id;
  const delta = (d?.cantidad || 0) - (a?.cantidad || 0);
  deltaPyPorId.set(prodId, (deltaPyPorId.get(prodId) || 0) + delta);
}

for (const [prodId, deltaPy] of deltaPyPorId.entries()) {
  const antes = cantOriginal.get(prodId) || 0;
  const despues = cantRecalculada.get(prodId) || 0;
  // Si el artículo ya no estaba en listaActiva (p.ej. excluido en despensa o ajustado manualmente)
  // y el delta es negativo/cero, recalcularLista no puede bajar de 0; solo exigimos coincidencia
  // exacta cuando el artículo existía o el delta es positivo y el ítem se añade/ajusta.
  if (antes > 0 || deltaPy > 0) {
    assert.strictEqual(
      despues - antes,
      deltaPy,
      `Divergencia en delta de envases para producto ${prodId}: JS=${despues - antes}, Python=${deltaPy}`
    );
  }
}

// 4. Cobertura total de compra_recetas.json (todas las recetas del recetario cubiertas sin sin_producto)
for (const r of recetario) {
  const entry = compraRecetas.recetas?.[r.id];
  assert.ok(entry, `Falta receta '${r.id}' en data/compra_recetas.json`);
  assert.deepStrictEqual(
    entry.sin_producto,
    [],
    `La receta '${r.id}' tiene ingredientes sin producto en compra_recetas.json: ${JSON.stringify(entry.sin_producto)}`
  );
}

// 5. Persistencia de campos globales (bitácora) en sync.js al cambiar de semana
const storeMock = new Map();
if (typeof globalThis.localStorage === 'undefined' || !globalThis.localStorage?.getItem) {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k) => (storeMock.has(k) ? storeMock.get(k) : null),
      setItem: (k, v) => storeMock.set(k, String(v)),
      removeItem: (k) => storeMock.delete(k),
      clear: () => storeMock.clear(),
      key: (i) => Array.from(storeMock.keys())[i] ?? null,
      get length() {
        return storeMock.size;
      },
    },
  });
}
if (typeof globalThis.document === 'undefined') {
  globalThis.document = { addEventListener: () => {}, removeEventListener: () => {}, visibilityState: 'visible' };
}
if (typeof globalThis.window === 'undefined') {
  globalThis.window = { addEventListener: () => {}, removeEventListener: () => {} };
}
const { anotarGlobal, leerGlobal, iniciarSync, detenerSync } = await import('../app/src/utils/sync.js');
detenerSync();
await iniciarSync(null, '2026-11-28');
const entradaPrueba = [{ id: 101, fecha: '2026-11-28', semana: 'Semana Test', notas: 'OK' }];
anotarGlobal('bitacora', entradaPrueba);
detenerSync();
await iniciarSync(null, '2026-12-05');
assert.deepStrictEqual(
  leerGlobal('bitacora'),
  entradaPrueba,
  'sync.js perdió los campos globales (bitácora) al cambiar de semana'
);
detenerSync();

// 6. Integridad de IDs de Mercadona en despensa_base.json
const despensaBase = cargarJson(path.join(DATA_DIR, 'despensa_base.json'));
const catalogoMercadona = cargarJson(path.join(DATA_DIR, 'catalogo', 'mercadona.json')).productos || [];
const catalogoIds = new Map(catalogoMercadona.map((p) => [String(p.id), p]));
for (const art of despensaBase.articulos || []) {
  if (art.mercadona !== null && art.mercadona !== undefined) {
    const prod = catalogoIds.get(String(art.mercadona.id));
    assert.ok(prod, `despensa_base.json: ID '${art.mercadona.id}' (${art.id}) no existe en catalogo/mercadona.json`);
    assert.ok(
      typeof art.mercadona.precio_unitario === 'number' && art.mercadona.precio_unitario > 0,
      `despensa_base.json: precio_unitario inválido en '${art.id}'`
    );
  }
}

// 7. Auto-recálculo de Batch Cooking y recordatorio de congelador (promptBatch.js)
const { recalcularBatch, recordatorioCongelador } = await import('../app/src/utils/promptBatch.js');
const batchVivo = recalcularBatch({ menuData: menuActivo, recetarioData: recetario, cambios: cambiosEscenario1 });
assert.strictEqual(batchVivo.recalculado, true);
assert.ok(Array.isArray(batchVivo.cronograma_pasos) && batchVivo.cronograma_pasos.length >= 2);
const [yi, mi, di] = menuActivo.fecha_inicio.split('-').map(Number);
const miercolesMenu = new Date(yi, mi - 1, di + 4); // sábado + 4 = miércoles (mañana jueves)
const avisoMiercoles = recordatorioCongelador({
  menuData: menuActivo,
  recetarioData: recetario,
  cambios: {},
  ref: miercolesMenu,
});
if (menuActivo.dias[5]?.comida?.receta_id) {
  const recJueves = recetario.find((r) => r.id === menuActivo.dias[5].comida.receta_id);
  if (recJueves?.apto_batch_cooking) {
    assert.ok(avisoMiercoles && avisoMiercoles.slotManana === '5-comida', 'recordatorioCongelador no detectó el tupper del jueves');
  }
}

// 8. Integración de postres/tentempiés semanales en recalcularLista (compra.js)
const recConTentempie = recalcularLista({
  listaData: listaActiva,
  menuData: menuActivo,
  recetarioData: recetario,
  cambios: {},
  tentempies: [{ id: 'bizcocho_platano_avena_nueces', lotes: 1 }],
  compraRecetas,
});
assert.ok(
  recConTentempie.tomas.some((t) => t.esTentempie && t.slot === 'tentempie-bizcocho_platano_avena_nueces'),
  'recalcularLista no incluyó el postre semanal en tomas'
);
const tieneCoposAvena = recConTentempie.pasillos.some((p) => p.items.some((i) => String(i.id) === '86341'));
assert.ok(tieneCoposAvena, 'recalcularLista no añadió los copos de avena del bizcocho a los pasillos');

console.log(
  `[OK] Paridad Python <-> JS verificada: ${recetario.length} recetas (0 sin producto), ${pyOut.resultados.length} escenarios semanales, compra, despensa, batch vivo, tentempiés y sync global.`
);
