# Criaturas Evolutivas · v4

**[Abrir el laboratorio](https://andres-dlt.github.io/criaturas-evolutivas/)** · [Ficha en el portafolio](https://andres-dlt.github.io/?lang=es&q=criaturas-evolutivas) · [English guide](README.en.md)

Prueba la misma criatura en terreno plano y en una pendiente. El movimiento resulta de las contracciones de sus músculos y del contacto del cuerpo con el suelo. Al variar el terreno puedes comprobar por qué una forma eficaz en una pista puede fracasar en otra.

[Código](#guía-del-código) · [Inicio local](#ejecutar-y-validar) · [Qué evoluciona y qué se aprende en vida](#qué-evoluciona-y-qué-se-aprende-en-vida) · [Pistas de investigación](#pistas-de-investigación)

[Algoritmo evolutivo](src/evolution.js) · [Motor físico](src/physics.js) · [Pruebas](test/creatures.test.mjs)

**¿Qué forma de cuerpo elegiría una red neuronal si también pudiera cambiar sus piernas?** En este laboratorio, cada criatura hereda una anatomía y un controlador. Las dos cosas pueden mutar. Al cambiar el terreno o premiar el salto en vez de la velocidad, cambias qué diseños tienen ventaja.

El proyecto amplía el experimento de [Carreteras Neuronales](https://github.com/Andres-DLT/carreteras-neuronales) e incorpora ideas de *Evolved Virtual Creatures* de Karl Sims (1994). Está pensado para que estudiantes y desarrolladores puedan observar y poner a prueba la neuroevolución en el navegador. La interfaz ofrece español e inglés y temas claro y oscuro.

## Guía del código

El cuerpo se diseña en [`src/editor.js`](src/editor.js), el movimiento se simula en [`src/physics.js`](src/physics.js) y la selección ocurre en [`src/evolution.js`](src/evolution.js). Conserva el mismo cuerpo inicial al comparar dos cambios de física.

### Comprobación práctica

Para distinguir aprendizaje de evolución, anota la generación y la distancia antes de iniciar una prueba. Compara individuos dentro de la misma generación y después entre generaciones. Si compartes el experimento, comprueba qué ajustes conserva la URL al abrirla en otra pestaña.

## Primer experimento · Dos maneras de desplazarse

1. En el laboratorio 2D, conserva el mismo terreno y desafío durante la prueba. Anota la generación y observa qué músculos se contraen al tocar el suelo.
2. Pulsa **+10 gen** y espera a que avance el contador. Activa **Gen 1 vs. Campeona**. Compara las siluetas y el ritmo de apoyo. ¿La nueva criatura avanza más con la misma cantidad de patas?
3. Abre el laboratorio completo y explora el **Atlas 5×5 MAP-Elites**. Elige dos casillas ocupadas de columnas distintas. Las columnas agrupan criaturas por número de masas y las filas por eficiencia energética.
4. Si hay pocas casillas, prueba **+50 gen (Multi-Worker)**. El atlas conserva la mejor candidata encontrada en cada casilla. Una casilla vacía indica que la búsqueda aún no ha registrado un diseño de ese tipo.

El contador confirma que se evaluaron generaciones. El récord puede quedar igual. Para comparar dos estrategias de entrenamiento, repite varias corridas con el mismo desafío, terreno y presupuesto de evaluación.

## Qué evoluciona y qué se aprende en vida

```mermaid
flowchart LR
  A["Genoma de cuerpo y red"] --> B["Sensores y contracción muscular"]
  B --> C["Movimiento a 60 pasos por segundo"]
  C --> B
  C --> D["Objetivo y energía"]
  D --> E["Selección, cruce y mutación"]
  E --> A
  D --> F["Atlas de élites"]
```

**Dentro de una vida**, el [motor 2D](src/physics.js) aplica fuerzas sobre masas conectadas por enlaces y músculos. El cerebro recurrente recibe señales sensoriales y controla las contracciones. Si está activa la plasticidad hebbiana, una regla local con parámetros heredables (`eta, a, b, c`) modifica los pesos efectivos mediante `deltaW2`. Paraliza un músculo y observa las conexiones ámbar y la magnitud `|Δw|`. Una variación en los pesos muestra adaptación sináptica. Para comprobar si ayuda a caminar, compara también el desplazamiento.

**Entre generaciones**, [el algoritmo evolutivo](src/evolution.js) evalúa las criaturas, preserva élites y produce descendencia. La [evaluación](src/physics.js) de velocidad pondera la distancia final y el máximo avance, suma una bonificación limitada por eficiencia y descuenta el gasto energético. En salto alto interviene la altura máxima. En salto largo cuenta la distancia recorrida en el aire. Una campeona destaca bajo condiciones concretas.

**Al explorar en paralelo**, el [grupo de Web Workers](src/worker_pool.js) distribuye la búsqueda entre hasta cuatro islas. Al terminar combina las élites y los archivos de diversidad. En el atlas, una candidata reemplaza a la anterior cuando mejora su puntuación dentro de la misma casilla. Así se conservan soluciones de formas distintas.

## Pistas de investigación

| Pregunta | Prueba en el laboratorio | Implementación |
| --- | --- | --- |
| ¿Qué hace estable a un cuerpo? | Usa el Escultor, consulta la regla de Maxwell y compara la estructura con una variante blanda. La presión interna actúa sobre la envolvente convexa. | [Editor](src/editor.js) y [física 2D](src/physics.js) |
| ¿Cambia la marcha con el medio? | Compara el diagrama de Hildebrand en Biomas (hielo, barro y trampolín), Estanque y Triatlón Anfibio. | [Visualización 2D](src/renderer.js) |
| ¿Cómo se hereda una estructura? | Sigue el árbol filogenético y la vista Padre A × Padre B → Hijo mutado. El modo guiado incluye experimentos y explicaciones por instrumento. | [Interfaz](src/app.js) y [genética](src/evolution.js) |
| ¿Qué ocurre cuando hay un rival? | En la Arena Karl Sims, prueba sumo, rey de la colina y duelo de balón. | [Evaluación de duelos](src/physics.js) |
| ¿Qué pasa sin una puntuación fija? | En el Ecosistema Vivo, siembra alimento o arrastra criaturas. Sigue herbívoros, depredadores, nacimientos y muertes en la gráfica poblacional. | [Metabolismo y recursos](src/ecosystem.js) |
| ¿Se mantiene el equilibrio en tres dimensiones? | Extruye un diseño 2D o carga un cuadrúpedo, trípode o hexápodo. Aplica **Empuje lateral Z** y compara con **+10 gen 3D**. | [Física 3D y 12 sensores](src/physics3d.js) y [visor Three.js](src/renderer3d.js) |

Puedes exportar e importar una criatura como JSON o compartirla mediante una URL con `#creature=…`. El enlace permite inspeccionar el diseño. Para reproducir la evaluación, anota también el terreno, el desafío y la duración. La física simplifica la biomecánica y sus resultados se refieren a este simulador.

## Ejecutar y validar

Desde la raíz, con Node.js 22 o posterior, npm y Python 3, ejecuta los siguientes comandos. El visor Three.js está incluido en el repositorio.

```bash
npm test
npm run serve
```

Abre [localhost:8770](http://localhost:8770). Si Python se ejecuta como `python`, puedes servir el sitio con `python -m http.server 8770`.

Las [pruebas de Node](test/creatures.test.mjs) ejercitan el motor físico, mutaciones y diversidad, la arena, el ecosistema, la extrusión y evolución en 3D, la codificación de criaturas y la coherencia de los datos precalculados. La comparación visual de las marchas se realiza en el navegador.

### Regenerar las campeonas

El sitio ya incluye [las campeonas](data/champions.json). El siguiente comando opcional ejecuta la [búsqueda fuera del navegador](scripts/evolve_champions.mjs) y **reescribe ese archivo** con las nueve campeonas 2D, los atlas, la arena y tres campeonas 3D.

```bash
npm run evolve-champions
```

## Licencia

[MIT](LICENSE) © 2026 Andres De La Torre F.
