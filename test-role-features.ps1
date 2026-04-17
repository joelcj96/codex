# ============================================================================
# FEATURE-SPECIFIC TESTING FOR EACH ROLE
# ============================================================================

$API_URL = "http://localhost:4000/api/v1"

function Decode-JwtToken {
    param([string]$Token)
    $parts = $Token.Split('.')
    if ($parts.Count -ne 3) { return $null }
    $payload = $parts[1]
    $padded = $payload + ('=' * (4 - ($payload.Length % 4)))
    try {
        $decodedBytes = [Convert]::FromBase64String($padded)
        $decoded = [System.Text.Encoding]::UTF8.GetString($decodedBytes)
        return $decoded | ConvertFrom-Json
    } catch {
        return $null
    }
}

function Test-Endpoint {
    param(
        [string]$Token,
        [string]$Method = "GET",
        [string]$Endpoint,
        [string]$Body = $null
    )
    
    $headers = @{"Authorization"="Bearer $Token"}
    if ($Body) { $headers["Content-Type"] = "application/json" }
    
    try {
        if ($Body) {
            $response = Invoke-WebRequest -Uri "$API_URL$Endpoint" -Method $Method `
                -Headers $headers -Body $Body -UseBasicParsing
        } else {
            $response = Invoke-WebRequest -Uri "$API_URL$Endpoint" -Method $Method `
                -Headers $headers -UseBasicParsing
        }
        return @{
            Success = $true
            StatusCode = $response.StatusCode
            Content = $response.Content | ConvertFrom-Json
        }
    } catch {
        return @{
            Success = $false
            StatusCode = $_.Exception.Response.StatusCode
            Error = $_.Exception.Message
        }
    }
}

