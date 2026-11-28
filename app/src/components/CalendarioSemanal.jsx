import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Moon,
  Sun,
  Sparkles,
  ChevronRight,
  ChevronDown,
  User,
  Shuffle,
  AlertTriangle,
  Clock,
  Scale,
  Plus,
  Snowflake,
  CheckCircle2
} from 'lucide-react';
import { claveSemana, FUERA, fechasDelMenu, indiceHoy, menuCaducado, recetaDeToma, useEstadoSemanal } from '../utils/semana';
import { esTupperCongelador, recordatorioCongelador } from '../utils/promptBatch';
import { evaluarSemana } from '../utils/equilibrio';

const fmtFecha = (f) => f?.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });

/** Proteína y kcal del día por persona: tomas con receta + fijos (desayuno, batido...). */
function totalesDia(dia, idx, cambios, nutricion, nutricionBase) {
  const totales = {};
  let parcial = false;
  for (const persona of ['lord_i', 'dona_y']) {
    const fijos = nutricionBase?.[persona]?.fijos || [];
    totales[persona] = {
      proteina_g: fijos.reduce((a, f) => a + (f.proteina_g || 0), 0),
      kcal: fijos.reduce((a, f) => a + (f.kcal || 0), 0)
    };
  }
  for (const tipo of ['comida', 'cena']) {
    const n = nutricion[recetaDeToma(cambios, idx, tipo, dia[tipo])];
    if (!n) {
      parcial = true;
      continue;
    }
    for (const persona of ['lord_i', 'dona_y']) {
      totales[persona].proteina_g += n[persona]?.proteina_g || 0;
      totales[persona].kcal += n[persona]?.kcal || 0;
    }
  }
  return { ...totales, parcial };
}

function ResumenNutricional({ totales, nutricionBase }) {
  const max = nutricionBase?.lord_i?.proteina_max;
  const min = nutricionBase?.lord_i?.proteina_min;
  const tope = nutricionBase?.lord_i?.proteina_max_dia || max;
  const protI = totales.lord_i.proteina_g;
  const estadoI = tope && protI > tope ? 'alto' : max && protI > max ? 'subido' : min && protI < min ? 'bajo' : 'ok';
  const estilos = {
    ok: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    bajo: 'bg-sky-50 text-sky-800 border-sky-200',
    subido: 'bg-amber-50 text-amber-800 border-amber-200',
    alto: 'bg-rose-50 text-rose-800 border-rose-300'
  };
  const textoI = {
    ok: 'dentro de su rango',
    bajo: 'por debajo del objetivo',
    subido: 'algo por encima de su rango',
    alto: `supera el tope diario de ${tope} g`
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
      <div className={`rounded-lg border px-3 py-2 ${estilos[estadoI]}`}>
        <div className="font-bold">Lord.I: ~{protI} g proteína · ~{totales.lord_i.kcal} kcal</div>
        <div className="text-xs">
          {max ? `${textoI[estadoI]} (${min}-${max} g)` : 'Sin límite configurado'}
          {totales.parcial && ' · sin contar comidas fuera'}
        </div>
      </div>
      <div className="rounded-lg border px-3 py-2 bg-rose-50/60 text-rose-900 border-rose-200">
        <div className="font-bold">Doña.Y: ~{totales.dona_y.proteina_g} g proteína · ~{totales.dona_y.kcal} kcal</div>
        <div className="text-xs">
          Incluye desayuno, batido y tentempiés estimados{totales.parcial && ' · sin contar comidas fuera'}
        </div>
      </div>
    </div>
  );
}

