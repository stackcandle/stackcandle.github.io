# Registers a daily Windows scheduled task that runs update-data.ps1 at 07:00
# (after the US market close in KST). Runs as the current user; no admin needed.
# If the PC was off at 07:00, it runs as soon as possible afterwards.
# Remove with: Unregister-ScheduledTask -TaskName 'StockMonitoring Update' -Confirm:$false

param([string]$Time = '07:00')

$root   = Split-Path -Parent $MyInvocation.MyCommand.Path
$script = Join-Path $root 'update-data.ps1'
$name   = 'StockMonitoring Update'

$action   = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`"" -WorkingDirectory $root
$trigger  = New-ScheduledTaskTrigger -Daily -At $Time
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 10)

Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings `
    -Description 'Daily QQQ/SCHD/SGOV data refresh for the stock monitoring dashboard' -Force | Out-Null

Get-ScheduledTask -TaskName $name | Select-Object TaskName, State
Write-Host "Registered '$name' daily at $Time"
