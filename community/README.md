# Community Design runtime for Windows x64

This is an offline replacement for the missing Design handoff in OrryZA1/CrealityPrint-AD5X-Community at 820d4226aa95fb45205bd84e8639f27bda3da673. It is a companion for that source build. The native Creality Print application is separate. Brutal Slicer uses its own embedded bridge and needs none of these files.

Use a separate copy of a matching community build in a user-writable folder. Keep any existing runtime intact. The directory External_Runtime_Dependency_AD5X_Design_Service_20261025 belongs directly beside the community executable. It contains serve_handoff.cjs, www and a Node runtime. Select Design inside the matching community host. It launches the service on this PC at IPv4 loopback port 18195. No external site or cloud account is used.

Send to Prepare stages binary STL in Handoff_Spool. Keep these files private. They stay there so a native project can reload them. Archive older files when no longer needed. The bridge refuses new files after 200 entries or 1 GiB. Keep projects backed up as JSON. STEP export uses local faceted solids.

The launch command and returned ticket format match MainFrame.cpp. Automated checks cover the assets, origin restrictions, file receipt and spool. The actual native Prepare import still needs testing with a matching Windows build. No printer or firmware setup is included.

To build, follow Build.txt in the source. Node.js 24 is used for packaging and running the loopback companion. It is distributed under its own license.
