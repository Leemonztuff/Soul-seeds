/**
 * Utilidad para cargar archivos JSON estáticos del directorio /data con
 * validación de tipo en tiempo de compilación y comprobación en runtime.
 *
 * Úsala para cargar contenido data-driven (especies, incubación, encuentros,
 * tienda, etc.) sin depender de importaciones estáticas que empaquetan todo
 * el contenido en el bundle.
 */

import type { JsonValue } from './types';

/**
 * Carga un archivo JSON desde /data y lo devuelve tipado como T.
 * Lanza un error si el archivo no existe o el contenido no es un JSON válido.
 */
export async function loadJson<T extends JsonValue>(
  path: string
): Promise<T> {
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error(`No se pudo cargar ${path}: ${response.statusText}`);
  }
  const data = (await response.json()) as T;
  return data;
}

/**
 * Carga un archivo JSON sincrónicamente (para entornos de bundler que
 * admiten importaciones de JSON). Se mantiene para compatibilidad con el
 * código existente que ya usa `import ... from '../data/...json'`.
 */
export function loadJsonSync<T extends JsonValue>(path: string): T {
  // Esta función es un placeholder para el bundler; la importación real
  // se resuelve en tiempo de compilación por Vite/esbuild.
  throw new Error(
    'loadJsonSync no está implementada; usa import estática o loadJson()'
  );
}
