param(
  [string]$Notes = "",
  [string]$NotesFile = "",
  [string]$VivoNotes = "",
  [string]$VivoNotesFile = "",
  [ValidateSet("both", "stable", "vivo")]
  [string]$Channel = "both",
  [switch]$SkipBuild,
  [switch]$Prerelease
)

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$adminDir = Join-Path $repoRoot "frontend\admin"
$androidDir = Join-Path $adminDir "android"
$gradleFile = Join-Path $androidDir "app\build.gradle"
$apk = Join-Path $androidDir "app\build\outputs\apk\release\app-release.apk"
$outDir = Join-Path $androidDir "app\build\outputs\release-channels"
$keystoreProps = Join-Path $androidDir "keystore.properties"

$gradle = Get-Content $gradleFile -Raw
$codeMatch = [regex]::Match($gradle, 'versionCode\s+(\d+)')
$nameMatch = [regex]::Match($gradle, 'versionName\s+"([^"]+)"')
if (-not $codeMatch.Success -or -not $nameMatch.Success) {
  throw "Could not read versionCode and versionName from $gradleFile"
}
$versionCode = $codeMatch.Groups[1].Value
$versionName = $nameMatch.Groups[1].Value

# Two update channels ship per version:
# - stable: tag android-v<versionName> (normal release, all non-vivo devices)
# - vivo:   tag android-<versionName>-vivo (vivo/iQOO only; does not start with
#           "android-v" so older clients and stable builds never read it)
function Get-ChannelTag([string]$ch) {
  if ($ch -eq "vivo") { return "android-$versionName-vivo" }
  return "android-v$versionName"
}

$channels = if ($Channel -eq "both") { @("stable", "vivo") } else { @($Channel) }

if (-not (Test-Path $keystoreProps)) {
  throw "Missing $keystoreProps. Create signing properties before building a release APK."
}

# Refuse early if HEAD is not pushed or either requested release tag already exists.
Push-Location $repoRoot
try {
  $localHead = (git rev-parse HEAD).Trim()
  $remoteLine = git ls-remote origin refs/heads/main
  if ($LASTEXITCODE -ne 0 -or -not $remoteLine) { throw "Could not read origin/main. Check git access and try again." }
  $remoteHead = ($remoteLine -split "`t")[0].Trim()
  if ($localHead -ne $remoteHead) {
    throw "Local HEAD ($localHead) is not pushed to origin/main ($remoteHead). Commit and push first so the release tags match the published source."
  }
  foreach ($ch in $channels) {
    $tag = Get-ChannelTag $ch
    & gh release view $tag --json tagName 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) {
      throw "GitHub release $tag already exists. Bump versionName and versionCode before publishing."
    }
  }
} finally {
  Pop-Location
}

$apkNames = @{}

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
      New-Item -ItemType Directory -Force -Path $outDir | Out-Null
      foreach ($ch in $channels) {
        & .\gradlew.bat :app:assembleRelease --console=plain --no-daemon --max-workers=2 `
          "-PupdateChannel=$ch" `
          "-Dorg.gradle.jvmargs=-Xmx1024m -XX:MaxMetaspaceSize=384m -XX:ReservedCodeCacheSize=128m" `
          "-Pkotlin.compiler.execution.strategy=in-process"
        if ($LASTEXITCODE -ne 0) { throw "Android release build failed for channel $ch" }
        if (-not (Test-Path $apk)) { throw "Missing release APK at $apk for channel $ch" }
        $dest = Join-Path $outDir "EI-Admin-$versionName-$ch.apk"
        Copy-Item $apk $dest -Force
        $apkNames[$ch] = $dest
        Write-Output "Built $ch channel APK: $dest"
      }
    } finally {
      Pop-Location
    }

    $convenience = if ($apkNames.ContainsKey("stable")) { $apkNames["stable"] } else { $apkNames[$channels[0]] }
    Copy-Item $convenience (Join-Path $repoRoot "EI-Admin.apk") -Force
  } finally {
    Pop-Location
  }
} else {
  foreach ($ch in $channels) {
    $dest = Join-Path $outDir "EI-Admin-$versionName-$ch.apk"
    if (-not (Test-Path $dest)) { throw "Missing prebuilt $ch APK at $dest. Run without -SkipBuild first." }
    $apkNames[$ch] = $dest
  }
}

Push-Location $repoRoot
try {
  $localHead = (git rev-parse HEAD).Trim()
  $remoteLine = git ls-remote origin refs/heads/main
  if ($LASTEXITCODE -ne 0 -or -not $remoteLine) { throw "Could not read origin/main. Check git access and try again." }
  $remoteHead = ($remoteLine -split "`t")[0].Trim()
  if ($localHead -ne $remoteHead) {
    throw "Local HEAD ($localHead) is not pushed to origin/main ($remoteHead). Commit and push first so the release tags match the published source."
  }

  foreach ($ch in $channels) {
    $tag = Get-ChannelTag $ch
    & gh release view $tag --json tagName 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) {
      throw "GitHub release $tag already exists. Bump versionName and versionCode before publishing."
    }

    $apkPath = $apkNames[$ch]
    $displayTitle = if ($ch -eq "vivo") { "EI Admin $versionName (vivo/iQOO)" } else { "EI Admin $versionName (stable)" }
    $isLatest = if ($ch -eq "stable") { "true" } else { "false" }
    $releaseArgs = @("release", "create", $tag, $apkPath, "--title", $displayTitle, "--target", "main", "--latest=$isLatest")

    $chFile = if ($ch -eq "vivo" -and $VivoNotesFile) { $VivoNotesFile } else { $NotesFile }
    $chText = if ($ch -eq "vivo" -and $VivoNotes) { $VivoNotes } else { $Notes }
    if ($chFile) {
      $releaseArgs += @("--notes-file", $chFile)
    } elseif ($chText) {
      $releaseArgs += @("--notes", $chText)
    } elseif ($ch -eq "vivo") {
      $defaultNotes = "EI Admin $versionName (vivo/iQOO channel, versionCode $versionCode)`n`nFor vivo and iQOO devices only. Installs through Android PackageInstaller.Session with a public Downloads fallback. vivo-channel apps only follow android-<version>-vivo releases."
      $releaseArgs += @("--notes", $defaultNotes)
    } else {
      $defaultNotes = "EI Admin $versionName (stable channel, versionCode $versionCode)`n`nNormal update channel for all non-vivo devices (original FileProvider installer path). Stable-channel apps only follow android-v<version> releases; vivo and iQOO devices use the separate android-$versionName-vivo release."
      $releaseArgs += @("--notes", $defaultNotes)
    }
    if ($Prerelease) { $releaseArgs += "--prerelease" }

    & gh @releaseArgs
    if ($LASTEXITCODE -ne 0) { throw "gh release create failed for $tag" }
    Write-Output "Published $tag ($ch channel) from $apkPath"
  }
} finally {
  Pop-Location
}
