# AGENTS.md — Guía Operativa y Arquitectura de NutriPlan IA

Este documento es la referencia permanente para cualquier agente de IA que trabaje sobre el repositorio **NutriPlan IA**.

---

## 1. Propósito, Privacidad y Reglas de Seguridad del Repositorio

NutriPlan IA es una aplicación web privada (PWA) y un motor de planificación semanal de menús adaptado a dos perfiles bajo los seudónimos **`Lord.I`** y **`Doña.Y`**.

- **Seudonimización estricta (innegociable):**
  - Usa **exclusivamente** `Lord.I` y `Doña.Y` en código, datos, documentación, commits y PRs.
  - **PROHIBIDO** escribir nombres reales, ubicaciones geográficas concretas, códigos postales o diagnósticos médicos en ningún fichero del repositorio (tampoco en comentarios ni en este `AGENTS.md`).
  - `scripts/audit_bundle.py` escanea `app/dist/` tras cada build para impedir fugas de términos sensibles (ignorando cadenas base64 largas cifradas).
- **Cifrado de producción:**
  - `data/perfiles.json` en claro está en `.gitignore` y **nunca** se sube a Git. Solo se versiona `data/perfiles_encrypted.json`.
  - En producción (`deploy.yml`), `EXIGIR_CIFRADO=1` obliga a que exista el secreto `APP_PASSWORD` para empaquetar `app/src/data/bundle.json` cifrado con AES-GCM 256.

---

## 2. Reglas Dietéticas y Logísticas Innegociables

Antes de añadir o modificar recetas, menús o reglas de compra, verifica estas restricciones (auditadas también por `scripts/verificar_reglas.py`):

### Perfil `Lord.I`
- **Proteína moderada:** rango semanal medio de **80–96 g/día** (`1,0–1,2 g/kg`), tope absoluto de **104 g/día** y **40 g por toma**.
- **100 % comida real:** **PROHIBIDOS** suplementos de proteína en polvo (whey, soja, aislados) o aminoácidos sintéticos.
- **Fuentes preferentes:** pescado (2–3 veces/semana), legumbres, aves y huevo; carne roja y procesada con moderación; sal moderada (sin pastillas de caldo ni exceso de salsa de soja).
- **Cebolla:** **PROHIBIDA fresca o cruda**. Solo permitida si está perfectamente pochada, caramelizada o cocinada.
- **Merienda:** fruta; los postres/tentempiés marcados `apto_lord_i: false` son exclusivos de `Doña.Y`.

### Perfil `Doña.Y`
- **Objetivo:** superávit calórico saludable (**2.100–2.300 kcal/día** de media) para ganancia de masa muscular magra.
- **Micronutrientes clave:** priorizar Yodo y Selenio (salmón fresco, sal yodada, huevos camperos).
- **Vegetales bociógenos (crucíferas):** brócoli, col, coliflor, repollo **SIEMPRE cocinados térmicamente**, nunca crudos.
- **Suplementación:** su batido proteico diario está permitido y contemplado en `data/nutricion_base.json` (solo para ella).
- **Prohibiciones adicionales:** **cero marisco** (crustáceos y bivalvos), **cero coles de Bruselas**, **cero miel directa del bote**, **cero comida picante/chiles**, evitar pechuga de pavo.

### Hogar común y ciclo semanal
- **Prohibiciones comunes:** **cero berenjena**, **cero aceitunas/olivas** (el aceite de oliva virgen extra sí está permitido), **cero quesos fuertes** (azul, roquefort, cabrales, cabra intenso), **cero picante**.
- **Ciclo de sábado a viernes:** `fecha_inicio` en `data/menu_semanal.json` debe ser siempre **sábado** (`AAAA-MM-DD`) y cada entrada de `dias` debe incluir `(dd/mm)` en su etiqueta `dia`.
- **Distribución semanal:**
  - Comida del domingo: toma libre familiar (`receta_id: null`).
  - Comidas de lunes a viernes: `apto_batch_cooking: true` (aptas para tupper y microondas), **cero fritos/rebozados**.
  - Cenas de domingo a viernes: rápidas (**≤ 20 minutos**).
  - Pescado fresco (`salmón`, `dorada`): solo de sábado a lunes.
  - Equilibrio (`data/reglas_semana.json`): pescado ≥ 2 veces, legumbres ≥ 2 veces, ≥ 6 verduras distintas, verdura diaria, moderación de carne roja/procesada/fritos y variedad de recetas.