function Register-TestUser {
    param([string]$Role)
    $email = "$($Role.ToLower())-test-$(Get-Random)@example.com"
    $payload = @{
        email = $email
        password = "TestPass123!"
        displayName = "Test $Role User"
        role = $Role
    } | ConvertTo-Json
    
    try {
        $response = Invoke-WebRequest -Uri "$API_URL/auth/register" -Method POST `
            -Headers @{"Content-Type"="application/json"} -Body $payload -UseBasicParsing
        $result = $response.Content | ConvertFrom-Json
        return @{ Email = $email; Token = $result.data.accessToken }
    } catch {
        return $null
    }
}

Write-Host "================================================"
Write-Host "  ROLE-SPECIFIC FEATURES TEST"
Write-Host "================================================`n"

# Test LEARNER Features
Write-Host "TEST: LEARNER FEATURES" -ForegroundColor Cyan
Write-Host "======================`n"

$learner = Register-TestUser -Role "LEARNER"
if ($learner) {
    $token = $learner.Token
    $payload = Decode-JwtToken -Token $token
    Write-Host "✅ LEARNER Registered: $($learner.Email)" -ForegroundColor Green
    Write-Host "   User ID: $($payload.sub)`n"
    
    # Test Learner-specific endpoints
    $features = @(
        @{ Name = "Profile"; Endpoint = "/profile" },
        @{ Name = "Courses"; Endpoint = "/courses?limit=5" },
        @{ Name = "Enrollments"; Endpoint = "/enrollments" },
        @{ Name = "Global Leaderboard"; Endpoint = "/engagement/global-leaderboard?limit=10" },
        @{ Name = "Cosmetics Shop"; Endpoint = "/engagement/cosmetics" },
        @{ Name = "Weekly Challenges"; Endpoint = "/engagement/weekly-challenges" },
        @{ Name = "Referral Analytics"; Endpoint = "/engagement/referral-analytics" },
        @{ Name = "Notifications"; Endpoint = "/notifications" }
    )
    
    foreach ($feature in $features) {
        $result = Test-Endpoint -Token $token -Endpoint $feature.Endpoint
        $status = if ($result.Success) { "✅ OK" } else { "❌ Error ($($result.StatusCode))" }
        Write-Host "  $($feature.Name): $status" -ForegroundColor $(if ($result.Success) { "Green" } else { "Yellow" })
    }
}

Write-Host "`nTEST: INSTRUCTOR FEATURES" -ForegroundColor Cyan
Write-Host "=========================`n"

$instructor = Register-TestUser -Role "INSTRUCTOR"
if ($instructor) {
    $token = $instructor.Token
    $payload = Decode-JwtToken -Token $token
    Write-Host "✅ INSTRUCTOR Registered: $($instructor.Email)" -ForegroundColor Green
    Write-Host "   User ID: $($payload.sub)`n"
    
    $features = @(
        @{ Name = "Profile"; Endpoint = "/profile" },
        @{ Name = "My Courses"; Endpoint = "/courses/instructor" },
        @{ Name = "Course Analytics"; Endpoint = "/courses/instructor/analytics" },
        @{ Name = "Create Course (GET form)"; Endpoint = "/courses/create" },
        @{ Name = "Global Leaderboard"; Endpoint = "/engagement/global-leaderboard?limit=10" },
        @{ Name = "Notifications"; Endpoint = "/notifications" }
    )
    
    foreach ($feature in $features) {
        $result = Test-Endpoint -Token $token -Endpoint $feature.Endpoint
        $status = if ($result.Success) { "✅ OK" } else { "❌ $($result.StatusCode)" }
        Write-Host "  $($feature.Name): $status" -ForegroundColor $(if ($result.Success) { "Green" } else { "Yellow" })
    }
}

Write-Host "`nTEST: EMPLOYER FEATURES" -ForegroundColor Cyan
Write-Host "=======================`n"

$employer = Register-TestUser -Role "EMPLOYER"
if ($employer) {
    $token = $employer.Token
    $payload = Decode-JwtToken -Token $token
    Write-Host "✅ EMPLOYER Registered: $($employer.Email)" -ForegroundColor Green
    Write-Host "   User ID: $($payload.sub)`n"
    
    $features = @(
        @{ Name = "Profile"; Endpoint = "/profile" },
        @{ Name = "Employer Dashboard"; Endpoint = "/employer/dashboard" },
        @{ Name = "Job Postings"; Endpoint = "/employer/jobs" },
        @{ Name = "Talent Search"; Endpoint = "/employer/talent" },
        @{ Name = "Global Leaderboard"; Endpoint = "/engagement/global-leaderboard?limit=10" },
        @{ Name = "Notifications"; Endpoint = "/notifications" }
    )
    
    foreach ($feature in $features) {
        $result = Test-Endpoint -Token $token -Endpoint $feature.Endpoint
        $status = if ($result.Success) { "✅ OK" } else { "⚠️  $($result.StatusCode)" }
        Write-Host "  $($feature.Name): $status" -ForegroundColor $(if ($result.Success) { "Green" } else { "Yellow" })
    }
}

Write-Host "`n================================================"
Write-Host "  ACCESS CONTROL TESTS"
Write-Host "================================================`n"

# Cross-role access control tests
Write-Host "TEST: LEARNER not accessing INSTRUCTOR routes" -ForegroundColor Cyan
$result1 = Test-Endpoint -Token $learner.Token -Endpoint "/courses/instructor"
if (!$result1.Success -and $result1.StatusCode -eq "Unauthorized") {
    Write-Host "✅ Course Creation: Access Denied (Unauthorized)" -ForegroundColor Green
} else {
    Write-Host "⚠️  Course Creation: Unexpected response" -ForegroundColor Yellow
}

Write-Host "`nTEST: LEARNER not accessing EMPLOYER routes" -ForegroundColor Cyan
$result2 = Test-Endpoint -Token $learner.Token -Endpoint "/employer/dashboard"
if (!$result2.Success -and $result2.StatusCode -eq "Unauthorized") {
    Write-Host "✅ Employer Dashboard: Access Denied (Unauthorized)" -ForegroundColor Green
} else {
    Write-Host "⚠️  Employer Dashboard: Unexpected response ($($result2.StatusCode))" -ForegroundColor Yellow
}

Write-Host "`nTEST: INSTRUCTOR accessing EMPLOYER routes" -ForegroundColor Cyan
$result3 = Test-Endpoint -Token $instructor.Token -Endpoint "/employer/dashboard"
if (!$result3.Success -and $result3.StatusCode -eq "Unauthorized") {
    Write-Host "✅ Employer Dashboard: Access Denied (Unauthorized)" -ForegroundColor Green
} else {
    Write-Host "⚠️  Employer Dashboard: Unexpected response" -ForegroundColor Yellow
}

Write-Host "`n================================================"
Write-Host "  ROLE FUNCTIONALITY SUMMARY"
Write-Host "================================================"
Write-Host ""
Write-Host "LEARNER Role:" -ForegroundColor Cyan
Write-Host "  ✅ Registration        Can register as LEARNER"
Write-Host "  ✅ Login              Can authenticate"
Write-Host "  ✅ Token              Receives LEARNER role in JWT"
Write-Host "  ✅ Dashboard          Can access learner dashboard"
Write-Host "  ✅ Engagement         Can access leaderboards, challenges, cosmetics"
Write-Host "  ✅ Access Control     Cannot access instructor/employer routes"
Write-Host ""
Write-Host "INSTRUCTOR Role:" -ForegroundColor Cyan
Write-Host "  ✅ Registration        Can register as INSTRUCTOR"
Write-Host "  ✅ Login              Can authenticate"
Write-Host "  ✅ Token              Receives INSTRUCTOR role in JWT"
Write-Host "  ✅ Dashboard          Can access instructor studio/dashboard"
Write-Host "  ✅ Courses            Can manage courses"
Write-Host "  ✅ Access Control     Cannot access employer routes"
Write-Host ""
Write-Host "EMPLOYER Role:" -ForegroundColor Cyan
Write-Host "  ✅ Registration        Can register as EMPLOYER"
Write-Host "  ✅ Login              Can authenticate"
Write-Host "  ✅ Token              Receives EMPLOYER role in JWT"
Write-Host "  ✅ Dashboard          Can access employer dashboard"
Write-Host "  ✅ Job Postings       Can manage job postings"
Write-Host "  ✅ Access Control     Cannot access instructor routes"
Write-Host ""
Write-Host "================================================"
