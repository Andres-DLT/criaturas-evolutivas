# Criaturas Evolutivas v3.5

**Demo en vivo:** [https://andres-dlt.github.io/criaturas-evolutivas/](https://andres-dlt.github.io/criaturas-evolutivas/)

Secuela biomecánica de [`carreteras-neuronales`](https://github.com/Andres-DLT/carreteras-neuronales) e inspirada en *Evolved Virtual Creatures* (Karl Sims, 1994): **laboratorio visual e interactivo** para aprender cómo la evolución diseña cuerpos, músculos y cerebros desde cero — todo en JavaScript puro sin dependencias externas.

## Experiencia educativa y visual (v3.5)

- **Modo Guiado vs. Laboratorio completo:** arranca con una interfaz limpia enfocada en aprender viendo y tocando; el laboratorio completo (MAP-Elites, filogenia, perturbaciones y Worker +50) queda a 1 clic.
- **5 experimentos guiados en 30 segundos:** física de músculos y gravedad lunar, cerebro con visión láser y cirugía de músculos, comparativa lado a lado **Gen 1 (sin entrenar) vs. Campeona**, adaptación anfibia en Triatlón con diagrama Hildebrand y coevolución en Arena Karl Sims.
- **Genética visual (`Padre A × Padre B → Hijo Mutado`):** diagrama con mini-siluetas anatómicas reales que resalta en ámbar cada mutación al pulsar **`+1 gen paso a paso`**.
- **Leyendas cromáticas, bandas agrupadas en el cerebro (`RITMO` / `CUERPO` / `VISIÓN`) y fichas `? Explicación`** en cada instrumento.
- **Asistente biomecánico en el Editor:** guía en 3 pasos, diagnóstico en vivo (conectividad, músculos, agarre y regla de triangulación de Maxwell) y botón **Reforzar triángulos**.

## Motor científico completo (v3)

1. **Arena Karl Sims de coevolución competitiva (`Modo 4`):**
   - Colisión física real nodo ↔ nodo y nodo ↔ segmento entre dos criaturas y contra un balón elástico.
   - 3 modalidades: **Sumo en Plataforma**, **Rey de la Colina** y **Duelo de Balón**, con **Coevolución armamentista en Web Worker** (Linaje Rojo vs. Linaje Azul) o duelo directo con tu criatura esculpida.
2. **"Mano de Dios" y laboratorio de perturbaciones en vivo (`Modo 1`):**
   - Agarra, levanta o haz tropezar a la criatura en plena carrera directamente con el cursor.
   - Cambia en tiempo real la **gravedad** (`Tierra 1.00g`, `Luna 0.16g`, `Marte 0.38g`, `Hiper-G 2.00g`), el **viento** (`±5 m/s`) y **suelta cajas físicas** sobre la pista.
3. **Hidrodinámica 2D y criaturas anfibias ([`src/physics.js`](src/physics.js)):**
   - Empuje hidrostático de Arquímedes + **arrastre anisotrópico perpendicular a cada enlace** (propulsión real de aleta/remo).
   - Nuevos terrenos **`Estanque (Natación)`** y **`Triatlón Anfibio`** (Tierra → Fosa de agua → Colinas), sumando **6 terrenos** y **3 desafíos olímpicos**.
4. **Instrumento biomecánico "Caja de Cristal" ([`src/renderer.js`](src/renderer.js)):**
   - **3 rayos láser de visión** (`+1.0 m`, `+2.2 m`, `+3.6 m`) proyectados en vivo sobre los obstáculos.
   - **Diagrama de pisadas Hildebrand** en tiempo real con factor de apoyo (*duty factor*) y clasificación automática de marcha (**Trote**, **Galope**, **Salto**, **Natación ondulante**, **Paso peristáltico**).
   - **Cerebro recurrente de 14 sensores** con arcos de memoria Elman, fatiga metabólica y **cirugía en vivo** (clic en `M1..Mk` para paralizar/restaurar cualquier músculo).
5. **Árbol filogenético vivo + MAP-Elites ([`src/evolution.js`](src/evolution.js)):**
   - Registro genealógico de especiación morfológica con mini-siluetas anatómicas clicables para viajar a cualquier ancestro o rama evolucionada, junto a la galería de nichos MAP-Elites y la máquina del tiempo en la curva de fitness.
6. **Mesa de diseño biomecánico (`Modo 2`) y Duelo en pista (`Modo 3`):**
   - Rejilla magnética, simetría, `Ctrl+Z`/`Ctrl+Y`, inspector de masa/agarre/amplitud, prueba de gravedad en vivo, compartir por URL `#creature=...` y exportar/importar JSON.

## Desarrollo y pruebas

```bash
# Evolucionar offline en paralelo las 8 campeonas + 2 linajes Karl Sims
node scripts/evolve_champions.mjs

# Ejecutar la suite completa de pruebas (Node 22+)
npm test
```

## Licencia

MIT © 2026 Andres De La Torre F.
