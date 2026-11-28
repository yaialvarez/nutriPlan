#!/usr/bin/env node
/**
 * Wrapper multiplataforma para ejecutar scripts de Python 3 con salida UTF-8.
 * En Windows usa `python` / `py -3` / `python3` y fuerza PYTHONUTF8=1 para evitar
 * errores de codificación cp1252 con tildes o emojis.
 */

const { spawnSync } = require('child_process');

function detectarPython() {
  if (process.env.PYTHON) {
    return { cmd: process.env.PYTHON, prefix: [] };
  }
  const candidatos =
    process.platform === 'win32'
      ? [
          { cmd: 'python', prefix: [] },
          { cmd: 'py', prefix: ['-3'] },
          { cmd: 'python3', prefix: [] },
        ]
      : [
          { cmd: 'python3', prefix: [] },
          { cmd: 'python', prefix: [] },
        ];

  for (const cand of candidatos) {
    const res = spawnSync(cand.cmd, [...cand.prefix, '--version'], { encoding: 'utf8' });
    const out = `${res.stdout || ''} ${res.stderr || ''}`;
    if (res.status === 0 && /Python 3\./.test(out)) {
      return cand;
    }
  }
  console.error('[!] No se encontró ningún intérprete de Python 3 (prueba a definir PYTHON).');
  process.exit(1);
}

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error('Uso: node scripts/py.js <script_o_flags_python...>');
  process.exit(1);
}

const py = detectarPython();
const res = spawnSync(py.cmd, [...py.prefix, ...args], {
  stdio: 'inherit',
  env: {
    ...process.env,
    PYTHONUTF8: '1',
    PYTHONIOENCODING: 'utf-8',
  },
});

if (res.error) {
  console.error('[!] Error ejecutando Python:', res.error.message);
  process.exit(1);
}
process.exit(res.status ?? 1);
