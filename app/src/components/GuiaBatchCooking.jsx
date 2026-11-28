import React, { useState, useEffect, useMemo } from 'react';
import { 
  Flame, 
  Clock, 
  CheckCircle2, 
  Circle, 
  Layers, 
  Refrigerator, 
  RotateCcw,
  SunMedium,
  Sparkles,
  AlertTriangle
} from 'lucide-react';
import { useEstadoSemanal } from '../utils/semana';
import { generarPromptBatch, cambiosQueAfectanAlBatch, recalcularBatch } from '../utils/promptBatch';
import PromptBatchModal from './PromptBatchModal';

/** Mantiene la pantalla encendida mientras se cocina (Screen Wake Lock API). */
function usePantallaEncendida() {
  const soportado = typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  const [activa, setActiva] = useState(false);

  useEffect(() => {
    if (!activa || !soportado) return undefined;
    let lock = null;
    let cancelado = false;
    const pedir = async () => {
      try {
        lock = await navigator.wakeLock.request('screen');
        if (cancelado) lock.release();
      } catch {
        setActiva(false);
      }
    };
    // El sistema suelta el bloqueo al cambiar de app; se vuelve a pedir al volver
    const alVolver = () => {
      if (document.visibilityState === 'visible') pedir();
    };
    pedir();
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      cancelado = true;
      document.removeEventListener('visibilitychange', alVolver);
      lock?.release().catch(() => {});
    };
  }, [activa, soportado]);

  return [soportado, activa, setActiva];
}

