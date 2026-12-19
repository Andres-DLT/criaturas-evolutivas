# Criaturas Evolutivas v2

**Demo en vivo:** [https://andres-dlt.github.io/criaturas-evolutivas/](https://andres-dlt.github.io/criaturas-evolutivas/)

Secuela biomecánica de [`carreteras-neuronales`](https://github.com/Andres-DLT/carreteras-neuronales): motor de **física 2D de masas y músculos** con normales de superficie y colisión contra caras verticales, **neuroevolución topológica + MAP-Elites** en Web Worker, **mesa interactiva para esculpir criaturas** y **caja de cristal neuronal** — todo en JavaScript puro sin dependencias externas.

## Qué incluye v2

- **Física 2D biomecánica ([`src/physics.js`](src/physics.js)):**
  - Integración simpléctica sub-muestreada, resortes Hooke + amortiguamiento viscoso, **normales reales de superficie** en colinas y **colisión frontal contra paredes verticales** en escalones y vallas.
  - **Masa y agarre (fricción goma/deslizador)** configurables por nodo, eficiencia energética (`m/J`), vectores de reacción en el suelo y estela del centro de masa.
  - **12 sensores proprioceptivos y de terreno hacia adelante** (`+1.0 m`, `+2.2 m`, `+3.6 m`), además de **4 terrenos** (`llano`, `colinas`, `escalones`, `obstaculos`) y **3 desafíos olímpicos** (`Velocidad 35 m`, `Salto de Altura`, `Salto de Longitud`).
- **Neuroevolución topológica y MAP-Elites ([`src/evolution.js`](src/evolution.js) + [`src/worker.js`](src/worker.js)):**
  - Cruce (*crossover*) entre padres y **mutación estructural real**: añadir/eliminar masas, crear nuevos enlaces y convertir hueso ↔ músculo ajustando las filas de la red neuronal en vuelo.
  - **Galería de especies / nichos (MAP-Elites):** Compacta (`≤4`), Equilibrada (`5–6`), Articulada (`≥7`) y Eco-Eficiente.
  - Entrenamiento en segundo plano mediante **Web Worker** (`+10 gen`, `+50 gen` y entrenamiento progresivo en vivo de tu criatura sin congelar la interfaz).
- **Caja de cristal interactiva ([`src/renderer.js`](src/renderer.js)):**
  - Pasa el cursor por cualquier neurona de entrada o salida para ver su lectura y resaltar el músculo exacto en la criatura; **haz clic en `M1..Mk` para paralizar o restaurar un músculo en vivo**.
  - **Máquina del tiempo evolutiva:** haz clic en cualquier generación de la curva de fitness para reproducir al instante a su líder histórico.
- **Editor de criaturas y Duelo ([`src/editor.js`](src/editor.js)):**
  - Deshacer/Rehacer (`Ctrl+Z`/`Ctrl+Y`), rejilla magnética, simetría especular, inspector de masa/agarre/amplitud por pieza, **prueba de gravedad en vivo**, **compartir por URL (`#creature=...`)** y exportar/importar JSON.
  - Entrena tu diseño en vivo, compite cara a cara contra la campeona pre-evolucionada y usa **Seguir entrenando (+25 gen)** para la revancha.

## Desarrollo y pruebas

```bash
# Evolucionar offline las 6 campeonas v2 en paralelo (worker_threads)
node scripts/evolve_champions.mjs

# Ejecutar la suite de pruebas (Node 22+)
npm test
```

## Licencia

MIT © 2026 Andres De La Torre F.
