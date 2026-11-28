// Aplica el tema antes de pintar para evitar un destello claro en modo oscuro
try {
  var t = localStorage.getItem('nutriplan_tema') || 'auto';
  if (t === 'oscuro' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)) {
    document.documentElement.classList.add('dark');
  }
} catch {
  // sin almacenamiento local
}
