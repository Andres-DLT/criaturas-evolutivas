# Criaturas Evolutivas v4

**Demo en vivo:** [https://andres-dlt.github.io/criaturas-evolutivas/](https://andres-dlt.github.io/criaturas-evolutivas/)

Secuela biomecánica de [`carreteras-neuronales`](https://github.com/Andres-DLT/carreteras-neuronales) e inspirada en *Evolved Virtual Creatures* (Karl Sims, 1994): **laboratorio visual e interactivo** de neuroevolución, vida artificial abierta y física tridimensional real — sin instalación y 100% en el navegador (ES / EN, Claro / Oscuro).

## Novedades de v4 (Vida Artificial + Biomecánica Avanzada + Laboratorio 3D)

1. **Plasticidad Hebbiana en vida ([`src/physics.js`](src/physics.js), [`src/evolution.js`](src/evolution.js)):**
   - Regla sináptica local evolvible (`eta, a, b, c`) que reajusta los pesos `deltaW2` *durante la vida de la criatura* (efecto Baldwin) y acelera la compensación cuando paralizas un músculo (`M1..Mk`).
   - Las sinapsis que se adaptan en vivo brillan en **ámbar dorado** dentro del cerebro caja de cristal junto a la métrica `|Δw|`.
2. **Cuerpo blando hidrostático y Biomas multimaterial:**
   - Presión hidrostática interna sobre la envolvente convexa para conservar volumen y resistir aplastamiento.
   - Nuevo terreno **`Biomas (Hielo · Barro · Trampolín)`** combinando fricción glacial (`0.08×`), lanzamiento elástico y arrastre viscoso.
3. **Atlas 5×5 MAP-Elites + Pool Multi-Worker de Islas Evolutivas ([`src/worker_pool.js`](src/worker_pool.js)):**
   - Mapa de calor interactivo de 25 nichos (*Complejidad morfológica × Eficiencia energética*) con mini-siluetas clicables.
   - **`+50 gen (Multi-Worker)`** lanza hasta 4 Web Workers paralelos en islas independientes y fusiona sus élites, nichos y Atlas 5×5.
4. **Modo 5 — Ecosistema Vivo ([`src/ecosystem.js`](src/ecosystem.js)):**
   - Mundo continuo de Vida Artificial sin función de fitness fija: brotes energéticos regenerativos, **Herbívoros** vs. **Depredadores**, gasto metabólico real, **nacimientos con mutación topológica** al superar el umbral de energía, reciclaje de nutrientes al morir, *Mano de Dios* (clic para sembrar comida o arrastrar criaturas) y **gráfica poblacional Lotka-Volterra** en tiempo real.
5. **Modo 6 — Laboratorio 3D Real ([`src/physics3d.js`](src/physics3d.js), [`src/renderer3d.js`](src/renderer3d.js)):**
   - Motor físico 3D real `(x, y, z)` con equilibrio lateral (*pitch* y *roll*), 12 sensores propios 3D y visor interactivo en **Three.js** local (`vendor/three.min.js`).
   - 3 arquetipos 3D preevolucionados (**Cuadrúpedo 3D**, **Trípode 3D**, **Hexápodo 3D**), botón **`Empuje lateral Z`** para probar recuperación de equilibrio, evolución **`+10 gen 3D`** en Web Worker y **`Extruir mi criatura 2D → 3D`** directo desde el Escultor.

## Experiencia educativa visual y motor base (v3.5)

- **Modo Guiado vs. Laboratorio completo:** revelación progresiva con **6 experimentos guiados**, comparativa **Gen 1 vs. Campeona**, genética visual **`Padre A × Padre B → Hijo Mutado`**, fichas **`? Explicación`** en cada instrumento y asistente biomecánico (regla de Maxwell) en el Escultor.
- **Hidrodinámica 2D (Estanque y Triatlón Anfibio)**, **diagrama de marcha Hildebrand**, **árbol filogenético clicable**, **Arena Karl Sims** (Sumo, Rey de la Colina, Duelo de Balón) y exportación/importación JSON + URL `#creature=...`.

## Desarrollo y pruebas

```bash
# Evolucionar offline en paralelo las 9 campeonas 2D (con Atlas 5×5), Arena Karl Sims y 3 campeonas 3D
node scripts/evolve_champions.mjs

# Ejecutar la suite completa de pruebas (Node 22+)
npm test
```

## Licencia

MIT © 2026 Andres De La Torre F.
