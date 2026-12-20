# Verification notes for 0.7.0

## AD5X changes in 0.7.0

The standard prime tower is still the default. No firmware, printer control, upload or early-cut instruction is part of the test procedure.

### Production paths on stock profiles

- [Face trials](AD5X-Face-Tests.csv) cover 576 local slices across four stock nozzle diameters, three process presets per diameter, four shapes, six bed faces and two tower modes. All passed file and tool checks. For a 48 × 18 × 4 mm four-stripe block at a 0.4 mm nozzle and 0.20 mm layers, putting the left face on the bed reduced 60 switches to 3. Slicer mass rose from 6.37 g to 6.85 g with a tower. The crossover is about 0.0084 g of additional chute waste per avoided change. This calculation excludes changes in startup waste.
- [Batch trials](AD5X-Group-Tests.csv) cover 324 slices in 108 matched groups. All passed file, color, wall and placement checks. Every group used the same number of switches for one flat sample or four identical flat copies on one plate. Turning the copies onto their ends reduced the total to one, two or three switches for two, three or four colors respectively. With a tower, all 36 flat batches used less sliced material than four separate jobs. Across all strategies, 76 of 108 on-edge batches used less sliced material than four separate flat jobs.
- In the integrated desktop test, four flat prints at a 0.16 mm layer override required 288 changes in total. The four-copy plate required 72 flat or 3 turned on edge. The estimated masses were 29.16 g, 15.68 g and 14.76 g, excluding unreported chute waste. A similar design with surface paint increased from 66 to 201 changes when turned. Each tall stripe assembly had just 72 mm² of contact. The estimates do not establish adhesion or strength.
- Independent single-color plates preserved the original design. The four test jobs each contained the assigned color, no in-print tool changes and no prime tower. The optional inset test reduced a 12 mm width to 11.7 mm at 0.15 mm per side. Startup purging, fit and assembly require physical checks.

### Early timing model

Let the planned color boundary be zero, and measure position along model deposition in cubic millimeters. A candidate first tint at y with blend B and error U occupies [y − U, y + B + U]. With measured lead L, the hypothetical cut is at y − L. Convert raw lead and uncertainty from filament length using πd²/4. The event must fit between the end of the previous visible feature and the next one, and the cut must occur in the old run after the preceding blend has settled. A forward pass checks consecutive windows. A backward pass moves feasible tint positions toward the intended color boundaries. After a failure the model assumes a clean reset. The number of fallback changes is a scenario estimate.

The parser subtracts retraction repayments and counts deposited E, excluding custom extrusion and tower moves. Travel adds no volume. Only uninterrupted sparse infill counts by default. The optional estimate includes explicitly labeled internal solid infill after layer one. It can show through thin skins. The preview provides line and layer coordinates, handles XY center-offset arcs with valid geometry and omits unavailable arc positions.

- The numerical test compared 20,000 generated integer schedules with exhaustive cut enumeration. Every feasibility result agreed. Of these synthetic cases 5,837 admitted an all-fit schedule.
- A separate replay cross-checked 324 generated files, their weights and 8,820 actual switch events against the independent Python slicer harness. Of these changes 4,007 had no neighboring sparse infill at all. Including internal solid infill expanded 2,880 windows and left 1,350 changes with no room.
- Each row below applies the same hypothetical lead, blend and error to every direction. These values have not been measured on an AD5X. They illustrate sensitivity only.

| Lead (mm) | Blend (mm³) | ± error (mm) | Sparse fits | Including internal solid |
| ---: | ---: | ---: | ---: | ---: |
| 0.5 | 0.2 | 0.02 | 4813 | 7470 |
| 5 | 5 | 0.5 | 797 | 3475 |
| 10 | 15 | 0.5 | 0 | 2019 |
| 20 | 30 | 1 | 0 | 847 |
| 40 | 60 | 2 | 0 | 84 |

### Firmware and engineering limits

The observed stock AD5X profiles emit tool selections and do not provide an independently verified switch that cuts early, resumes extrusion using the outgoing color and bypasses the chute. Omitting a tower cannot establish that internal purging stopped. The simulator changes neither the original file nor printer behavior. First tint, final tint, pressure recovery and translucency require actual measurement. The physical cutter-to-nozzle dimension alone is insufficient.