/** Recuento de la semana (con los platos cambiados) frente a data/reglas_semana.json. */
function EquilibrioSemana({ menuData, recetarioData, nutricion, nutricionBase, reglas, clases, cambios }) {
  const { problemas, resumen } = useMemo(
    () => evaluarSemana({ menu: menuData, recetario: recetarioData, nutricion, base: nutricionBase, reglas, cambios, clases }),
    [menuData, recetarioData, nutricion, nutricionBase, reglas, cambios, clases]
  );
  if (!resumen) return null;

  const claves = new Set(problemas.map((p) => p.clave));
  const objetivo = (g) =>
    (reglas.limites || [])
      .filter((l) => l.grupo === g)
      .map((l) => (l.min != null ? `mín. ${l.min}` : `máx. ${l.max}`))
      .join(' · ');
  const grupos = Object.keys(reglas.grupos).filter((g) => (reglas.limites || []).some((l) => l.grupo === g));
  const indicadores = [
    ...grupos.map((g) => ({
      clave: g,
      etiqueta: reglas.grupos[g].nombre,
      valor: resumen.grupos[g],
      objetivo: objetivo(g),
      mal: claves.has(`min:${g}`) || claves.has(`max:${g}`)
    })),
    {
      clave: 'verduras',
      etiqueta: 'Verduras distintas',
      valor: resumen.verduras_distintas,
      objetivo: reglas.verduras_distintas_min ? `mín. ${reglas.verduras_distintas_min.valor}` : '',
      mal: claves.has('verduras_distintas')
    },
    {
      clave: 'prot',
      etiqueta: 'Lord.I proteína media',
      valor: resumen.proteina_lord_i_media != null ? `~${resumen.proteina_lord_i_media} g` : '–',
      objetivo: `${nutricionBase?.lord_i?.proteina_min}-${nutricionBase?.lord_i?.proteina_max} g`,
      mal: claves.has('prot_media')
    },
    {
      clave: 'kcal',
      etiqueta: 'Doña.Y kcal media',
      valor: resumen.kcal_dona_y_media != null ? `~${resumen.kcal_dona_y_media}` : '–',
      objetivo: nutricionBase?.dona_y?.kcal_min ? `${nutricionBase.dona_y.kcal_min}-${nutricionBase.dona_y.kcal_max}` : '',
      mal: claves.has('kcal_media')
    }
  ];

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3" aria-label="Equilibrio de la semana">
      <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
        <Scale className="w-4 h-4 text-emerald-600" />
        Equilibrio de la semana
        <span className={`ml-auto text-xs font-semibold ${problemas.length ? 'text-amber-700' : 'text-emerald-700'}`}>
          {problemas.length ? `${problemas.length} por revisar` : 'Todo en orden'}
        </span>
      </h3>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {indicadores.map((i) => (
          <div
            key={i.clave}
            className={`rounded-lg border px-2.5 py-1.5 text-xs ${
              i.mal ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-emerald-50 border-emerald-200 text-emerald-900'
            }`}
          >
            <div className="font-semibold">{i.etiqueta}</div>
            <div>
              <span className="text-sm font-bold">{i.valor}</span>
              {i.objetivo && <span className="opacity-75"> · {i.objetivo}</span>}
            </div>
          </div>
        ))}
      </div>
      {problemas.length > 0 && (
        <ul className="space-y-1">
          {problemas.map((p) => (
            <li
              key={p.clave}
              className={`text-xs flex items-start gap-1.5 ${p.nivel === 'error' ? 'text-rose-700 font-semibold' : 'text-amber-800'}`}
            >
              <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              {p.texto}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Toma({
  tipo,
  toma,
  idx,
  fecha,
  cambios,
  recetario,
  nutricion,
  abierta,
  onSelectReceta,
  onCambiar,
  descongelados,
  onToggleDescongelado
}) {
  const [verAdaptaciones, setVerAdaptaciones] = useState(abierta);
  const slot = `${idx}-${tipo}`;
  const recetaId = recetaDeToma(cambios, idx, tipo, toma);
  const cambiada = !!cambios[slot];
  const fuera = cambios[slot] === FUERA;
  const receta = recetario.find((r) => r.id === recetaId);
  const tupperCongelador = esTupperCongelador({ tipo, fecha, receta, fuera });
  const yaEnNevera = !!descongelados?.[slot];
  const n = nutricion[recetaId];
  const esComida = tipo === 'comida';
  const Icon = esComida ? Sun : Moon;
  const tono = esComida
    ? { caja: 'bg-amber-50/50 border-amber-200/60', titulo: 'text-amber-900', icono: 'text-amber-600', chip: 'bg-amber-100 text-amber-800' }
    : { caja: 'bg-indigo-50/50 border-indigo-200/60', titulo: 'text-indigo-900', icono: 'text-indigo-600', chip: 'bg-indigo-100 text-indigo-800' };

  // Con un plato cambiado, las adaptaciones vienen de la receta nueva
  const adaptI = fuera
    ? null
    : cambiada
    ? { porcion: receta?.adaptacion_lord_i?.plato, detalles: receta?.adaptacion_lord_i?.proporciones }
    : toma.adaptacion_lord_i;
  const adaptY = fuera
    ? null
    : cambiada
    ? { porcion: receta?.adaptacion_dona_y?.plato, detalles: receta?.adaptacion_dona_y?.proporciones }
    : toma.adaptacion_dona_y;

  return (
    <div className={`rounded-xl p-3.5 border ${tono.caja}`}>
      <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          <Icon className={`w-4 h-4 ${tono.icono}`} />
          <span className={`text-sm font-black uppercase tracking-wider ${tono.titulo}`}>
            {esComida ? 'Comida' : 'Cena'}
          </span>
          {cambiada && (
            <span className="text-xs bg-violet-100 text-violet-800 font-semibold px-2 py-0.5 rounded-full">
              {fuera ? 'Comemos fuera' : toma.receta_id ? 'Cambiado' : 'Añadido'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => onCambiar(idx, tipo)}
            className="text-sm font-semibold text-violet-700 hover:text-violet-800 inline-flex items-center gap-1 py-1"
          >
            {recetaId ? <Shuffle className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            {recetaId ? 'Cambiar' : 'Añadir plato'}
          </button>
          {receta && (
            <button
              onClick={() => onSelectReceta(receta)}
              className="text-sm font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-0.5 py-1"
            >
              Receta
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <h3 className="font-bold text-slate-900 text-base leading-snug">
        {fuera ? '🍽️ Comemos fuera' : cambiada ? receta?.nombre : toma.nombre}
      </h3>
      {cambiada && (
        <p className="text-xs text-slate-500 line-through mt-0.5">{toma.nombre}</p>
      )}

      <div className="flex items-center gap-2 flex-wrap mt-2 text-xs">
        <span className={`font-medium px-2 py-0.5 rounded-full ${tono.chip}`}>
          {fuera ? 'Toma ignorada; no se compra para ella' : cambiada ? receta?.origen_cocina : toma.origen}
        </span>
        {!fuera && (toma.tiempo_preparacion || receta?.tiempo_minutos) && (
          <span className="inline-flex items-center gap-1 text-slate-600">
            <Clock className="w-3.5 h-3.5" />
            {cambiada ? `${receta?.tiempo_minutos} min` : toma.tiempo_preparacion || `${receta?.tiempo_minutos} min`}
          </span>
        )}
        {n && (
          <span className="text-slate-600">
            Lord.I ~{n.lord_i.proteina_g} g prot · Doña.Y ~{n.dona_y.proteina_g} g prot
          </span>
        )}
        {tupperCongelador && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleDescongelado?.(slot);
            }}
            className={`font-semibold px-2 py-0.5 rounded-full inline-flex items-center gap-1 transition-colors ${
              yaEnNevera ? 'bg-emerald-100 text-emerald-800' : 'bg-sky-100 text-sky-800'
            }`}
          >
            {yaEnNevera ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Snowflake className="w-3.5 h-3.5" />}
            {yaEnNevera ? 'En nevera' : 'Congelador · sacar noche antes'}
          </button>
        )}
      </div>

      {(adaptI?.porcion || adaptY?.porcion) && (
        <button
          onClick={() => setVerAdaptaciones(!verAdaptaciones)}
          className="mt-2 text-sm font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 py-1"
          aria-expanded={verAdaptaciones}
        >
          <ChevronDown className={`w-4 h-4 transition-transform ${verAdaptaciones ? 'rotate-180' : ''}`} />
          {verAdaptaciones ? 'Ocultar raciones' : 'Ver raciones de cada uno'}
        </button>
      )}

      {verAdaptaciones && (
        <div className="space-y-2 text-sm mt-2">
          <div className="bg-white/80 rounded-lg p-2.5 border border-blue-200/80">
            <div className="flex items-center justify-between gap-2 text-blue-900 font-semibold mb-1 flex-wrap">
              <span className="flex items-center gap-1">
                <User className="w-4 h-4 text-blue-600" />
                Lord.I
              </span>
              {!cambiada && adaptI?.volumen_macros && (
                <span className="text-xs bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded font-medium">
                  {adaptI.volumen_macros}
                </span>
              )}
            </div>
            <p className="text-slate-700 leading-relaxed">
              {adaptI?.porcion}. <span className="text-slate-500">{adaptI?.detalles}</span>
            </p>
          </div>
          <div className="bg-white/80 rounded-lg p-2.5 border border-rose-200/80">
            <div className="flex items-center justify-between gap-2 text-rose-900 font-semibold mb-1 flex-wrap">
              <span className="flex items-center gap-1">
                <User className="w-4 h-4 text-rose-600" />
                Doña.Y
              </span>
              {!cambiada && adaptY?.suplementacion && (
                <span className="text-xs bg-rose-100 text-rose-800 px-1.5 py-0.5 rounded font-medium">
                  {adaptY.suplementacion}
                </span>
              )}
            </div>
            <p className="text-slate-700 leading-relaxed">
              {adaptY?.porcion}. <span className="text-slate-500">{adaptY?.detalles}</span>
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function TarjetaDia({ dia, idx, fecha, esHoy, props, descongelados, onToggleDescongelado }) {
  const totales = totalesDia(dia, idx, props.cambios, props.nutricion, props.nutricionBase);
  return (
    <div
      className={`bg-white rounded-2xl border shadow-sm overflow-hidden flex flex-col ${
        esHoy ? 'border-emerald-400 ring-2 ring-emerald-400/40' : 'border-slate-200/80'
      }`}
    >
      <div className={`px-4 sm:px-5 py-3 border-b flex items-center justify-between ${
        esHoy ? 'bg-emerald-50 border-emerald-200' : 'bg-slate-50/80 border-slate-200/60'
      }`}>
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-emerald-600" />
          <span className="font-bold text-slate-800 text-base">{dia.dia}</span>
        </div>
        {esHoy && (
          <span className="text-xs font-bold bg-emerald-600 text-white px-2.5 py-0.5 rounded-full">Hoy</span>
        )}
        {!esHoy && fecha && <span className="text-xs text-slate-500">{fmtFecha(fecha)}</span>}
      </div>
      <div className="p-4 sm:p-5 space-y-3 flex-1">
        <Toma
          tipo="comida"
          toma={dia.comida}
          idx={idx}
          fecha={fecha}
          abierta={esHoy}
          {...props}
          recetario={props.recetarioData}
          descongelados={descongelados}
          onToggleDescongelado={onToggleDescongelado}
        />
        <Toma
          tipo="cena"
          toma={dia.cena}
          idx={idx}
          fecha={fecha}
          abierta={esHoy}
          {...props}
          recetario={props.recetarioData}
          descongelados={descongelados}
          onToggleDescongelado={onToggleDescongelado}
        />
        <ResumenNutricional totales={totales} nutricionBase={props.nutricionBase} />
      </div>
    </div>
  );
}

export default function CalendarioSemanal(props) {
  const { menuData } = props;
  const semana = claveSemana(menuData);
  const [descongelados, setDescongelados] = useEstadoSemanal('descongelar', semana, {});
  const toggleDescongelado = (slot) => setDescongelados((prev) => ({ ...prev, [slot]: !prev[slot] }));
  const avisoCongelador = useMemo(
    () => recordatorioCongelador({ menuData, recetarioData: props.recetarioData, cambios: props.cambios }),
    [menuData, props.recetarioData, props.cambios]
  );
  const dias = useMemo(() => menuData?.dias || [], [menuData]);
  const fechas = useMemo(() => fechasDelMenu(menuData), [menuData]);
  const idxHoy = indiceHoy(menuData);
  const caducado = menuCaducado(menuData);
  const [verPasados, setVerPasados] = useState(false);
  const [selectedDay, setSelectedDay] = useState(null);

  // Orden: hoy y los días siguientes primero; los días ya pasados al final
  const proximos = idxHoy >= 0 ? dias.map((d, i) => i).filter((i) => i >= idxHoy) : dias.map((d, i) => i);
  const pasados = idxHoy >= 0 ? dias.map((d, i) => i).filter((i) => i < idxHoy) : [];
  const visibles = selectedDay !== null ? [selectedDay] : proximos;

  const inicio = fechas[0];
  const fin = fechas[fechas.length - 1];

  return (
    <div className="space-y-5">
      {caducado && (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-2xl p-4 flex items-start gap-3" role="alert">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="font-bold">Este menú es de la semana pasada ({fmtFecha(inicio)} – {fmtFecha(fin)}).</p>
            <p>Está pendiente de actualizar; mientras tanto se muestra el último menú publicado.</p>
          </div>
        </div>
      )}

      {avisoCongelador && (
        descongelados[avisoCongelador.slotManana] ? (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
              <span>
                Tupper de mañana (<strong>{avisoCongelador.plato}</strong>) ya pasado a la nevera
              </span>
            </div>
            <button
              type="button"
              onClick={() => toggleDescongelado(avisoCongelador.slotManana)}
              className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 underline shrink-0"
            >
              Deshacer
            </button>
          </div>
        ) : (
          <div className="bg-sky-50 border border-sky-300 text-sky-900 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 text-sm">
              <Snowflake className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">
                  ❄️ Acuérdate esta noche: saca del congelador a la nevera el tupper de mañana ({avisoCongelador.diaManana})
                </p>
                <p className="text-sky-800 mt-0.5">{avisoCongelador.plato}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => toggleDescongelado(avisoCongelador.slotManana)}
              className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold shrink-0 transition-colors"
            >
              Ya está en la nevera
            </button>
          </div>
        )
      )}

      {/* Banner resumen de semana */}
      <div className="bg-gradient-to-br from-emerald-700 via-teal-800 to-slate-900 text-white rounded-2xl p-5 shadow-lg">
        <div className="inline-flex items-center gap-2 bg-emerald-500/30 border border-emerald-400/40 text-emerald-100 text-xs font-semibold px-3 py-1 rounded-full mb-2">
          <Sparkles className="w-3.5 h-3.5 text-emerald-300" />
          {inicio && fin ? `${fmtFecha(inicio)} – ${fmtFecha(fin)}` : 'Plan semanal'}
        </div>
        <h2 className="text-lg sm:text-xl font-black tracking-tight mb-1">
          {menuData?.semana || 'Menú semanal'}
        </h2>
        <p className="text-emerald-50/90 text-sm leading-relaxed">{menuData?.objetivo_semana}</p>
      </div>

      <EquilibrioSemana {...props} />

      {/* Selector de días */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-2 scrollbar-none">
        <button
          onClick={() => setSelectedDay(null)}
          className={`px-3.5 py-2 rounded-full text-sm font-semibold whitespace-nowrap transition-all ${
            selectedDay === null ? 'bg-emerald-600 text-white shadow-sm' : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          {idxHoy >= 0 ? 'Desde hoy' : 'Toda la semana'}
        </button>
        {dias.map((d, i) => (
          <button
            key={d.dia}
            onClick={() => setSelectedDay(i)}
            className={`px-3.5 py-2 rounded-full text-sm font-semibold whitespace-nowrap transition-all ${
              selectedDay === i
                ? 'bg-emerald-600 text-white shadow-sm'
                : i === idxHoy
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-300'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            {i === idxHoy ? 'Hoy' : d.dia.split(' ')[0]}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {visibles.map((i) => (
          <TarjetaDia
            key={`${i}-${dias[i].dia}`}
            dia={dias[i]}
            idx={i}
            fecha={fechas[i]}
            esHoy={i === idxHoy}
            props={props}
            descongelados={descongelados}
            onToggleDescongelado={toggleDescongelado}
          />
        ))}
      </div>

      {selectedDay === null && pasados.length > 0 && (
        <div className="space-y-4">
          <button
            onClick={() => setVerPasados(!verPasados)}
            className="w-full bg-white border border-slate-200 rounded-2xl px-4 py-3 text-sm font-semibold text-slate-600 hover:text-slate-900 flex items-center justify-between"
            aria-expanded={verPasados}
          >
            <span>Días ya pasados ({pasados.length})</span>
            <ChevronDown className={`w-4 h-4 transition-transform ${verPasados ? 'rotate-180' : ''}`} />
          </button>
          {verPasados && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 opacity-80">
              {pasados.map((i) => (
                <TarjetaDia
                  key={`${i}-${dias[i].dia}`}
                  dia={dias[i]}
                  idx={i}
                  fecha={fechas[i]}
                  esHoy={false}
                  props={props}
                  descongelados={descongelados}
                  onToggleDescongelado={toggleDescongelado}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
