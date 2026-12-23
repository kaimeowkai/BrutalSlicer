# Run with PowerShell 7 on the release owner's Windows account.
param([Parameter(Mandatory)][string]$PackageRoot,[Parameter(Mandatory)][string]$SigningKey,[Parameter(Mandatory)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
$source=(Resolve-Path -LiteralPath $PackageRoot).Path
$out=(New-Item -ItemType Directory -Path $OutputDirectory -Force).FullName
$exe=Get-Item -LiteralPath "$source/Brutal Slicer.exe"
$version=([Version]$exe.VersionInfo.FileVersion).ToString(3)
$key=[Security.Cryptography.ECDsa]::Create()
try {
 $bytes=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($SigningKey),$null,'CurrentUser')
 $n=0
 $key.ImportPkcs8PrivateKey($bytes,[ref]$n)
 $public=[Convert]::ToBase64String($key.ExportSubjectPublicKeyInfo())
 if(!(Get-Content "$PSScriptRoot/AppUpdates.cs" -Raw).Contains($public)){throw 'Signing key does not match the app.'}
 $archive="$out/BrutalSlicer-win-x64.zip"
 $zip=[IO.Compression.ZipFile]::Open($archive,'Create')
 try {
  foreach($entry in 'Brutal Slicer.exe','Start here.txt','Source.zip','ui','Notices'){
   $item=Get-Item -LiteralPath "$source/$entry"
   $files=if($item.PSIsContainer){Get-ChildItem -LiteralPath $item.FullName -File -Recurse}else{$item}
   foreach($file in $files){
    $relative=[IO.Path]::GetRelativePath($source,$file.FullName).Replace('\','/')
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$file.FullName,$relative,'Optimal')|Out-Null
   }
  }
 }finally{$zip.Dispose()}
 $sha=(Get-FileHash -LiteralPath $archive).Hash
 $size=(Get-Item -LiteralPath $archive).Length
 $payload=[Text.Encoding]::ASCII.GetBytes("BrutalSlicer-win-x64|$version|$size|$sha")
 $sig=[Convert]::ToBase64String($key.SignData($payload,[Security.Cryptography.HashAlgorithmName]::SHA256))
 [ordered]@{version=$version;size=$size;sha256=$sha;signature=$sig}|ConvertTo-Json|Set-Content "$out/BrutalSlicer-win-x64.json" -Encoding utf8NoBOM
 Write-Output "Signed $version ($size bytes). No release was published."
}finally{if($bytes){[Array]::Clear($bytes,0,$bytes.Length)};$key.Dispose()}
