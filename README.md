# Criaturas Evolutivas

Secuela biomecánica de [`carreteras-neuronales`](https://github.com/Andres-DLT/carreteras-neuronales):
un motor de **física 2D de masas, huesos y músculos actuados** combinado con
**neuroevolución conjunta de cuerpo y cerebro**, un **editor interactivo** para esculpir
tu propia criatura y un **modo carrera** cara a cara contra la campeona evolucionada.

**▶ Juega y evoluciona en vivo: https://andres-dlt.github.io/criaturas-evolutivas/**

## Tres modos integrados

1. **Evolución en Vivo**: observa correr en paralelo a la generación actual sobre *Pista
   Plana*, *Colinas Suaves* o *Escalones*, inspecciona las activaciones de la red neuronal
   locomotora en tiempo real, acelera hasta `8×` o salta `+10 generaciones` en modo turbo.
2. **Esculpir Criatura (Editor)**: coloca nodos de masa, conecta **músculos** (naranja) o
   **huesos rígidos** (gris) o parte desde 4 plantillas (*Cuadrúpedo*, *Bípedo*, *Oruga*,
   *Saltador*) y entrena su cerebro en el navegador manteniendo exactamente tu anatomía.
3. **Carrera vs. Campeona**: duelo en pista de 35 metros entre tu creación recién
   entrenada y la campeona pre-evolucionada del terreno activo.

## Uso local y pruebas

```bash
npm test              # estabilidad física, determinismo genético, campeonas y DOM/i18n
npm run evolve-champions  # regenera data/champions.json
npm run serve         # abre http://localhost:8770
```

## Licencia

[MIT](LICENSE) — © 2026 Andres De La Torre F.
