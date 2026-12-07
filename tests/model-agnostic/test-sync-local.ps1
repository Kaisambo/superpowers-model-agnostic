$ErrorActionPreference = 'Stop'
$repo = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("superpowers-sync-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
    $skills = Join-Path $tmp 'skills'
    $plugin = Join-Path $tmp 'plugin'
    & (Join-Path $repo 'scripts\sync-local.ps1') -RepoRoot $repo -SkillsTarget $skills -PluginTarget $plugin
    if ($LASTEXITCODE -ne 0) { throw "sync exited $LASTEXITCODE" }
    $names = @(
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
    foreach ($name in $names) {
        $src = Join-Path $repo "skills\$name\SKILL.md"
        $srcHash = (Get-FileHash $src -Algorithm SHA256).Hash
        foreach ($target in @($skills, $plugin)) {
            $dst = Join-Path $target "$name\SKILL.md"
            if (-not (Test-Path $dst)) { throw "missing: $dst" }
            if ($srcHash -ne (Get-FileHash $dst -Algorithm SHA256).Hash) {
                throw "hash mismatch: $dst"
            }
        }
    }
    $contract = Join-Path $repo 'skills\using-superpowers\references\execution-contract.md'
    $contractHash = (Get-FileHash $contract -Algorithm SHA256).Hash
    foreach ($target in @($skills, $plugin)) {
        $dst = Join-Path $target 'using-superpowers\references\execution-contract.md'
        if (-not (Test-Path $dst)) { throw "missing: $dst" }
        if ($contractHash -ne (Get-FileHash $dst -Algorithm SHA256).Hash) {
            throw "hash mismatch: $dst"
        }
    }
    Write-Host 'sync-local test: PASS'
} finally {
    Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}
