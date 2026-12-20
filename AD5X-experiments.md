# AD5X experiments

Open **AD5X comparison.html** in the extracted [Windows release](https://github.com/kaimeowkai/BrutalSlicer/releases/tag/v0.7.0) or the source folder. The comparison runs offline. Its documentation link opens only on request.

## Where early changes run out of room

The [infill study](Infill-study.csv) uses one row per plate and allowed infill type. Each example uses an assumed 5 mm feed to first tint, a 5 mm³ blend and ±0.5 mm feed error. None of the 324 plates fit all changes under these assumptions. This observation concerns these models and parameters only.

- In every one of the 216 flat layouts at least one change lacked adjacent infill. Another 27 of 108 upright layouts had the same issue. Even allowing internal solid infill left at least one change with zero room in the same 243 jobs.
- Of the remaining 81 designs with some room at every switch, even the highest minimum was only 4.446 mm³. The example requires about 7.405 mm³ including uncertainty. The slicer cannot infer the measured transition length from the cutter location alone.
- Separately, a 100,000-event synthetic four-channel sequence with decimal feeds tested all twelve directed pairs. The checker recomputed both margins, distances and neighboring overlap for every accepted cut and verified that the original inputs stayed unchanged. 55,654 fit this synthetic scenario, 25,186 lacked room, 18,060 lacked feed or timing space, and 1,100 overlapped a previous change.

## Keeping the tower while redirecting material

The [tower study](Tower-study.csv) uses four adjacent 14 × 14 × 5 mm PLA blocks, 12 process presets, two machine purge settings, two infill orders and two infill diversion settings. The tower stays on. Automatic placement passed 88 cases. The remaining eight at 0.25 mm nozzle and 0.12 or 0.14 mm layer height were rejected with the tower outside the build area. Retrying those at a different tower position produced eight valid slices. No generated job was sent. That position is specific to these test blocks.

For the 0.4 mm nozzle and 0.20 mm layer height, all eight results showed 75 changes. The stock configuration stayed at 7.31 g across infill settings. When the slicer handled the purge in the tower, allowing infill reduced 10.60 g to 10.32 g, or 10.31 g with infill first. These figures exclude printer-controlled waste. The setting simulates the [Z-Mod project's recommended tower workflow](https://github.com/ghzserg/zmod/blob/main/docs/en/AD5X.md) at the slicer level only. The printer was never modified. These measurements do not show whether Z-Mod would reduce total waste.

## Software checks

The separate-color test using a 12 mm, 2 mm pitch threaded bolt and nut refused a 0.15 mm inset on the threaded shaft. At zero inset it generated two single-color plates with zero in-print changes. The original threaded objects were unchanged. Physical fit remains untested.

The local comparison ran in Windows WebView2 at 390, 895 and 1,230 pixel widths. All 324 batch cases, 576 face trials, 96 tower cases and 8,820 switches were checked. The two infill modes reproduced 797 and 3,475 modeled fits. Input validation, segment selection, next fit, reset, light and dark styling were exercised. The network, camera observer, theme, CAD geometry, printer preset bundle and wireframe logo files checked against version 0.6.0 matched.

