$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$secrets = Join-Path $root 'cfg\secrets.cfg'

function Write-Skip($message) {
    Write-Host "[database] $message"
    Write-Host '[database] Create the database yourself if the server cannot connect. See README.md.'
    exit 0
}

if (-not (Test-Path $secrets)) {
    Write-Skip 'cfg\secrets.cfg was not found.'
}

$line = Get-Content $secrets | Where-Object { $_ -match '^\s*set[a-z]*\s+mysql_connection_string\s+"(.+)"\s*$' } | Select-Object -First 1
if (-not $line) {
    Write-Skip 'mysql_connection_string was not found in cfg\secrets.cfg.'
}
$null = $line -match '^\s*set[a-z]*\s+mysql_connection_string\s+"(.+)"\s*$'
$connection = $Matches[1]

$hostName = 'localhost'
$port = '3306'
$user = 'root'
$password = ''
$database = ''

if ($connection -match '^mysql://(?:([^:@/]*)(?::([^@/]*))?@)?([^:/?]+)(?::(\d+))?/([^?]+)') {
    if ($Matches[1]) { $user = [uri]::UnescapeDataString($Matches[1]) }
    if ($Matches[2]) { $password = [uri]::UnescapeDataString($Matches[2]) }
    $hostName = $Matches[3]
    if ($Matches[4]) { $port = $Matches[4] }
    $database = [uri]::UnescapeDataString($Matches[5])
}
else {
    foreach ($pair in $connection -split ';') {
        $parts = $pair -split '=', 2
        if ($parts.Count -ne 2) { continue }
        $key = $parts[0].Trim().ToLower()
        $value = $parts[1].Trim()
        switch ($key) {
            { $_ -in 'host', 'server', 'data source', 'datasource', 'addr', 'address' } { $hostName = $value }
            'port' { $port = $value }
            { $_ -in 'user', 'user id', 'userid', 'user name', 'username', 'uid' } { $user = $value }
            { $_ -in 'password', 'pwd' } { $password = $value }
            'database' { $database = $value }
        }
    }
}

if ($database -notmatch '^[A-Za-z0-9_]+$') {
    Write-Skip 'The database name could not be read from mysql_connection_string.'
}

$client = $null
foreach ($name in 'mariadb.exe', 'mysql.exe') {
    $found = Get-Command $name -ErrorAction SilentlyContinue
    if ($found) {
        $client = $found.Source
        break
    }
}
if (-not $client) {
    $patterns = @(
        'C:\xampp\mysql\bin\mysql.exe',
        'C:\Program Files\MariaDB*\bin\mariadb.exe',
        'C:\Program Files\MariaDB*\bin\mysql.exe',
        'C:\Program Files\MySQL\MySQL Server*\bin\mysql.exe',
        'C:\wamp64\bin\mysql\*\bin\mysql.exe',
        'C:\laragon\bin\mysql\*\bin\mysql.exe'
    )
    foreach ($pattern in $patterns) {
        $match = Get-Item $pattern -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($match) {
            $client = $match.FullName
            break
        }
    }
}
if (-not $client) {
    Write-Skip 'No MySQL or MariaDB client was found on this computer.'
}

$statement = "CREATE DATABASE IF NOT EXISTS ``$database`` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
$env:MYSQL_PWD = $password
try {
    & $client "--host=$hostName" "--port=$port" "--user=$user" "--execute=$statement"
    $code = $LASTEXITCODE
}
finally {
    Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue
}

if ($code -ne 0) {
    Write-Skip "Could not create the database '$database'. Check that MySQL is running and the user and password are correct."
}

Write-Host "[database] '$database' is ready."
exit 0
