import React, { useState, useEffect, useRef } from 'react';
import { 
  User, 
  PlusCircle, 
  Copy, 
  Check, 
  Trash2, 
  Sparkles, 
  Lock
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
