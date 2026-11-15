# Ares: aviso de comandos fallidos en PowerShell (2026-11-15).
# Se carga desde el perfil:  . "P:\Desarrollos\ProyectoAres\scripts\ares-terminal.ps1"
# Cuando un comando termina con error, deja una linea JSON en el buzon de Ares
# ($env:ARES_ERROR_INBOX o %APPDATA%\ares-desktop\error-inbox.jsonl). Ares avisa y
# ofrece revisarlo. Tambien define `ares-vigilar <comando>`, que ademas guarda la salida.
# No se llama `ares`: ese nombre es el lanzador de Claude Code del Senor (~/.local/bin/ares.cmd).
# Solo ASCII en este archivo: PowerShell 5.1 lee los .ps1 sin BOM como ANSI.

$global:AresInbox = if ($env:ARES_ERROR_INBOX) { $env:ARES_ERROR_INBOX } else { Join-Path $env:APPDATA 'ares-desktop\error-inbox.jsonl' }
# Ruta literal dentro de la funcion: una variable de la sesion se puede pisar.
$aresRunScript = (Join-Path $PSScriptRoot 'ares-run.mjs') -replace "'", "''"
Set-Item -Path function:global:ares-vigilar -Value ([scriptblock]::Create("& node '$aresRunScript' @args"))
Remove-Variable aresRunScript

# Decide si el ultimo comando fallo. Devuelve el registro o $null.
function global:Get-AresFailure {
  param([bool]$Ok, $Code, [string]$CommandLine, $NewError)
  if ($Ok -or [string]::IsNullOrWhiteSpace($CommandLine)) { return $null }
  $first = ($CommandLine.Trim() -split '\s+')[0].ToLowerInvariant()
  if ($first -eq 'ares' -or $first -eq 'ares-vigilar' -or $first -eq 'send-areserror') { return $null }  # el envoltorio ya aviso; `ares` abre Claude
  $record = [ordered]@{ v = 1; source = 'powershell'; at = (Get-Date).ToUniversalTime().ToString('o'); command = $CommandLine; cwd = (Get-Location).ProviderPath }
  if ($NewError) {
    $record.exitCode = $null
    $record.failed = $true
    $record.message = [string]$NewError
  } elseif ($Code -is [int] -and $Code -ne 0) {
    $record.exitCode = $Code
    $record.failed = $true
  } else {
    return $null  # fallo sin codigo ni error (p. ej. Ctrl+C en un cmdlet)
  }
  return $record
}

function global:Send-AresError {
  param($Record)
  if (-not $Record) { return }
  try {
    $dir = Split-Path -Parent $global:AresInbox
    if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force -ErrorAction Stop | Out-Null }
    $json = $Record | ConvertTo-Json -Compress
    [System.IO.File]::AppendAllText($global:AresInbox, $json + "`n", (New-Object System.Text.UTF8Encoding $false))
  } catch {
    # Sin buzon: nunca romper la terminal del Senor. Se quita el error para no ensuciar $Error.
    if ($global:Error.Count -gt 0) { $global:Error.RemoveAt(0) }
  }
}

if (-not $global:AresTerminalLoaded) {
  $global:AresTerminalLoaded = $true
  $global:AresOriginalPrompt = $function:prompt
  $global:AresLastHistoryId = (Get-History -Count 1).Id
  $global:AresLastError = if ($global:Error.Count -gt 0) { $global:Error[0] } else { $null }

  function global:prompt {
    $ok = $?
    $code = $global:LASTEXITCODE
    try {
      $h = Get-History -Count 1
      if ($h -and $h.Id -ne $global:AresLastHistoryId) {
        $global:AresLastHistoryId = $h.Id
        $err = if ($global:Error.Count -gt 0) { $global:Error[0] } else { $null }
        $newError = if ($err -and -not [object]::ReferenceEquals($err, $global:AresLastError)) { $err } else { $null }
        Send-AresError (Get-AresFailure -Ok $ok -Code $code -CommandLine $h.CommandLine -NewError $newError)
      }
      $global:AresLastError = if ($global:Error.Count -gt 0) { $global:Error[0] } else { $null }
    } catch { }
    $global:LASTEXITCODE = $code
    if ($global:AresOriginalPrompt) { & $global:AresOriginalPrompt } else { "PS $($executionContext.SessionState.Path.CurrentLocation)> " }
  }
}