export default function GuiaBatchCooking({ batchData, semana, menuData, recetarioData, cambios, nutricion, despensaData }) {
  const [prompt, setPrompt] = useState(null);
  const [verOriginal, setVerOriginal] = useState(false);
  const desfase = useMemo(
    () => cambiosQueAfectanAlBatch({ menuData, recetarioData, cambios }),
    [menuData, recetarioData, cambios]
  );
  const batchRecalculado = useMemo(
    () => (desfase.length ? recalcularBatch({ menuData, recetarioData, cambios }) : null),
    [desfase.length, menuData, recetarioData, cambios]
  );
  const guiaActiva = desfase.length && !verOriginal ? batchRecalculado : batchData;
  const pasos = guiaActiva?.cronograma_pasos || [];
  const keyPaso = (p) => p.clave ?? p.orden;
  const abrirPrompt = () =>
    setPrompt(generarPromptBatch({ menuData, recetarioData, cambios, nutricion, despensaData }));
  // Checks ligados a la semana: se reinician solos con cada menú nuevo
  const [completedSteps, setCompletedSteps] = useEstadoSemanal('batch', semana, {});
  const [wakeSoportado, pantallaEncendida, setPantallaEncendida] = usePantallaEncendida();

  const toggleStep = (key) => {
    setCompletedSteps(prev => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  const resetAll = () => {
    if (window.confirm('¿Reiniciar el progreso del Batch Cooking para una nueva sesión?')) {
      setCompletedSteps({});
    }
  };

  const totalPasos = pasos.length;
  const numCompletados = pasos.filter(p => completedSteps[keyPaso(p)]).length;
  const porcentaje = totalPasos > 0 ? Math.round((numCompletados / totalPasos) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Banner de sesión */}
      <div className="bg-gradient-to-r from-amber-600 via-orange-600 to-amber-700 text-white rounded-2xl p-5 sm:p-6 shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 bg-black/20 text-amber-100 text-xs font-semibold px-3 py-1 rounded-full mb-2">
              <Flame className="w-3.5 h-3.5 text-amber-300" />
              Sesión Estratégica del Domingo
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight">
              Guía Paso a Paso de Batch Cooking
            </h2>
            <p className="text-amber-100 text-xs sm:text-sm mt-1 max-w-xl leading-relaxed">
              {guiaActiva?.resumen || 'Cocina las bases el domingo para tener comidas listas en 3 minutos de lunes a jueves.'}
            </p>
          </div>

          <div className="bg-white/10 backdrop-blur-md rounded-xl p-4 sm:text-right shrink-0 border border-white/20">
            <div className="flex items-center sm:justify-end gap-1.5 text-xs text-amber-200 font-semibold mb-1">
              <Clock className="w-4 h-4" />
              Tiempo Estimado
            </div>
            <div className="text-2xl sm:text-3xl font-black">
              {guiaActiva?.duracion_estimada_minutos ?? 120} min
            </div>
            <div className="text-xs text-amber-200/80">
              Ahorro entre semana: ~4 horas
            </div>
          </div>
        </div>

        {/* Barra de Progreso */}
        <div className="mt-6 pt-4 border-t border-white/20">
          <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
            <span>Progreso de cocina: {numCompletados} de {totalPasos} tareas ({porcentaje}%)</span>
            {numCompletados > 0 && (
              <button 
                onClick={resetAll}
                className="inline-flex items-center gap-1 text-xs text-amber-200 hover:text-white underline"
              >
                <RotateCcw className="w-3 h-3" />
                Reiniciar
              </button>
            )}
          </div>
          <div className="w-full h-3 bg-black/30 rounded-full overflow-hidden p-0.5">
            <div 
              className="h-full bg-gradient-to-r from-emerald-400 to-teal-300 rounded-full transition-all duration-300"
              style={{ width: `${porcentaje}%` }}
            ></div>
          </div>
        </div>
      </div>

      {/* Estado de la guía y prompt opcional para pedir consejos detallados a una IA */}
      <div className={`rounded-2xl border p-4 sm:p-5 shadow-sm ${
        desfase.length
          ? verOriginal
            ? 'bg-amber-50 border-amber-300'
            : 'bg-emerald-50 border-emerald-200'
          : 'bg-white border-slate-200'
      }`}>
        {desfase.length > 0 && (
          <div className={`flex items-start gap-2.5 text-sm mb-3 ${verOriginal ? 'text-amber-900' : 'text-emerald-900'}`}>
            {verOriginal ? (
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            )}
            <div className="flex-1 space-y-1.5">
              <p>
                <strong>
                  {verOriginal
                    ? 'Estás viendo la guía original publicada.'
                    : 'Guía actualizada automáticamente con tus cambios.'}
                </strong>{' '}
                Días modificados: {desfase.map((t) => `${t.dia.dia.split(' ')[0].toLowerCase()} (${t.tipo})`).join(', ')}.
              </p>
              <button
                type="button"
                onClick={() => setVerOriginal((v) => !v)}
                className={`text-xs font-semibold underline ${
                  verOriginal ? 'text-amber-800 hover:text-amber-950' : 'text-emerald-800 hover:text-emerald-950'
                }`}
              >
                {verOriginal ? 'Volver a la guía actualizada' : 'Ver guía original publicada'}
              </button>
            </div>
          </div>
        )}
        <button
          onClick={abrirPrompt}
          className={`w-full inline-flex items-center justify-center gap-2 rounded-xl font-semibold text-sm px-4 py-3 transition-colors ${
            desfase.length
              ? 'bg-white border border-slate-200 hover:bg-slate-50 text-slate-700'
              : 'bg-amber-600 hover:bg-amber-700 text-white'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          Generar prompt para la IA con el menú actual
        </button>
        <p className="text-xs text-slate-500 mt-2 text-center">
          {desfase.length
            ? 'Opcional: genera un prompt con tus cambios si quieres pedir consejos más detallados a una IA.'
            : 'Incluye recetas, ingredientes comprados, raciones y qué va al batch y qué se cocina en el momento.'}
        </p>
      </div>

      {wakeSoportado && (
        <button
          onClick={() => setPantallaEncendida(!pantallaEncendida)}
          className={`w-full rounded-2xl border px-4 py-3 text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
            pantallaEncendida
              ? 'bg-amber-100 border-amber-300 text-amber-900'
              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
          aria-pressed={pantallaEncendida}
        >
          <SunMedium className="w-5 h-5" />
          {pantallaEncendida ? 'Pantalla siempre encendida: activada' : 'Mantener la pantalla encendida mientras cocino'}
        </button>
      )}

      {/* Equipamiento recomendado */}
      {guiaActiva?.equipamiento?.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-emerald-600" />
            Equipamiento para preparar antes de empezar
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
            {guiaActiva.equipamiento.map((eq, i) => (
              <div 
                key={i}
                className="flex items-center gap-2 text-xs text-slate-700 bg-slate-50 px-3 py-2 rounded-lg border border-slate-100"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
                <span>{eq}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Lista cronológica interactiva */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-sm font-bold text-slate-800">
            Cronograma de elaboración
          </h3>
          <span className="text-xs text-slate-500">
            Toca el círculo para marcar completado
          </span>
        </div>

        {pasos.length === 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 text-sm text-slate-600 text-center">
            No hay platos programados para preparar en el batch cooking de esta semana.
          </div>
        )}

        {pasos.map((paso) => {
          const pasoKey = keyPaso(paso);
          const isDone = !!completedSteps[pasoKey];
          return (
            <div
              key={pasoKey}
              onClick={() => toggleStep(pasoKey)}
              className={`p-4 sm:p-5 rounded-2xl border transition-all cursor-pointer select-none flex items-start gap-4 ${
                isDone
                  ? 'bg-emerald-50/70 border-emerald-300/80 shadow-none'
                  : 'bg-white border-slate-200 shadow-sm hover:border-slate-300 hover:shadow-md'
              }`}
            >
              {/* Checkbox icon */}
              <button 
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleStep(pasoKey);
                }}
                className="mt-0.5 shrink-0 transition-transform active:scale-95 p-0.5 rounded-full focus:outline-none focus:ring-2 focus:ring-emerald-500"
                aria-label={isDone ? "Marcar incompleto" : "Marcar completado"}
              >
                {isDone ? (
                  <CheckCircle2 className="w-6 h-6 text-emerald-600" />
                ) : (
                  <Circle className="w-6 h-6 text-slate-300 hover:text-slate-400" />
                )}
              </button>

              {/* Paso info */}
              <div className="flex-1">
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <span className={`text-xs font-black px-2 py-0.5 rounded-md ${
                    isDone 
                      ? 'bg-emerald-200 text-emerald-900' 
                      : 'bg-amber-100 text-amber-900'
                  }`}>
                    {paso.tiempo}
                  </span>
                  <span className="text-xs font-semibold text-slate-500">
                    Paso {paso.orden}
                  </span>
                  {paso.cambiada && (
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-violet-100 text-violet-800">
                      Nuevo en el batch
                    </span>
                  )}
                </div>
                <p className={`text-sm sm:text-base leading-relaxed ${
                  isDone 
                    ? 'text-slate-500 line-through' 
                    : 'text-slate-800 font-medium'
                }`}>
                  {paso.accion}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Consejos de envasado y conservación */}
      {!guiaActiva?.sinPlatos && (
        <div className="bg-slate-100 rounded-2xl p-5 border border-slate-200 flex items-start gap-3">
          <Refrigerator className="w-6 h-6 text-slate-700 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-slate-700 space-y-1">
            <p className="font-bold text-slate-900">
              Pauta de Envasado y Refrigeración (Seguridad Alimentaria)
            </p>
            <p className="leading-relaxed">
              {guiaActiva?.conservacion || 'Dejar atemperar antes de meter en nevera. Tupper de cristal hermético cerrado a 4°C. Las lentejas y curry ganan sabor con 24-48h de reposo.'}
            </p>
          </div>
        </div>
      )}

      {prompt && <PromptBatchModal prompt={prompt} onClose={() => setPrompt(null)} />}
    </div>
  );
}