- **Supermercado:** un único supermercado por compra (Mercadona por defecto; LIDL opcional con estimaciones en `data/precios_lidl.json`). Salmón siempre fresco en lomos, nunca congelado económico.

---

## 3. Arquitectura del Proyecto

```text
nutriPlan/
├── data/                              # Fuente de verdad JSON
│   ├── recetario.json                 # Catálogo de recetas y adaptaciones por perfil
│   ├── nutricion_recetas.json         # Proteína y kcal estimadas por ración y receta
│   ├── nutricion_base.json            # Tomas fijas diarias y límites (Lord.I / Doña.Y)
│   ├── reglas_semana.json             # Grupos por palabras clave y límites semanales
│   ├── despensa_base.json             # Básicos del hogar excluidos de la compra semanal
│   ├── precios_lidl.json              # Referencia estimada LIDL para comparativa en la app
│   ├── perfiles_encrypted.json        # Perfiles médicos cifrados (define el salt común)
│   ├── planificador/ingredientes.json # Reglas ingrediente de receta -> ID Mercadona
│   ├── catalogo/mercadona.json        # Copia cacheada del catálogo Mercadona (1,7 MB)
│   ├── menu_semanal.json              # Semana activa (sábado a viernes)
│   ├── compra_semana.json             # Entrada de artículos de la semana activa
│   ├── lista_compra.json              # GENERADO por generar_lista_compra.py
│   ├── compra_recetas.json            # GENERADO por compra_recetas.py (deltas en app)
│   └── semanas/AAAA-MM-DD/            # Archivo histórico y semanas pre-planificadas
├── scripts/                           # Automatización, planificación, cifrado y auditoría
├── app/                               # PWA React 19 + Vite 8 + Tailwind CSS 3
└── .github/workflows/                 # CI/CD (comprobar.yml, semana.yml, deploy.yml)
```

### Capa de Scripts (`scripts/`)
- `py.js`: wrapper multiplataforma (Windows/Linux/macOS) para lanzar Python 3 con `PYTHONUTF8=1`.
- `mercadona_api.py`: descarga y búsqueda en `tienda.mercadona.es/api` (`sync` / `search`). GitHub Actions no accede en vivo a esa API, por lo que usa `data/catalogo/mercadona.json`.
- `generar_lista_compra.py`: resuelve `compra_semana.json` contra el catálogo (excluyendo prohibidos y marisco en fallback) y genera `data/lista_compra.json` ordenado por pasillos.
- `compra_recetas.py`: traduce cada receta de `recetario.json` a `data/compra_recetas.json` para que la web recalcule envases al cambiar platos (`--comprobar` valida que esté al día; actualmente 108/108 recetas cubiertas).
- `equilibrio_semanal.py`: evalúa las reglas de `data/reglas_semana.json`.
- `verificar_reglas.py`: auditoría médica (prohibiciones, marisco, crucíferas crudas, proteína renal), matemática de ticket, fechas y equilibrio (admite `NUTRIPLAN_DATA_DIR`).
- `planificar_semana.py`: heurística *hill-climbing* que elige 13 tomas respetando historial, coste, equilibrio y batch cooking; genera menú, compra y lista.
- `semanas.py`: archiva la semana saliente y activa (o genera con `--generar`) la correspondiente a la fecha (`Europe/Madrid`).
- `password.js`, `encrypt_perfiles.js`, `build_bundle.js`: cifrado PBKDF2-SHA256 (600.000 iteraciones en nuevos cifrados; retrocompatible con `iterations || 100000` en existentes) + AES-GCM 256. `build_bundle.js` genera `app/src/data/bundle.json` (ignorado en Git).
- `audit_bundle.py`: auditoría forense anti-fugas sobre `app/dist/`.
- `test_paridad.mjs`: verifica paridad exacta entre Python (`equilibrio_semanal.py` / `Compra`) y JS (`equilibrio.js` / `compra.js`), cobertura 100 % de `compra_recetas.json` y persistencia de `globales` en `sync.js`.

