import React, { useState, useEffect, useRef } from 'react';
import { 
  User, 
  PlusCircle, 
  Copy, 
  Check, 
  Trash2, 
  Sparkles, 
  Lock,
  TrendingUp
} from 'lucide-react';
import { encryptWithKey, decryptWithKey } from '../utils/crypto';
import { BITACORA_KEY as STORAGE_KEY, BITACORA_LEGACY_KEY as LEGACY_STORAGE_KEY } from '../utils/bitacora';
import { anotarGlobal, escucharGlobal, leerGlobal } from '../utils/sync';

const INITIAL_ENTRIES = [];

// Fecha de hoy en hora local (toISOString usa UTC y de madrugada daría el día anterior)
const fechaLocalHoy = () => {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
};

function ordenarEntradas(lista) {
  return [...lista].sort((a, b) => {
    const fa = String(a?.fecha || '');
    const fb = String(b?.fecha || '');
    if (fb !== fa) return fb < fa ? -1 : 1;
    return Number(b?.id || 0) - Number(a?.id || 0);
  });
}

function pesoReferencia(perfilesData, perfilKey) {
  if (!perfilesData || typeof perfilesData !== 'object') return '';
  const perfil = perfilesData[perfilKey] ?? perfilesData.perfiles?.[perfilKey];
  const val =
    perfil?.peso_kg ??
    perfil?.peso ??
    perfil?.peso_actual ??
    perfil?.peso_inicial ??
    perfilesData[`peso_${perfilKey}`];
  return Number.isFinite(Number(val)) && Number(val) > 0 ? String(val) : '';
}

const SVG_WIDTH = 420;
const SVG_HEIGHT = 170;
const PAD_LEFT = 48;
const PAD_RIGHT = 16;
const PAD_TOP = 14;
const PAD_BOTTOM = 26;
const PLOT_W = SVG_WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_H = SVG_HEIGHT - PAD_TOP - PAD_BOTTOM;

const ENERGIA_BADGE_CLASSES = {
  'Muy Alta': 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Alta: 'bg-sky-100 text-sky-800 border-sky-200',
  Media: 'bg-amber-100 text-amber-800 border-amber-200',
  'Baja / Cansados': 'bg-rose-100 text-rose-800 border-rose-200',
};

const PERSONA_THEMES = {
  lord_i: {
    gradId: 'grad-evolucion-lord-i',
    strokeHex: '#3b82f6',
    haloRgba: 'rgba(59, 130, 246, 0.25)',
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-200',
    chipClass: 'bg-blue-50 text-blue-800 border-blue-200',
    valueTextClass: 'text-blue-700',
  },
  dona_y: {
    gradId: 'grad-evolucion-dona-y',
    strokeHex: '#f43f5e',
    haloRgba: 'rgba(244, 63, 94, 0.25)',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    chipClass: 'bg-rose-50 text-rose-800 border-rose-200',
    valueTextClass: 'text-rose-700',
  },
};

