import React, { useMemo, useState } from 'react';
import { Cookie, Plus, Minus, Trash2, Search, X, Clock, BookOpen, Check } from 'lucide-react';
import { normalizar } from '../utils/equilibrio';

const FILTROS = [
  { id: 'todos', label: 'Todos', test: () => true },
  { id: 'tentempie', label: 'Tentempiés', test: (r) => r.tipo === 'tentempie' },
  { id: 'postre', label: 'Postres', test: (r) => r.tipo === 'postre' },
  { id: 'ambos', label: 'Aptos para los dos', test: (r) => r.apto_lord_i !== false },
  { id: 'rapido', label: 'Rápidos (≤10 min)', test: (r) => (r.tiempo_minutos ?? 99) <= 10 }
];

const MAX_LOTES = 4;

/**
 * Selector de postres y tentempiés semanales integrado con la lista de la compra.
 */
export default function TentempiesSemana({ recetarioData, nutricion, tentempies = [], onChange, onSelectReceta }) {
  const [abierto, setAbierto] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [filtro, setFiltro] = useState('todos');

  const catalogo = useMemo(
    () => (recetarioData || []).filter((r) => r.tipo === 'postre' || r.tipo === 'tentempie'),
    [recetarioData]
  );

  const porId = useMemo(() => Object.fromEntries(catalogo.map((r) => [r.id, r])), [catalogo]);

  const seleccionados = useMemo(
    () =>
      (Array.isArray(tentempies) ? tentempies : [])
        .map((t) => ({ id: t?.id, lotes: Math.min(MAX_LOTES, Math.max(1, t?.lotes ?? 1)) }))
        .filter((t) => t.id && porId[t.id]),
    [tentempies, porId]
  );

  const seleccionadosPorId = useMemo(
    () => Object.fromEntries(seleccionados.map((t) => [t.id, t])),
    [seleccionados]
  );

  const filtrados = useMemo(() => {
    const regla = FILTROS.find((f) => f.id === filtro) || FILTROS[0];
    const q = normalizar(busqueda.trim());
    return catalogo.filter((r) => {
      if (!regla.test(r)) return false;
      if (!q) return true;
      const texto = normalizar(`${r.nombre} ${r.origen_cocina || ''} ${(r.ingredientes || []).map((i) => i.item).join(' ')}`);
      return texto.includes(q);
    });
  }, [catalogo, filtro, busqueda]);

  const anadirReceta = (id) => {
    const actual = seleccionadosPorId[id];
    if (actual) {
      if (actual.lotes >= MAX_LOTES) return;
      onChange(seleccionados.map((t) => (t.id === id ? { ...t, lotes: t.lotes + 1 } : t)));
      return;
    }
    onChange([...seleccionados, { id, lotes: 1 }]);
  };

  const cambiarLotes = (id, delta) => {
    onChange(
      seleccionados.map((t) =>
        t.id === id ? { ...t, lotes: Math.min(MAX_LOTES, Math.max(1, t.lotes + delta)) } : t
      )
    );
  };

  const quitarReceta = (id) => {
    onChange(seleccionados.filter((t) => t.id !== id));
  };

  const cerrarModal = () => {
    setAbierto(false);
    setBusqueda('');
    setFiltro('todos');
  };

  if (catalogo.length === 0) return null;

  return (
    <>
      <section
        className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-5 space-y-4"
        aria-label="Postres y tentempiés de la semana"
      >
        <div className="flex items-start sm:items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
              <Cookie className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-slate-900">Postres y Tentempiés de la Semana</h3>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                  {seleccionados.length} {seleccionados.length === 1 ? 'seleccionado' : 'seleccionados'}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Ayuda a Doña.Y a cubrir cómodamente su bloque de tentempiés/superávit, y en las recetas aptas para Lord.I una ración sustituye su fruta de merienda (máx. 12 g proteína, nunca se suma encima);{' '}
                <strong className="text-slate-800">sus ingredientes se suman automáticamente a la Lista de la Compra</strong>.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setAbierto(true)}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Añadir
          </button>
        </div>

        {seleccionados.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/80 p-4 text-center text-sm text-slate-600">
            No has elegido ningún postre ni tentempié para esta semana. Pulsa{' '}
            <button
              type="button"
              onClick={() => setAbierto(true)}
              className="font-semibold text-emerald-700 hover:underline"
            >
              + Añadir
            </button>{' '}
            para planificarlos y sumar sus ingredientes a la compra.
          </div>
        ) : (
          <div className="space-y-2.5">
            {seleccionados.map(({ id, lotes }) => {
              const receta = porId[id];
              const n = nutricion?.[id];
              const esPostre = receta.tipo === 'postre';
              const soloDonaY = receta.apto_lord_i === false;
              const racionesTotales = (n?.raciones_lote || 1) * lotes;

              return (
                <div
                  key={id}
                  className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-slate-900 text-sm sm:text-base leading-snug">
                        {receta.nombre}
                      </span>
                      <span
                        className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${
                          esPostre
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        }`}
                      >
                        {esPostre ? 'Postre' : 'Tentempié'}
                      </span>
                      {soloDonaY ? (
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200">
                          Solo Doña.Y
                        </span>
                      ) : (
                        <span className="text-xs font-medium text-sky-700 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-full">
                          Lord.I: sustituye fruta
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-x-3 gap-y-1 flex-wrap text-xs text-slate-600">
                      <span className="font-semibold text-slate-700">
                        ~{racionesTotales} {racionesTotales === 1 ? 'ración' : 'raciones'}
                      </span>
                      {n?.dona_y && (
                        <span>
                          Doña.Y ~{n.dona_y.kcal} kcal ({n.dona_y.proteina_g} g prot/rac.)
                        </span>
                      )}
                      {!soloDonaY && n?.lord_i && (
                        <span>
                          Lord.I ~{n.lord_i.proteina_g} g prot / {n.lord_i.kcal} kcal
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
                    <div
                      className="inline-flex items-center bg-white border border-slate-200 rounded-xl p-0.5"
                      role="group"
                      aria-label={`Lotes de ${receta.nombre}`}
                    >
                      <button
                        type="button"
                        onClick={() => cambiarLotes(id, -1)}
                        disabled={lotes <= 1}
                        className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none"
                        aria-label="Restar un lote"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-2 text-xs font-bold text-slate-800 whitespace-nowrap">
                        {lotes} {lotes === 1 ? 'lote' : 'lotes'}
                      </span>
                      <button
                        type="button"
                        onClick={() => cambiarLotes(id, 1)}
                        disabled={lotes >= MAX_LOTES}
                        className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none"
                        aria-label="Sumar un lote"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectReceta(receta)}
                      className="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-white border border-slate-200 text-emerald-700 hover:bg-emerald-50 inline-flex items-center gap-1 transition-colors"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      Ver receta
                    </button>

                    <button
                      type="button"
                      onClick={() => quitarReceta(id)}
                      className="p-1.5 rounded-xl text-slate-500 hover:text-rose-700 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition-colors"
                      aria-label={`Quitar ${receta.nombre}`}
                      title="Quitar de la semana"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {abierto && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn"
          onClick={cerrarModal}
        >
          <div
            className="bg-white w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Elegir postre o tentempié"
          >
            <div className="sticky top-0 z-10 bg-white border-b border-slate-200 p-4 flex items-start justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-amber-700 flex items-center gap-1.5">
                  <Cookie className="w-4 h-4" />
                  Elegir postre o tentempié
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  Añádelo con un toque; sus ingredientes pasarán a la lista de la compra.
                </p>
              </div>
              <button
                type="button"
                onClick={cerrarModal}
                className="p-2 rounded-full hover:bg-slate-100 text-slate-500"
                aria-label="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Buscar postre, tentempié o ingrediente..."
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  aria-label="Buscar postre o tentempié"
                  className="w-full pl-9 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-base focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                {busqueda.trim() && (
                  <button
                    type="button"
                    onClick={() => setBusqueda('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-200"
                    aria-label="Limpiar búsqueda"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {FILTROS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFiltro(f.id)}
                    aria-pressed={filtro === f.id}
                    className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                      filtro === f.id
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="space-y-2">
                {filtrados.map((receta) => {
                  const n = nutricion?.[receta.id];
                  const esPostre = receta.tipo === 'postre';
                  const soloDonaY = receta.apto_lord_i === false;
                  const yaSeleccionado = seleccionadosPorId[receta.id];

                  return (
                    <div
                      key={receta.id}
                      className={`p-3 rounded-xl border transition-colors ${
                        yaSeleccionado
                          ? 'border-emerald-300 bg-emerald-50/40'
                          : 'border-slate-200 bg-white hover:border-emerald-300 hover:bg-emerald-50/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 text-sm leading-snug">{receta.nombre}</div>
                          <div className="flex items-center gap-2 flex-wrap text-xs text-slate-600 mt-1">
                            <span
                              className={`font-semibold px-2 py-0.5 rounded-full border ${
                                esPostre
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              }`}
                            >
                              {esPostre ? 'Postre' : 'Tentempié'}
                            </span>
                            {soloDonaY && (
                              <span className="font-semibold px-2 py-0.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200">
                                Solo Doña.Y
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" />
                              {receta.tiempo_minutos} min
                            </span>
                            {n?.raciones_lote && <span>~{n.raciones_lote} rac./lote</span>}
                          </div>
                          {n && (
                            <div className="text-xs text-slate-500 mt-1">
                              Doña.Y ~{n.dona_y?.kcal} kcal ({n.dona_y?.proteina_g} g prot)
                              {!soloDonaY && n.lord_i && ` · Lord.I ~${n.lord_i.proteina_g} g prot / ${n.lord_i.kcal} kcal`}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          {yaSeleccionado ? (
                            <>
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                <Check className="w-3.5 h-3.5" />
                                Añadido{yaSeleccionado.lotes > 1 ? ` (×${yaSeleccionado.lotes})` : ''}
                              </span>
                              {yaSeleccionado.lotes < MAX_LOTES && (
                                <button
                                  type="button"
                                  onClick={() => anadirReceta(receta.id)}
                                  className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors"
                                >
                                  +1 lote
                                </button>
                              )}
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => anadirReceta(receta.id)}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-1 transition-colors"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Añadir
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {filtrados.length === 0 && (
                  <p className="text-sm text-slate-600 text-center py-6">
                    Ningún postre o tentempié coincide con ese filtro.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
