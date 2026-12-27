[CmdletBinding()]
param(
  [string]$History = "$env:LOCALAPPDATA\RecordScanner\Phase1-20261226\data.json",
  [string]$Ledger = "$env:USERPROFILE\OneDrive\Documents\Codex Projects\Record Scanner\exports\sold-history\sold-records-ebay-api.json",
  [switch]$Schedule
)
$ErrorActionPreference = "Stop"
$homeDir = Join-Path $env:LOCALAPPDATA 'RecordScanner\hunt'
$google = Join-Path $env:LOCALAPPDATA 'RecordScanner\daily-runner\exports\arbitrage-finds\browser-web-discovery.json'
$node = (Get-Command node -CommandType Application | Select-Object -First 1).Source
$worker = Join-Path $homeDir 'hunt.mjs'
$taskName = 'Record Scanner - Daytime vinyl feeds'
if (!(Test-Path -LiteralPath $History -PathType Leaf) -or !(Test-Path -LiteralPath $Ledger -PathType Leaf) -or
    !(Test-Path -LiteralPath (Split-Path $google) -PathType Container)) {throw 'Check private history, eBay ledger and installed scanner paths.'}
New-Item -ItemType Directory -Path $homeDir -Force | Out-Null
Push-Location (Join-Path $PSScriptRoot '..\..')
try {
  & $node --input-type=module -e 'import {rolldown} from "rolldown";const b=await rolldown({input:"scripts/hunt/worker.mjs",platform:"node"});await b.write({file:process.argv[1],format:"esm"});await b.close()' "$worker.next.mjs"
  if ($LASTEXITCODE) { throw 'Worker build failed.' }
  & $node --check "$worker.next.mjs"
  if ($LASTEXITCODE) { throw 'Worker syntax error.' }
  Move-Item -LiteralPath "$worker.next.mjs" -Destination $worker -Force
  Copy-Item -LiteralPath "$PSScriptRoot\board.html" -Destination $homeDir -Force
  @{history=$History;ledger=$Ledger;google=$google;browserCopy=$true} | ConvertTo-Json | Set-Content -LiteralPath "$homeDir\paths.json" -Encoding utf8
  & $node $worker plan
  if ($LASTEXITCODE) { throw 'History check failed.' }
  $render = & $node $worker render
  if ($LASTEXITCODE -ne 0 -or ($render | ConvertFrom-Json).browserCopy -ne "updated") {
    throw 'Browser file could not be prepared. Check the RecordScanner folder under the user profile.'
  }
  Write-Output "Link this file in Retail arbitrage: $env:USERPROFILE\RecordScanner\hunt.json"
  if ($Schedule) {
    $current = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
    $principal = New-ScheduledTaskPrincipal -UserId $current -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 2) -Hidden
    $triggers = foreach ($hour in 6..21) {
      foreach ($minute in 0,30) {
        New-ScheduledTaskTrigger -Daily -At ([DateTime]::Today.AddHours($hour).AddMinutes($minute))
      }
    }
    $exe = (Get-Command powershell.exe -CommandType Application | Select-Object -First 1).Source
    $cmd = '-NoProfile -NonInteractive -WindowStyle Hidden -Command "& ''{0}'' ''{1}'' refresh; exit $LASTEXITCODE"' -f $node.Replace("'","''"), $worker.Replace("'","''")
    $action = New-ScheduledTaskAction -Execute $exe -Argument $cmd -WorkingDirectory $homeDir
    $existing = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    if ($existing -and !$existing.Actions[0].Arguments.Contains($worker)) {throw 'Task name belongs to a different program.'}
    Register-ScheduledTask -TaskName $taskName -Action $action -Settings $settings -Principal $principal -Trigger $triggers -Description 'Read vinyl deal publishers and refresh the local hunt list. No purchases, publication or messaging.' -Force | Out-Null
    Get-ScheduledTaskInfo -TaskName $taskName | Select-Object TaskName,NextRunTime
  }
} finally {Pop-Location}