function formatFechaCorta(fechaStr) {
  const parts = String(fechaStr || '').split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}`;
  }
  return String(fechaStr || '');
}

function formatDeltaKg(diff) {
  if (diff == null || !Number.isFinite(diff)) return '—';
  if (Math.abs(diff) < 0.05) return '0.0 kg';
  const sign = diff > 0 ? '+' : '\u2212';
  return `${sign}${Math.abs(diff).toFixed(1)} kg`;
}

/**
 * Tarjeta con gráfica SVG nativa de evolución de peso y media móvil de 4 registros.
 */
function GraficaPersona({ titulo, enfoque, fieldKey, themeKey, cronologicas, selectedIdx, onSelectIdx }) {
  const theme = PERSONA_THEMES[themeKey];
  const ventana = [];
  const puntos = cronologicas.map((entry, idx) => {
    const raw = entry?.[fieldKey];
    const num = raw != null && raw !== '' ? Number(raw) : NaN;
    const peso = Number.isFinite(num) && num > 0 ? num : null;
    let mediaMovil = null;
    if (peso != null) {
      ventana.push(peso);
      const ultimos = ventana.slice(-4);
      mediaMovil = ultimos.reduce((acc, v) => acc + v, 0) / ultimos.length;
    }
    return { entry, idx, peso, mediaMovil };
  });

  const validos = puntos.filter((p) => p.peso != null);
  const deltaInicio =
    validos.length >= 2 ? validos[validos.length - 1].peso - validos[0].peso : null;
  const deltaPrevio =
    validos.length >= 2 ? validos[validos.length - 1].peso - validos[validos.length - 2].peso : null;

  const totalPts = cronologicas.length;
  const xAt = (idx) =>
    totalPts <= 1 ? PAD_LEFT + PLOT_W / 2 : PAD_LEFT + (idx / (totalPts - 1)) * PLOT_W;

  let yMin = 0;
  let yMax = 2;
  if (validos.length > 0) {
    const pesos = validos.map((p) => p.peso);
    const minP = Math.min(...pesos);
    const maxP = Math.max(...pesos);
    yMin = minP - 0.8;
    yMax = maxP + 0.8;
    if (yMax - yMin < 2) {
      const mid = (minP + maxP) / 2;
      yMin = mid - 1;
      yMax = mid + 1;
    }
  }
  const ySpan = yMax - yMin || 2;
  const yAt = (val) => PAD_TOP + ((yMax - val) / ySpan) * PLOT_H;

  const yTicks = [yMax, (yMin + yMax) / 2, yMin];
  const linePoints = validos.map((p) => `${xAt(p.idx).toFixed(1)},${yAt(p.peso).toFixed(1)}`).join(' ');
  const maPoints = validos
    .map((p) => `${xAt(p.idx).toFixed(1)},${yAt(p.mediaMovil).toFixed(1)}`)
    .join(' ');

  let areaPath = '';
  if (validos.length >= 2) {
    const baseBottom = (PAD_TOP + PLOT_H).toFixed(1);
    const firstX = xAt(validos[0].idx).toFixed(1);
    const lastX = xAt(validos[validos.length - 1].idx).toFixed(1);
    const segs = validos
      .map((p) => `L ${xAt(p.idx).toFixed(1)} ${yAt(p.peso).toFixed(1)}`)
      .join(' ');
    areaPath = `M ${firstX} ${baseBottom} ${segs} L ${lastX} ${baseBottom} Z`;
  }

  const selPunto = puntos[selectedIdx] || puntos[puntos.length - 1];
  const xFirst = xAt(0);
  const xLast = xAt(totalPts - 1);
  const xSel = xAt(selectedIdx);
  const showSelectedXLabel =
    selectedIdx > 0 &&
    selectedIdx < totalPts - 1 &&
    xSel - xFirst >= 38 &&
    xLast - xSel >= 38;

  const energiaSel = selPunto?.entry?.energia_gym || '—';
  const energiaClass =
    ENERGIA_BADGE_CLASSES[energiaSel] || 'bg-slate-100 text-slate-700 border-slate-200';

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm flex flex-col gap-3">
      {/* Cabecera de gráfica con chips delta */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${theme.badgeClass}`}
            >
              {titulo}
            </span>
            <span className="text-xs text-slate-500 font-medium">{enfoque}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <span
            className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${theme.chipClass}`}
            title="Variación acumulada desde el primer registro"
          >
            <span className="opacity-75">Δ inicio:</span>
            <span className="font-bold">{formatDeltaKg(deltaInicio)}</span>
          </span>
          <span
            className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border bg-slate-100 text-slate-700 border-slate-200"
            title="Variación respecto al pesaje anterior"
          >
            <span className="opacity-75">Δ previo:</span>
            <span className="font-bold">{formatDeltaKg(deltaPrevio)}</span>
          </span>
        </div>
      </div>

      {/* Gráfica SVG nativa responsiva */}
      {validos.length >= 2 ? (
        <div className="w-full">
          <svg
            viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
            className="w-full h-auto select-none overflow-visible"
            role="img"
            aria-label={`Gráfica de evolución de peso de ${titulo}`}
          >
            <defs>
              <linearGradient id={theme.gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={theme.strokeHex} stopOpacity="0.24" />
                <stop offset="100%" stopColor={theme.strokeHex} stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {/* 3 líneas guía horizontales y etiquetas kg */}
            {yTicks.map((tick, i) => {
              const y = yAt(tick);
              return (
                <g key={i} className="text-slate-500">
                  <line
                    x1={PAD_LEFT}
                    y1={y}
                    x2={SVG_WIDTH - PAD_RIGHT}
                    y2={y}
                    stroke="#94a3b8"
                    strokeOpacity="0.25"
                    strokeWidth="1"
                  />
                  <text
                    x={PAD_LEFT - 6}
                    y={y}
                    textAnchor="end"
                    dominantBaseline="middle"
                    fontSize="10"
                    fill="currentColor"
                    className="font-mono"
                  >
                    {tick.toFixed(1)} kg
                  </text>
                </g>
              );
            })}

            {/* Área rellena sutil */}
            {areaPath && <path d={areaPath} fill={`url(#${theme.gradId})`} />}

            {/* Línea guía vertical para el punto seleccionado */}
            {selPunto?.peso != null && (
              <line
                x1={xSel}
                y1={PAD_TOP}
                x2={xSel}
                y2={PAD_TOP + PLOT_H}
                stroke="#94a3b8"
                strokeOpacity="0.4"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
            )}

            {/* Media móvil (4 sem.) discontinua */}
            <polyline
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeDasharray="4 3"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={maPoints}
              className="text-slate-500"
            />

            {/* Peso semanal línea sólida */}
            <polyline
              fill="none"
              stroke={theme.strokeHex}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={linePoints}
            />

            {/* Etiquetas de fecha corta en eje X (primera, seleccionada y última) */}
            <g className="text-slate-500">
              <text
                x={xFirst}
                y={SVG_HEIGHT - 6}
                textAnchor="start"
                fontSize="10"
                fill="currentColor"
                className="font-mono"
              >
                {formatFechaCorta(cronologicas[0]?.fecha)}
              </text>
              {showSelectedXLabel && (
                <text
                  x={xSel}
                  y={SVG_HEIGHT - 6}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="700"
                  fill={theme.strokeHex}
                  className="font-mono"
                >
                  {formatFechaCorta(cronologicas[selectedIdx]?.fecha)}
                </text>
              )}
              <text
                x={xLast}
                y={SVG_HEIGHT - 6}
                textAnchor="end"
                fontSize="10"
                fill="currentColor"
                className="font-mono"
              >
                {formatFechaCorta(cronologicas[totalPts - 1]?.fecha)}
              </text>
            </g>

            {/* Puntos interactivos */}
            {validos.map((p) => {
              const cx = xAt(p.idx);
              const cy = yAt(p.peso);
              const isSelected = p.idx === selectedIdx;
              return (
                <g
                  key={p.entry.id ?? p.idx}
                  className="cursor-pointer outline-none"
                  tabIndex={0}
                  role="button"
                  aria-label={`${p.entry.semana} (${p.entry.fecha}): ${p.peso.toFixed(1)} kg`}
                  onClick={() => onSelectIdx(p.idx)}
                  onMouseEnter={() => onSelectIdx(p.idx)}
                  onFocus={() => onSelectIdx(p.idx)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectIdx(p.idx);
                    }
                  }}
                >
                  <circle cx={cx} cy={cy} r="12" fill="transparent" />
                  {isSelected && <circle cx={cx} cy={cy} r="7.5" fill={theme.haloRgba} />}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isSelected ? 4.4 : 3.1}
                    fill={theme.strokeHex}
                    stroke="#ffffff"
                    strokeWidth={isSelected ? 1.8 : 1.2}
                  />
                </g>
              );
            })}
          </svg>

          {/* Leyenda discreta */}
          <div className="flex items-center justify-end gap-4 text-[11px] text-slate-500 mt-1 px-1">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block w-4 h-0.5 rounded-full"
                style={{ backgroundColor: theme.strokeHex }}
              />
              Peso semanal
            </span>
            <span className="inline-flex items-center gap-1.5">
              <svg width="18" height="4" aria-hidden="true" className="text-slate-500">
                <line
                  x1="0"
                  y1="2"
                  x2="18"
                  y2="2"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeDasharray="4 3"
                />
              </svg>
              Media móvil (4 sem.)
            </span>
          </div>
        </div>
      ) : (
        <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-6 text-center text-xs text-slate-500">
          Se necesitan al menos 2 pesajes válidos para trazar la curva de {titulo}.
        </div>
      )}

      {/* Barra de detalle del punto seleccionado */}
      {selPunto && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-bold text-slate-800">{selPunto.entry.semana}</span>
            <span className="text-slate-400">·</span>
            <span className="font-mono text-slate-500">{selPunto.entry.fecha}</span>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-slate-600">
              <strong className="text-slate-800">Peso:</strong>{' '}
              <span className={`font-bold ${theme.valueTextClass}`}>
                {selPunto.peso != null ? `${selPunto.peso.toFixed(1)} kg` : '—'}
              </span>
            </span>
            <span className="text-slate-600">
              <strong className="text-slate-800">Media 4 sem:</strong>{' '}
              <span className="font-semibold text-slate-700">
                {selPunto.mediaMovil != null ? `${selPunto.mediaMovil.toFixed(1)} kg` : '—'}
              </span>
            </span>
            <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${energiaClass}`}>
              Gym: {energiaSel}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Panel interactivo de evolución biométrica sincronizado entre Lord.I y Doña.Y.
 */
function PanelEvolucion({ entries }) {
  const cronologicas = [...entries].reverse();
  const [selectedIdx, setSelectedIdx] = useState(() => Math.max(0, cronologicas.length - 1));
  const prevLenRef = useRef(cronologicas.length);

  useEffect(() => {
    if (cronologicas.length !== prevLenRef.current) {
      prevLenRef.current = cronologicas.length;
      setSelectedIdx(Math.max(0, cronologicas.length - 1));
    }
  }, [cronologicas.length]);

  if (entries.length === 0) {
    return null;
  }

  if (entries.length === 1) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 px-5 py-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 shrink-0">
            <TrendingUp className="w-4 h-4" />
          </span>
          <div className="text-xs sm:text-sm text-slate-700">
            <span className="font-bold text-slate-900">Punto base registrado ({entries[0].fecha}).</span>{' '}
            Al añadir el segundo pesaje dominical se activarán las curvas de tendencia y la media móvil de 4 semanas.
          </div>
        </div>
      </div>
    );
  }

  const safeSelectedIdx = Math.min(Math.max(0, selectedIdx), cronologicas.length - 1);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <GraficaPersona
        titulo="Lord.I"
        enfoque="Recomposición"
        fieldKey="peso_lord_i"
        themeKey="lord_i"
        cronologicas={cronologicas}
        selectedIdx={safeSelectedIdx}
        onSelectIdx={setSelectedIdx}
      />
      <GraficaPersona
        titulo="Doña.Y"
        enfoque="Superávit y Masa Magra"
        fieldKey="peso_dona_y"
        themeKey="dona_y"
        cronologicas={cronologicas}
        selectedIdx={safeSelectedIdx}
        onSelectIdx={setSelectedIdx}
      />
    </div>
  );
}

export default function BitacoraProgreso({ cryptoKey, perfilesData }) {
  const [entries, setEntries] = useState(INITIAL_ENTRIES);
  const [copied, setCopied] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const isLoadedRef = useRef(false);

  // Campos formulario
  const [fecha, setFecha] = useState(fechaLocalHoy);
  const [semanaNombre, setSemanaNombre] = useState(`Semana ${entries.length + 1}`);
  const [pesoLordI, setPesoLordI] = useState(() => pesoReferencia(perfilesData, 'lord_i'));
  const [pesoDonaY, setPesoDonaY] = useState(() => pesoReferencia(perfilesData, 'dona_y'));
  const [energiaGym, setEnergiaGym] = useState('Alta');
  const [notas, setNotas] = useState('');

  // Carga inicial, descifrado y fusión con la copia sincronizada
  useEffect(() => {
    async function loadEntries() {
      let localEntries = [];
      const savedSecure = localStorage.getItem(STORAGE_KEY);
      if (savedSecure) {
        if (!cryptoKey) return;
        try {
          const parsedSecure = JSON.parse(savedSecure);
          if (parsedSecure.ciphertext && !parsedSecure.salt) {
            const decrypted = await decryptWithKey(parsedSecure, cryptoKey);
            if (Array.isArray(decrypted)) {
              localEntries = decrypted;
            } else {
              return;
            }
          } else {
            return;
          }
        } catch (e) {
          console.error('Error descifrando bitácora:', e);
          // Hay datos guardados que no se pueden abrir: no sobrescribirlos
          return;
        }
      } else {
        // Fallback a almacenamiento legacy si existía
        try {
          const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
          if (legacy) {
            const parsed = JSON.parse(legacy);
            if (Array.isArray(parsed)) {
              localEntries = parsed.map(item => ({
                ...item,
                peso_lord_i: item.peso_lord_i ?? null,
                peso_dona_y: item.peso_dona_y ?? null
              }));
            }
          }
        } catch {
          // almacenamiento legacy ilegible
        }
      }

      const syncEntries = leerGlobal('bitacora');
      const listaFinal = ordenarEntradas(Array.isArray(syncEntries) ? syncEntries : localEntries);

      isLoadedRef.current = true;
      setEntries(listaFinal);
      setSemanaNombre(`Semana ${listaFinal.length + 1}`);
      if (listaFinal.length > 0) {
        if (listaFinal[0].peso_lord_i != null) setPesoLordI(String(listaFinal[0].peso_lord_i));
        if (listaFinal[0].peso_dona_y != null) setPesoDonaY(String(listaFinal[0].peso_dona_y));
      }
      anotarGlobal('bitacora', listaFinal);
    }

    loadEntries();
  }, [cryptoKey]);

  // Suscripción en vivo a cambios recibidos desde otro móvil
  useEffect(
    () =>
      escucharGlobal('bitacora', (remotas) => {
        if (Array.isArray(remotas)) setEntries(ordenarEntradas(remotas));
      }),
    []
  );

  // Guardado seguro cifrado en localStorage y propagación a sincronización
  useEffect(() => {
    if (!isLoadedRef.current) {
      return;
    }
    anotarGlobal('bitacora', entries);

    async function persistEntries() {
      if (!cryptoKey) {
        return;
      }
      try {
        const encrypted = await encryptWithKey(entries, cryptoKey);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(encrypted));
        // Limpiar clave legacy no cifrada
        localStorage.removeItem(LEGACY_STORAGE_KEY);
      } catch (e) {
        console.error('Error cifrando bitácora para guardar:', e);
      }
    }

    persistEntries();
  }, [entries, cryptoKey]);

  const handleAddEntry = (e) => {
    e.preventDefault();
    const pI = parseFloat(pesoLordI);
    const pY = parseFloat(pesoDonaY);
    if (!Number.isFinite(pI) || !Number.isFinite(pY) || pI <= 0 || pY <= 0) return;

    const newEntry = {
      id: Date.now(),
      fecha,
      semana: semanaNombre,
      peso_lord_i: pI,
      peso_dona_y: pY,
      energia_gym: energiaGym,
      notas: notas.trim() || 'Sin observaciones destacadas.'
    };

    const nextEntries = ordenarEntradas([newEntry, ...entries]);
    setEntries(nextEntries);
    setShowForm(false);
    setNotas('');
    setSemanaNombre(`Semana ${nextEntries.length + 1}`);
  };

  const deleteEntry = (id) => {
    if (window.confirm('¿Eliminar esta entrada de la bitácora?')) {
      setEntries(entries.filter(e => e.id !== id));
    }
  };

  const copiarBitacoraParaChat = () => {
    let texto = `📊 BITÁCORA DE EVOLUCIÓN - LORD.I & DOÑA.Y\n\n`;
    if (entries.length === 0) {
      texto += 'Sin pesajes registrados todavía.\n';
    } else {
      entries.forEach(e => {
        const pI = e.peso_lord_i != null ? `${e.peso_lord_i} kg` : '—';
        const pY = e.peso_dona_y != null ? `${e.peso_dona_y} kg` : '—';
        texto += `[${e.semana} - ${e.fecha}]\n`;
        texto += `• Lord.I: ${pI}\n`;
        texto += `• Doña.Y: ${pY}\n`;
        texto += `• Energía en entrenamiento: ${e.energia_gym}\n`;
        texto += `• Notas/Sensaciones: ${e.notas}\n\n`;
      });
    }

    navigator.clipboard.writeText(texto);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const latest = entries[0] || null;
  const latestPesoLordI = latest?.peso_lord_i != null ? Number(latest.peso_lord_i).toFixed(1) : '—';
  const latestPesoDonaY = latest?.peso_dona_y != null ? Number(latest.peso_dona_y).toFixed(1) : '—';

  return (
    <div className="space-y-6">
      {/* Resumen Biométrico Actual */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Lord.I */}
        <div className="bg-gradient-to-br from-blue-900 to-slate-900 text-white rounded-2xl p-5 sm:p-6 shadow-md border border-blue-800/40">
          <div className="flex items-center justify-between mb-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider bg-blue-500/30 text-blue-200 px-3 py-1 rounded-full">
              <User className="w-3.5 h-3.5" />
              Lord.I
            </span>
            <span className="text-xs text-blue-200 bg-blue-950/80 px-2.5 py-0.5 rounded-full border border-blue-700/50">
              Pauta Renal Preventiva
            </span>
          </div>

          <div className="flex items-baseline gap-3 my-3">
            <span className="text-4xl font-black text-white">{latestPesoLordI}</span>
            {latest?.peso_lord_i != null && <span className="text-lg text-blue-300 font-semibold">kg</span>}
            <span className="text-xs text-blue-300/80 font-medium ml-auto">
              Meta: Recomposición muscular
            </span>
          </div>

          <div className="space-y-1 text-xs text-blue-100/90 pt-3 border-t border-blue-800/60 leading-relaxed">
            <p><strong>Proteína diaria:</strong> 80 - 96 g/día, tope 104 g (solo comida real).</p>
            <p><strong>Protección:</strong> Cero batidos de proteína en polvo ni aminoácidos.</p>
            <p><strong>Cocina:</strong> Cero berenjena, cero cebolla cruda, cero aceitunas, quesos suaves.</p>
          </div>
        </div>

        {/* Doña.Y */}
        <div className="bg-gradient-to-br from-rose-950 to-slate-900 text-white rounded-2xl p-5 sm:p-6 shadow-md border border-rose-900/40">
          <div className="flex items-center justify-between mb-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider bg-rose-500/30 text-rose-200 px-3 py-1 rounded-full">
              <User className="w-3.5 h-3.5" />
              Doña.Y
            </span>
            <span className="text-xs text-rose-200 bg-rose-950/80 px-2.5 py-0.5 rounded-full border border-rose-700/50">
              Pauta Metabólica & Masa Magra
            </span>
          </div>

          <div className="flex items-baseline gap-3 my-3">
            <span className="text-4xl font-black text-white">{latestPesoDonaY}</span>
            {latest?.peso_dona_y != null && <span className="text-lg text-rose-300 font-semibold">kg</span>}
            <span className="text-xs text-rose-300/80 font-medium ml-auto">
              Meta: Superávit calórico y masa magra
            </span>
          </div>

          <div className="space-y-1 text-xs text-rose-100/90 pt-3 border-t border-rose-900/60 leading-relaxed">
            <p><strong>Pauta Proteica y Calórica:</strong> Ración generosa de hidratos + 1 batido proteico diario.</p>
            <p><strong>Micronutrientes Clave:</strong> Yodo y Selenio (salmón, sal yodada, huevos camperos).</p>
            <p><strong>Cocina:</strong> Vegetales bociógenos siempre cocinados; cero picante y cero coles de Bruselas.</p>
          </div>
        </div>
      </div>

      {/* Gráficas de Evolución y Tendencia */}
      <PanelEvolucion entries={entries} />

      {/* Barra de Acciones de Bitácora */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-slate-800">
              Registro Histórico Semanal
            </h3>
            <span className="inline-flex items-center gap-1 text-xs bg-slate-100 text-slate-600 font-medium px-2 py-0.5 rounded-full border border-slate-200">
              <Lock className="w-2.5 h-2.5 text-emerald-600" />
              Cifrado AES-256
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Anota tu evolución cada domingo tras pesarte para ajustar el menú de la semana entrante.
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            onClick={() => setShowForm(!showForm)}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shadow-sm"
          >
            <PlusCircle className="w-4 h-4" />
            {showForm ? 'Cancelar' : 'Nuevo Registro'}
          </button>

          <button
            onClick={copiarBitacoraParaChat}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copiado para el chat' : 'Copiar para el Chat IA'}
          </button>
        </div>
      </div>

      {/* Formulario desplegable para nueva entrada */}
      {showForm && (
        <form onSubmit={handleAddEntry} className="bg-white rounded-2xl border border-emerald-300 p-5 shadow-md space-y-4 animate-fadeIn">
          <div className="flex items-center gap-2 font-bold text-emerald-950 text-sm">
            <Sparkles className="w-4 h-4 text-emerald-600" />
            Añadir Pesaje y Sensaciones Semanales
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Fecha</label>
              <input 
                type="date" 
                value={fecha} 
                onChange={(e) => setFecha(e.target.value)}
                className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Nombre de Semana</label>
              <input 
                type="text" 
                value={semanaNombre} 
                onChange={(e) => setSemanaNombre(e.target.value)}
                className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-blue-900 mb-1">Peso Lord.I (kg)</label>
              <input 
                type="number" 
                step="0.1" 
                placeholder="kg"
                value={pesoLordI} 
                onChange={(e) => setPesoLordI(e.target.value)}
                className="w-full px-3 py-1.5 bg-blue-50/50 border border-blue-200 rounded-lg text-xs font-bold text-blue-900"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-rose-900 mb-1">Peso Doña.Y (kg)</label>
              <input 
                type="number" 
                step="0.1" 
                placeholder="kg"
                value={pesoDonaY} 
                onChange={(e) => setPesoDonaY(e.target.value)}
                className="w-full px-3 py-1.5 bg-rose-50/50 border border-rose-200 rounded-lg text-xs font-bold text-rose-900"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Energía en Gym</label>
              <select 
                value={energiaGym} 
                onChange={(e) => setEnergiaGym(e.target.value)}
                className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
              >
                <option value="Muy Alta">Muy Alta 🔥</option>
                <option value="Alta">Alta 👍</option>
                <option value="Media">Media ⚖️</option>
                <option value="Baja / Cansados">Baja / Cansados 💤</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 mb-1">Notas y Sensaciones</label>
              <input 
                type="text" 
                placeholder="Ej: Nos ha encantado el chili suave; Doña.Y ha subido pesos en hipertrofia..." 
                value={notas} 
                onChange={(e) => setNotas(e.target.value)}
                className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button 
              type="button" 
              onClick={() => setShowForm(false)}
              className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancelar
            </button>
            <button 
              type="submit" 
              className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded-lg shadow-sm"
            >
              Guardar Entrada
            </button>
          </div>
        </form>
      )}

      {/* Lista Histórica */}
      <div className="space-y-3">
        {entries.map((entry) => {
          const pI = entry.peso_lord_i != null ? `${Number(entry.peso_lord_i).toFixed(1)} kg` : '—';
          const pY = entry.peso_dona_y != null ? `${Number(entry.peso_dona_y).toFixed(1)} kg` : '—';

          return (
            <div 
              key={entry.id}
              className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-slate-900 text-sm">{entry.semana}</span>
                  <span className="text-xs text-slate-400 font-mono">({entry.fecha})</span>
                  <span className="text-xs bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded-full">
                    Gym: {entry.energia_gym}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {entry.notas}
                </p>
              </div>

              <div className="flex items-center gap-4 shrink-0 bg-slate-50 p-2.5 rounded-xl border border-slate-100 self-start sm:self-center">
                <div className="text-center">
                  <div className="text-xs uppercase font-bold text-blue-800">Lord.I</div>
                  <div className="text-base font-black text-slate-900">{pI}</div>
                </div>
                <div className="h-6 w-px bg-slate-200"></div>
                <div className="text-center">
                  <div className="text-xs uppercase font-bold text-rose-800">Doña.Y</div>
                  <div className="text-base font-black text-slate-900">{pY}</div>
                </div>
                <button
                  onClick={() => deleteEntry(entry.id)}
                  className="text-slate-400 hover:text-rose-600 p-1 rounded transition-colors ml-1"
                  title="Eliminar registro"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}

        {entries.length === 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500">
            Aún no hay pesajes registrados en la bitácora. Haz clic en <strong>"Nuevo Registro"</strong> para anotar el primer pesaje.
          </div>
        )}
      </div>
    </div>
  );
}