### Capa Frontend PWA (`app/src/` y `app/public/`)
- **Arranque, CSP y bloqueo (`App.jsx`, `LockScreen.jsx`, `utils/crypto.js`, `vite.config.js`, `public/theme.js`):**
  - `src/data/bundle.json` se carga en chunk diferido con precarga en segundo plano; pestañas secundarias y modales usan `React.lazy`.
  - No se monta ningún dato en el DOM hasta desbloquear. La `CryptoKey` derivada (no exportable) se guarda en `IndexedDB` (`portal_privado`).
  - Al bloquear (`handleLock`), `guardarBovedaBloqueo(key)` cifra en `nutriplan_boveda` las claves de estado en `localStorage` y las limpia en claro; al desbloquear, `restaurarBovedaBloqueo(key)` las restaura.
  - En producción (`vite build`), `vite.config.js` inyecta `<meta http-equiv="Content-Security-Policy">` estricta sin `'unsafe-inline'` en `script-src` (el tema inicial se carga desde `public/theme.js`).
- **Pestañas principales:**
  1. `CalendarioSemanal.jsx` + `CambiarPlatoModal.jsx` + `TentempiesSemana.jsx` (evaluación de equilibrio en vivo con `utils/equilibrio.js`, buscador al cambiar plato, soporte «comemos fuera» `FUERA = '__fuera__'`, aviso nocturno de descongelar tuppers de jueves/viernes y selector semanal de postres/tentempiés sincronizado con la compra).
  2. `GuiaBatchCooking.jsx` + `PromptBatchModal.jsx` (auto-recálculo directo en cliente del cronograma de Batch Cooking con `recalcularBatch` al cambiar platos, pasos con progreso persistido, Screen Wake Lock y generador opcional de prompt en `utils/promptBatch.js`).
  3. `ListaCompra.jsx` (recálculo de envases en vivo con `utils/compra.js` incluyendo cambios de menú y postres/tentempiés, botón «Se ha acabado» en básicos de `despensa_base.json` con subida directa al pasillo y persistencia global `despensa_agotada`, modo Mercadona/LIDL, «Ya lo tengo», extras).
  4. `Recetario.jsx` + `FichaRecetaModal.jsx` (buscador y filtros combinables).
  5. `BitacoraProgreso.jsx` (sin pesos hardcoded en código fuente; gráficas SVG interactivas de evolución y media móvil de 4 semanas para `Lord.I` y `Doña.Y`, cifradas en `localStorage` con `CryptoKey` y sincronizadas vía `globales.bitacora` en `sync.js`).
- **Estado y sincronización (`utils/semana.js`, `utils/sync.js`, `SincronizarModal.jsx`):**
  - `useEstadoSemanal(nombre, semana, inicial)` liga el estado en `localStorage` a la clave de semana (`cambios`, `tentempies`, `descongelar`, `compra`, `tengo`, `extras`, `batch`) y limpia semanas viejas.
  - `sync.js` implementa un CRDT *Last-Write-Wins* por clave (`{ v, t }`) con `campos` (ligados a la semana) y `globales` (persistentes entre semanas: `bitacora`, `despensa_agotada`), sincronizado cada 30 s vía GitHub Gist secreto cifrado (token con scope `gist` guardado cifrado en `localStorage`) o enlaces `#sync=...` comprimidos con `deflate-raw`.
