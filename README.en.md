# Evolving Creatures

[Open the live site](https://andres-dlt.github.io/criaturas-evolutivas/?view=guided&lang=en) · [Documentación en español](README.md) · [Portfolio](https://andres-dlt.github.io/?lang=en)

Explore how body shape, muscle timing and terrain interact to produce locomotion.

## Try it

Observe the same creature on flat ground and on a slope. Keep the body fixed while changing the surface. Compare forward progress and the moments when its feet lose contact.

## How it works

Muscle contractions and ground contact produce movement. Selection rewards what works in the current environment, so performance on a second surface tests whether a successful gait transfers.

## Verify locally

Run `npm test` with Node 22. Start with the physics tests before adjusting the selection rules. A change in contact forces can alter which creatures survive even if selection stays the same.

## Read the source

- [`src/editor.js`](src/editor.js)
- [`src/physics.js`](src/physics.js)
- [`src/evolution.js`](src/evolution.js)
- [`test/creatures.test.mjs`](test/creatures.test.mjs)