The optional PC helper pins the standard AD5X file for [Z-Mod 1.7.8](https://github.com/ghzserg/zmod/releases/tag/1.7.8). Release metadata was checked separately. Local tests covered valid sample bytes, a wrong digest, short and oversized data, changed metadata, unauthorized redirects and cancellation. No firmware payload was downloaded, run or bundled in testing. The live download and printer setup are unverified. Read the [installation requirements](https://github.com/ghzserg/zmod/blob/main/docs/en/Setup.md) and [AD5X purge settings](https://github.com/ghzserg/zmod/blob/main/docs/en/AD5X.md). Skipping a chute purge does not by itself address mixed plastic or pressure recovery.

## Retained 0.6.0 checks



The local verification build runs separately from the installed workspace. The checks use offline slicer processes and simulated printer replies. They do not start a physical print, operate a cutter, change firmware or publish a release.

## Slicing and model checks

- The integration suite exercises CAD, camera fixtures, material assignments, toolpaths, settings, color painting, threads, menu actions, controls and themes. An offline reader pass opened and indexed 1,075 previously sliced machine/nozzle fixtures. This is a reader regression, not a new 1,075-printer physical test.
- All 180 special bed outlines or exclusion profiles built nonempty printable regions. A 633-layer fixture supported a height search at 50 mm, selected the nearest layer, converted to inches and advanced one layer.
- Two screen points 36 mm apart displayed 1.4173 inches. Directional cuts along X, Y and Z preserved the expected material volumes. A measured 50 mm cut on an existing shelf model produced a 220 × 213.89 × 121.11 mm remainder. Its computed volume was 539330.6704 mm³ versus 539330.6687 mm³ for the earlier independently prepared recovery mesh. No shelf project is distributed.
- A seven-channel assembly reopened with the correct assignments and volume. A painted four-color slice imported as meshes. An existing 3MF fixture's support blocker was excluded. Import reads supported geometry and ignores embedded project instructions.
- Tests also covered raised text, an engraved bundled typeface, a filled SVG with an inner hole, circular and linear copies, a grid, arrangement, Undo, a multi-plate save/load round trip, local cancellation, preset comparison, cost estimates and a simulated spool shortage.
- A batch of eight plates sliced through the desktop interface. Six were generated calibration shapes. The threaded fixture checked three nut clearances at a fixed 2 mm pitch. Fit, strength, bleed and other physical results still require prints.

## Four-color trials

All scripts use small synthetic samples. Rows correspond to specific combinations of nozzle, process, assigned PLA presets and strategy. Several rows share the same printer.

| File | Cases | Outcome |
| --- | ---: | --- |
| [AD5X PLA](AD5X-PLA-Tests.csv) | 630 | All passed across four nozzle sizes and three strategies |
| [Bambu and Creator 5 mixed PLA](Multihead-PLA-Tests.csv) | 2,168 | 1,720 passed, 445 temperature combinations were rejected and three X2D 0.2 mm trials were rejected for right-nozzle grouping |
| [Bambu and Creator 5 same PLA](Multihead-Same-PLA.csv) | 336 | All passed using one profile for four colors |
| [AD5X infill and support flags](AD5X-Flush-Tests.csv) | 72 | 36 paired slices toggling two flush settings together |

The 36 flag pairs reported identical grams within each pair. The 24 towerless pairs also produced identical digests of trimmed G, M and T commands. Tower-enabled commands differed. This simple sample had no supports. The experiment cannot establish support-specific effects, real IFS purge mass or physical color quality.

A slicer rejection remains visible in the results. No material limits were relaxed. The early-cut comparison evaluates a measured lead in raw filament millimeters and a transition volume in mm³ using the incoming channel's cross-section. Only uninterrupted leading sparse infill counts. At most 100,000 switches per slice are analyzed. This is a planning aid. No independent cutter command has been validated.

## Earlier 0.5.1 checks




The desktop integration suite runs in a separate WebView profile and uses simulated printer responses. No cutter, motor, heater or filament feeder was driven. No manufacturer firmware or editor was updated.

## Color and movement checks

- A painted four-body sample exercised a continuous brush stroke, erasing, a plane, a band, clear and undo. The test checked that the four output material regions preserved total solid volume. The AD5X slice contained T0 through T3.
- The three-way comparison checked that towerless G-code still selected all four tools and omitted the prime tower. The generated infill-first result reported positive leading sparse infill capacity. The move locator and source line agreed for a test input. The supplied test values were synthetic and do not establish any physical cutter distance.
- In a separate four-color coupon, the 0.4 mm AD5X profile estimated 13.00 g with a tower and 7.76 g without it, with 90 switches either way. The first feature was sparse infill after 64 switches with infill first. The amount of printer-controlled flushing remains unknown.
- The multicolor test table covers 68 combinations. It checks the G-code checksum, machine name, nozzle dimensions, tool selection and expected filament colors. H2C and H2D also received manual routing tests. Physical hotend placement and color quality remain unverified.

## Compatibility checks

The app verifies the checksums of packed presets. On this computer the two 0.25 mm Creator 5 material overrides are read from installed Flash Studio files only if their digests match. The source bundle omits those files. No scripts are accepted from these overrides.

The importer handles the known nozzle diameter, printer notes, high flow and single-extruder multi-material conditions for the added Prusa process presets. It rejects unrecognized conditions. It recognizes single-string material references and standardizes the origin label for bundled profiles. No unsafe height or retraction limit was substituted to force a failing test to pass.

A successful slice is evidence of slicer and preview compatibility for the tested sample. It cannot establish bed clearance, firmware support, material suitability or network transfer. Check the feature comparison and printer report before using an unfamiliar combination.