- **Offline y tema:** Service Worker en `app/public/sw.js` (`portal-v3`, `network-first` en HTML, `cache-first` en assets propios y caché separada `IMG_CACHE` acotada a 80 imágenes externas FIFO); modo oscuro mediante clase `.dark` en `<html>` y overrides en `app/src/index.css`.

### Capa CI/CD (`.github/workflows/`)
- `comprobar.yml` (PR a `main`): `verificar_reglas.py`, `semanas.py comprobar`, `planificar_semana.py --prueba`, `compra_recetas.py --comprobar`, `test_paridad.mjs`, `oxlint`, `vite build` (sin secreto) y `audit_bundle.py`.
- `semana.yml` (sábados `17 0 * * 6` UTC y `workflow_dispatch`): activa o planifica la semana, valida, hace commit a `main` y llama a `deploy.yml`.
- `deploy.yml` (push a `main`, `workflow_dispatch`, `workflow_call`): activa la semana vigente en memoria si falta, valida, regenera `compra_recetas.json`, compila con `APP_PASSWORD` + `EXIGIR_CIFRADO=1`, audita `app/dist/` y publica en GitHub Pages.

---

## 4. Invariantes Críticos al Modificar Código o Datos

1. **Paridad Python ↔ JS obligatoria:**
   - Si modificas lógica de clasificación, medias o reglas en `scripts/equilibrio_semanal.py`, **debes replicar exactamente el cambio** en `app/src/utils/equilibrio.js` (y viceversa).
   - Si modificas el redondeo o cálculo de envases en `scripts/planificar_semana.py`, replica el cambio en `app/src/utils/compra.js`.
   - Comprueba siempre con `npm run paridad`.
2. **Al añadir o editar recetas en `data/recetario.json`:**
   - Añade su entrada en `data/nutricion_recetas.json` (respetando `proteina_max_toma`).
   - Verifica que todos sus ingredientes casan con `data/planificador/ingredientes.json` (si no, `planificar_semana.py` la descartará y avisará).
   - Regenera `data/compra_recetas.json` ejecutando `npm run compra-recetas`.
3. **No editar artefactos generados a mano:**
   - `data/lista_compra.json` se genera con `npm run lista-compra`.
   - `data/compra_recetas.json` se genera con `npm run compra-recetas`.
   - `app/src/data/bundle.json` se genera en `npm run build` / `npm --prefix app run sync-data`.
4. **Cifrado de perfiles:** `data/perfiles_encrypted.json` fija el `salt` compartido con `bundle.json`. Si se re-cifra `perfiles.json`, las sesiones activas en móviles deberán volver a introducir la contraseña.

---

## 5. Comandos de Validación y Flujo de Trabajo

Desde la raíz (`C:\Users\inigo\Desktop\NutriPlan` o raíz del repo):

- `npm run comprobar` → Ejecuta **toda** la batería de validación (reglas médicas, compra por receta, semanas futuras, prueba de planificador, paridad Python ↔ JS, lint `oxlint`, build `vite` y auditoría anti-fugas).
- `npm run verificar` → Solo auditoría médica y de coherencia.
- `npm run paridad` → Solo test de paridad Python ↔ JS.
- `npm run planificar` → Simula la planificación de la semana siguiente sin escribir ficheros.
- `npm run compra-recetas` → Regenera `data/compra_recetas.json`.
- `npm run lista-compra` → Regenera `data/lista_compra.json` desde `data/compra_semana.json`.
- `npm run dev` → Arranca servidor local de Vite (requiere `npm ci --prefix app` previo).

### Flujo Git
- **Nunca hacer push directo a `main`** para cambios manuales de código o datos.
- Crear rama desde `main` actualizado → validar con `npm run comprobar` → commit claro en español → abrir PR contra `main` → esperar a que `Comprobar cambios` (`comprobar.yml`) termine en verde antes de fusionar.
