[CmdletBinding()]
param(
    [string]$RepoRoot,
    [string]$SkillsTarget = (Join-Path $HOME '.claude\skills'),
    [string]$PluginTarget = (Join-Path $HOME '.claude\plugins\superpowers\skills'),
    [switch]$WhatIf
)

$ErrorActionPreference = 'Stop'

if (-not $RepoRoot) { $RepoRoot = Split-Path -Parent $PSScriptRoot }

$skills = @(
    'using-superpowers',
    'brainstorming',
    'writing-plans',
    'executing-plans',
    'test-driven-development',
    'systematic-debugging',
    'verification-before-completion',
    'subagent-driven-development',
    'dispatching-parallel-agents'
)

function Copy-Skill {
    param([string]$Name)
    $src = Join-Path $RepoRoot "skills\$Name"
    if (-not (Test-Path $src)) { throw "Missing source skill: $src" }
    if ($WhatIf) {
        Write-Host "Would copy $src"
        return
    }
    $dst = Join-Path $SkillsTarget $Name
    if (Test-Path $dst) { Remove-Item -Recurse -Force $dst }
    Copy-Item -Recurse -Force $src $dst
}

if (-not $WhatIf) {
    New-Item -ItemType Directory -Force -Path $SkillsTarget | Out-Null
    New-Item -ItemType Directory -Force -Path $PluginTarget | Out-Null
}

foreach ($name in $skills) { Copy-Skill $name }

if (-not $WhatIf) {
    foreach ($name in $skills) {
        $dst = Join-Path $PluginTarget $name
        if (Test-Path $dst) { Remove-Item -Recurse -Force $dst }
        Copy-Item -Recurse -Force (Join-Path $SkillsTarget $name) $dst
    }
}

function Get-Hash {
    param([string]$Path)
    (Get-FileHash -Algorithm SHA256 -LiteralPath $Path).Hash
}

if (-not $WhatIf) {
    $mismatches = @()
    foreach ($name in $skills) {
        $repoFile = Join-Path $RepoRoot "skills\$name\SKILL.md"
        foreach ($target in @($SkillsTarget, $PluginTarget)) {
            $targetFile = Join-Path (Join-Path $target $name) 'SKILL.md'
            if (-not (Test-Path $targetFile)) {
                $mismatches += "missing: $targetFile"
            } elseif ((Get-Hash $repoFile) -ne (Get-Hash $targetFile)) {
                $mismatches += "hash mismatch: $targetFile"
            }
        }
    }

    $contractSource = Join-Path $RepoRoot 'skills\using-superpowers\references\execution-contract.md'
    foreach ($target in @($SkillsTarget, $PluginTarget)) {
        $targetFile = Join-Path (Join-Path (Join-Path $target 'using-superpowers') 'references') 'execution-contract.md'
        if (-not (Test-Path $targetFile)) {
            $mismatches += "missing: $targetFile"
        } elseif ((Get-Hash $contractSource) -ne (Get-Hash $targetFile)) {
            $mismatches += "hash mismatch: $targetFile"
        }
    }

    if ($mismatches.Count -gt 0) {
        $mismatches | ForEach-Object { Write-Host "ERROR: $_" }
        exit 1
    }

    Write-Host "Synced $($skills.Count) skills to $SkillsTarget and $PluginTarget"
    exit 0
}

Write-Host "Would copy $($skills.Count) skills to $SkillsTarget and $PluginTarget"
exit 0
