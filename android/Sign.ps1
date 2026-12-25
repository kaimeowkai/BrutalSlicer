param([Parameter(Mandatory)][string]$Keystore,[Parameter(Mandatory)][string]$Alias,[string]$Output="bin/distribution")
$ErrorActionPreference='Stop'
if(!$env:BS_PASS){throw 'Set BS_PASS for this process before signing.'}
$package=Get-Item "$PSScriptRoot/bin/Release/net10.0-android/com.brutalgamestudios.brutalslicer.apk"
$dest=New-Item -ItemType Directory -Force $Output
$name="Brutal-Slicer-0.1.0-Android.apk"
$apk=Join-Path $dest $name
$aligned="$PSScriptRoot/obj/ready.apk"
zipalign.exe -P 16 -f 4 $package.FullName $aligned
if($LASTEXITCODE){throw 'Alignment failed'}
apksigner.bat sign --ks $Keystore --ks-key-alias $Alias --ks-pass env:BS_PASS --key-pass env:BS_PASS --v4-signing-enabled false --out $apk $aligned
if($LASTEXITCODE){throw 'Signing failed'}
apksigner.bat verify --verbose --print-certs $apk
if($LASTEXITCODE){throw 'Signature did not verify'}
zipalign.exe -c -P 16 4 $apk
if($LASTEXITCODE){throw 'Invalid APK alignment'}
$hash=(Get-FileHash -Algorithm SHA256 -LiteralPath $apk).Hash.ToLowerInvariant()
"$hash  $name" | Set-Content "$apk.sha256" -Encoding ascii
Get-Item $apk|Select-Object FullName,Length
