# Brutal Slicer for Android 2.0.0-alpha1

This native preview installs alongside the original app. Its profiles, queue, printer connections and settings are separate. It targets Android 9 and newer on arm64-v8a and x86_64. Use a device with OpenGL ES 3. First use of the editor extracts the bundled resources.

## Try it without a printer

1. Open Studio and choose a small STL. Wait for the plate to appear. If prompted about an interrupted session, only discard work you no longer need.
2. Check the printer, nozzle and material. The initial setup selects Flashforge AD5X 0.4 mm, Generic PLA and 0.20 mm Standard with 15% grid.
3. Turn on **Tree supports** for overhangs. The bundled process defaults use slim hollow trees on the build plate only. Leave supports off for self-supporting models. Imported projects and saved overrides may supply different settings, so check Edit.
4. Tap **Slice plate** and inspect the layers. Check the first layer, including clearance from the front prime strip, brim, supports and purge tower. Check tree roots and coverage.
5. Tap **Add to queue**, **Review plate**, then **Save 3MF to phone**. Adding a plate does not start a print.

Use the setup guide for LAN Only mode and pairing. Direct transfer expects one sliced AD5X plate at a time. Check the physical printer, nozzle, spools and empty bed before confirming. The file checks cover selected metadata, checksum and front priming conditions. They cannot validate every move. Keep the app open during transfer.

## Test scope

The signed preview ran on x86_64 Android 12 and 17 emulators with host graphics. Android 12 exported a 139-layer overhang test with first-layer supports, support interface, the 35 expected tree values, 15% grid and the front prime strip at Y1.5 and Y1.1. Android 17 queued a 20-layer solid with supports disabled. An earlier build of this preview transferred a plate to the included local simulator. No real printer received a test.

Software-rendered emulators exited during earlier tests. Physical ARM64 hardware, the Galaxy Note10+ report, camera streaming from a real printer, large models, multicolor jobs and physical print quality remain unverified. The editor includes upstream labels in some dialogs. Online extensions are disabled. This preview does not reproduce every previous Workshop tool.

## Build

Use JDK 21, Gradle 9.5.1, Python 3.11 or later, Android SDK 36 and Build Tools 36.0.0. Set ANDROID_HOME and add the build tools to PATH. Keep the sibling ui/easy-trees.json. From android-native in PowerShell run

    python -X utf8 -B prepare.py ../upstream
    gradle assembleRelease -x lintVitalRelease

The preparation script verifies the pinned source and both release packages, writes the adapted Kotlin editor to vendor and extracts native libraries and resources. It needs internet for missing dependencies. Edit prepare.py to preserve changes across regeneration. See THIRD_PARTY.md to build the native engine separately.

For a local signed build supply your own keystore. Set BS_PASS only in the signing process, using the same password for store and key.

    ./Sign.ps1 -Keystore <your-release.p12> -Alias <your-alias> -Output dist

The script checks signature and alignment and creates a SHA-256 file. Keep keys outside the source tree. A locally signed build cannot update a build signed by a different key.
