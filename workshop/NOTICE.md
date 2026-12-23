# Design workspace attribution

The AD5X Design workspace began from the open-source **Sculpo** browser-based solid modeller and has been substantially modified for the built-in Creality Print workflow, practical 3D-printing tools, native Prepare handoff, organizers, enclosures, electronics jigs, component cut-outs, fixtures and other project-specific features.

Upstream Sculpo:

https://github.com/jwapps-app/sculpo

Sculpo is licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)**. This repository also uses AGPL-3.0 for the fork as a whole; see the root `LICENSE.txt`.

The Design workspace also uses third-party npm packages recorded in `package-lock.json`. In particular, `vendor/manifold/` contains a Manifold v3.5.1 WebAssembly build compiled without dynamic execution for the application's Content Security Policy. The corresponding `manifold-3d` package is recorded as **Apache-2.0** in the lockfile.

This notice is for attribution and provenance. Individual third-party files remain subject to their applicable upstream licences.

## Brutal Slicer Workshop, modified 2026-12-20

Workshop CAD is based on AD5X Design by OrryZA1 and Sculpo by jwapps-app.

Based on https://github.com/OrryZA1/CrealityPrint-AD5X-Community/tree/820d4226aa95fb45205bd84e8639f27bda3da673/design
and its Sculpo upstream. Modifications include the desktop interface, offline host, local faceted STEP and clamp evaluation, component references, editable part transfers, shared plate templates, in-place editing, plate validation and additional tests. The separate loopback bridge is a new implementation of the public native interface. The Workshop derivative is supplied under AGPL-3.0. See Notices/Workshop AGPL-3.0.txt and the corresponding source in Source.zip.
