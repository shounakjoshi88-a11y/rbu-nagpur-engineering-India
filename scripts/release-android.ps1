param(
  [string]$Notes = "",
  [string]$NotesFile = "",
  [switch]$SkipBuild,
  [switch]$Prerelease,
  [switch]$VivoVariant
)

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$adminDir = Join-Path $repoRoot "frontend\admin"
$androidDir = Join-Path $adminDir "android"
$gradleFile = Join-Path $androidDir "app\build.gradle"
$apk = Join-Path $androidDir "app\build\outputs\apk\release\app-release.apk"
$keystoreProps = Join-Path $androidDir "keystore.properties"

$gradle = Get-Content $gradleFile -Raw
$codeMatch = [regex]::Match($gradle, 'versionCode\s+(\d+)')
$nameMatch = [regex]::Match($gradle, 'versionName\s+"([^"]+)"')
if (-not $codeMatch.Success -or -not $nameMatch.Success) {
  throw "Could not read versionCode and versionName from $gradleFile"
}
$versionCode = $codeMatch.Groups[1].Value
$versionName = $nameMatch.Groups[1].Value
# Device-specific same-version builds use android-<version>-vivo (no leading
# "android-v"), so older clients never see them and only vivo/iQOO devices do.
$tag = if ($VivoVariant) { "android-$versionName-vivo" } else { "android-v$versionName" }

if (-not (Test-Path $keystoreProps)) {
  throw "Missing $keystoreProps. Create signing properties before building a release APK."
}

if (-not $SkipBuild) {
  Push-Location $adminDir
  try {
    $env:VITE_API_URL = "https://rbu-nagpur-api.vercel.app"
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "Admin web build failed" }
    npx cap sync android
    if ($LASTEXITCODE -ne 0) { throw "Capacitor sync failed" }

    if (-not $env:JAVA_HOME) {
      $env:JAVA_HOME = "C:\Users\shoun\AppData\Local\Temp\opencode\jdk21\jdk-21.0.13.1+2"
    }
    if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = "D:\Android\Sdk" }
    if (-not $env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT = $env:ANDROID_HOME }
    $env:Path = "$($env:JAVA_HOME)\bin;$env:Path"

    Push-Location $androidDir
    try {
      & .\gradlew.bat assembleRelease --console=plain --no-daemon --max-workers=2 `
        "-Dorg.gradle.jvmargs=-Xmx1024m -XX:MaxMetaspaceSize=384m -XX:ReservedCodeCacheSize=128m" `
        "-Pkotlin.compiler.execution.strategy=in-process"
      if ($LASTEXITCODE -ne 0) { throw "Android release build failed" }
    } finally {
      Pop-Location
    }
  } finally {
    Pop-Location
  }
}

if (-not (Test-Path $apk)) { throw "Missing release APK at $apk" }

Copy-Item $apk (Join-Path $repoRoot "EI-Admin.apk") -Force

Push-Location $repoRoot
try {
  $localHead = (git rev-parse HEAD).Trim()
  $remoteLine = git ls-remote origin refs/heads/main
  if ($LASTEXITCODE -ne 0 -or -not $remoteLine) { throw "Could not read origin/main. Check git access and try again." }
  $remoteHead = ($remoteLine -split "`t")[0].Trim()
  if ($localHead -ne $remoteHead) {
    throw "Local HEAD ($localHead) is not pushed to origin/main ($remoteHead). Commit and push first so the release tag matches the published source."
  }

  & gh release view $tag --json tagName 2>$null | Out-Null
  if ($LASTEXITCODE -eq 0) {
    throw "GitHub release $tag already exists. Bump versionName and versionCode before publishing."
  }

  $releaseArgs = @("release", "create", $tag, $apk, "--title", "EI Admin $versionName", "--target", "main")
  if ($NotesFile) {
    $releaseArgs += @("--notes-file", $NotesFile)
  } elseif ($Notes) {
    $releaseArgs += @("--notes", $Notes)
  } else {
    $defaultNotes = if ($VivoVariant) {
      "EI Admin $versionName (vivo/iQOO variant, versionCode $versionCode)`n`nSame versionName as the standard 1.12 release; this build switches vivo and iQOO devices to Android's PackageInstaller.Session update path with a Downloads fallback. Other manufacturers keep the existing install path."
    } else {
      "EI Admin $versionName (versionCode $versionCode)`n`nInstall this APK to update the EI Admin Android app. Signed-in devices on older versions see an update pill and a notification inside the app."
    }
    $releaseArgs += @("--notes", $defaultNotes)
  }
  if ($Prerelease) { $releaseArgs += "--prerelease" }

  & gh @releaseArgs
  if ($LASTEXITCODE -ne 0) { throw "gh release create failed" }
  Write-Output "Published $tag from $apk"
} finally {
  Pop-Location
}
