# ============================================================================
# COMPREHENSIVE ROLE TESTING SCRIPT
# ============================================================================
# Tests registration, login, token validation, and access control for
# LEARNER, INSTRUCTOR, and EMPLOYER roles

$API_URL = "http://localhost:4000/api/v1"
$TEST_RESULTS = @()

function Test-Registration {
    param(
        [string]$Role,
        [string]$Email,
        [string]$DisplayName
    )
    
    $payload = @{
        email = $Email
        password = "TestPassword123!"
        displayName = $DisplayName
        role = $Role
    } | ConvertTo-Json
    
    try {
        $response = Invoke-WebRequest -Uri "$API_URL/auth/register" -Method POST `
            -Headers @{"Content-Type"="application/json"} `
            -Body $payload -UseBasicParsing
        
        $result = $response.Content | ConvertFrom-Json
        return @{
            Success = $true
            StatusCode = $response.StatusCode
            Token = $result.data.accessToken
            OnboardingRequired = $result.data.onboardingRequired
        }
    } catch {
        return @{
            Success = $false
            StatusCode = $_.Exception.Response.StatusCode
            Error = $_.Exception.Message
        }
    }
}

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

function Test-Login {
    param(
        [string]$Email,
        [string]$Password = "TestPassword123!"
    )
    
    $payload = @{
        email = $Email
        password = $Password
    } | ConvertTo-Json
    
    try {
        $response = Invoke-WebRequest -Uri "$API_URL/auth/login" -Method POST `
            -Headers @{"Content-Type"="application/json"} `
            -Body $payload -UseBasicParsing
        
        $result = $response.Content | ConvertFrom-Json
        return @{
            Success = $true
            StatusCode = $response.StatusCode
            Token = $result.data.accessToken
        }
    } catch {
        return @{
            Success = $false
            StatusCode = $_.Exception.Response.StatusCode
            Error = $_.Exception.Message
        }
    }
}

function Test-ProtectedEndpoint {
    param(
        [string]$Token,
        [string]$Endpoint = "/profile"
    )
    
    try {
        $response = Invoke-WebRequest -Uri "$API_URL$Endpoint" -Method GET `
            -Headers @{"Authorization"="Bearer $Token"} `
            -UseBasicParsing
        
        return @{
            Success = $true
            StatusCode = $response.StatusCode
        }
    } catch {
        return @{
            Success = $false
            StatusCode = $_.Exception.Response.StatusCode
        }
    }
}

# ============================================================================
# TEST EXECUTION
# ============================================================================

Write-Host "================================================"
Write-Host "  ROLE-BASED FUNCTIONALITY TEST SUITE"
Write-Host "  Date: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"
Write-Host "================================================`n"

# Test 1: LEARNER Registration
Write-Host "TEST 1: LEARNER ROLE" -ForegroundColor Cyan
Write-Host "--------------------"
$learnerEmail = "learner-test-$(Get-Random)@example.com"
$learnerReg = Test-Registration -Role "LEARNER" -Email $learnerEmail -DisplayName "Test Learner"

if ($learnerReg.Success) {
    Write-Host "✅ Registration: SUCCESS (201)" -ForegroundColor Green
    $learnerToken = $learnerReg.Token
    $learnerPayload = Decode-JwtToken -Token $learnerToken
    
    if ($learnerPayload) {
        Write-Host "   - Role in Token: $($learnerPayload.role)"
        Write-Host "   - User ID: $($learnerPayload.sub)"
        Write-Host "   - Onboarding Required: $($learnerReg.OnboardingRequired)"
        
        if ($learnerPayload.role -eq "LEARNER") {
            Write-Host "✅ Token Role: CORRECT" -ForegroundColor Green
        } else {
            Write-Host "❌ Token Role: INCORRECT (expected LEARNER, got $($learnerPayload.role))" -ForegroundColor Red
        }
    }
} else {
    Write-Host "❌ Registration: FAILED - $($learnerReg.StatusCode)" -ForegroundColor Red
}

# Test 2: LEARNER Login
Write-Host "`nTEST 2: LEARNER LOGIN" -ForegroundColor Cyan
Write-Host "---------------------"
$learnerLogin = Test-Login -Email $learnerEmail
if ($learnerLogin.Success) {
    Write-Host "✅ Login: SUCCESS (200)" -ForegroundColor Green
    $loginPayload = Decode-JwtToken -Token $learnerLogin.Token
    Write-Host "   - Role: $($loginPayload.role)"
} else {
    Write-Host "❌ Login: FAILED - $($learnerLogin.StatusCode)" -ForegroundColor Red
}

# Test 3: LEARNER Protected Endpoint Access
Write-Host "`nTEST 3: LEARNER PROFILE ACCESS" -ForegroundColor Cyan
Write-Host "-------------------------------"
$profileAccess = Test-ProtectedEndpoint -Token $learnerToken -Endpoint "/profile"
if ($profileAccess.Success) {
    Write-Host "✅ Protected Endpoint: ACCESSIBLE (200)" -ForegroundColor Green
} else {
    Write-Host "❌ Protected Endpoint: DENIED ($($profileAccess.StatusCode))" -ForegroundColor Red
}

# Test 4: INSTRUCTOR Registration
Write-Host "`nTEST 4: INSTRUCTOR ROLE" -ForegroundColor Cyan
Write-Host "------------------------"
$instructorEmail = "instructor-test-$(Get-Random)@example.com"
$instructorReg = Test-Registration -Role "INSTRUCTOR" -Email $instructorEmail -DisplayName "Test Instructor"

if ($instructorReg.Success) {
    Write-Host "✅ Registration: SUCCESS (201)" -ForegroundColor Green
    $instructorToken = $instructorReg.Token
    $instructorPayload = Decode-JwtToken -Token $instructorToken
    
    if ($instructorPayload) {
        Write-Host "   - Role in Token: $($instructorPayload.role)"
        Write-Host "   - User ID: $($instructorPayload.sub)"
        
        if ($instructorPayload.role -eq "INSTRUCTOR") {
            Write-Host "✅ Token Role: CORRECT" -ForegroundColor Green
        } else {
            Write-Host "❌ Token Role: INCORRECT (expected INSTRUCTOR, got $($instructorPayload.role))" -ForegroundColor Red
        }
    }
} else {
    Write-Host "❌ Registration: FAILED - $($instructorReg.StatusCode)" -ForegroundColor Red
}

# Test 5: INSTRUCTOR Login
Write-Host "`nTEST 5: INSTRUCTOR LOGIN" -ForegroundColor Cyan
Write-Host "-------------------------"
$instructorLogin = Test-Login -Email $instructorEmail
if ($instructorLogin.Success) {
    Write-Host "✅ Login: SUCCESS (200)" -ForegroundColor Green
    $loginPayload = Decode-JwtToken -Token $instructorLogin.Token
    Write-Host "   - Role: $($loginPayload.role)"
} else {
    Write-Host "❌ Login: FAILED - $($instructorLogin.StatusCode)" -ForegroundColor Red
}

# Test 6: EMPLOYER Registration
Write-Host "`nTEST 6: EMPLOYER ROLE" -ForegroundColor Cyan
Write-Host "---------------------"
$employerEmail = "employer-test-$(Get-Random)@example.com"
$employerReg = Test-Registration -Role "EMPLOYER" -Email $employerEmail -DisplayName "Test Employer"

if ($employerReg.Success) {
    Write-Host "✅ Registration: SUCCESS (201)" -ForegroundColor Green
    $employerToken = $employerReg.Token
    $employerPayload = Decode-JwtToken -Token $employerToken
    
    if ($employerPayload) {
        Write-Host "   - Role in Token: $($employerPayload.role)"
        Write-Host "   - User ID: $($employerPayload.sub)"
        
        if ($employerPayload.role -eq "EMPLOYER") {
            Write-Host "✅ Token Role: CORRECT" -ForegroundColor Green
        } else {
            Write-Host "❌ Token Role: INCORRECT (expected EMPLOYER, got $($employerPayload.role))" -ForegroundColor Red
        }
    }
} else {
    Write-Host "❌ Registration: FAILED - $($employerReg.StatusCode)" -ForegroundColor Red
}

# Test 7: EMPLOYER Login
Write-Host "`nTEST 7: EMPLOYER LOGIN" -ForegroundColor Cyan
Write-Host "----------------------"
$employerLogin = Test-Login -Email $employerEmail
if ($employerLogin.Success) {
    Write-Host "✅ Login: SUCCESS (200)" -ForegroundColor Green
    $loginPayload = Decode-JwtToken -Token $employerLogin.Token
    Write-Host "   - Role: $($loginPayload.role)"
} else {
    Write-Host "❌ Login: FAILED - $($employerLogin.StatusCode)" -ForegroundColor Red
}

# Test 8: Cross-Role Access Control (Learner trying to access instructor endpoint)
Write-Host "`nTEST 8: ACCESS CONTROL - LEARNER ACCESS TO INSTRUCTOR" -ForegroundColor Cyan
Write-Host "-------------------------------------------------------"
$instructorAccess = Test-ProtectedEndpoint -Token $learnerToken -Endpoint "/instructor/studio"
if (!$instructorAccess.Success) {
    Write-Host "✅ Access Denied: CORRECT (should not access /instructor/studio)" -ForegroundColor Green
} else {
    Write-Host "⚠️  Access Allowed: Unexpected (learner accessed instructor endpoint)" -ForegroundColor Yellow
}

# Test 9: Engagement Features Access (Leaderboard)
Write-Host "`nTEST 9: LEARNER ENGAGEMENT FEATURES" -ForegroundColor Cyan
Write-Host "------------------------------------"
$leaderboardAccess = Test-ProtectedEndpoint -Token $learnerToken -Endpoint "/engagement/global-leaderboard?limit=10"
if ($leaderboardAccess.Success) {
    Write-Host "✅ Global Leaderboard: ACCESSIBLE" -ForegroundColor Green
} else {
    Write-Host "⚠️  Global Leaderboard: $($leaderboardAccess.StatusCode)" -ForegroundColor Yellow
}

# Test 10: Summary
Write-Host "`n================================================"
Write-Host "  TEST SUMMARY"
Write-Host "================================================"
Write-Host ""
Write-Host "Role Registration Results:"
Write-Host "  - LEARNER:    $($learnerReg.Success)" -ForegroundColor $(if ($learnerReg.Success) { "Green" } else { "Red" })
Write-Host "  - INSTRUCTOR: $($instructorReg.Success)" -ForegroundColor $(if ($instructorReg.Success) { "Green" } else { "Red" })
Write-Host "  - EMPLOYER:   $($employerReg.Success)" -ForegroundColor $(if ($employerReg.Success) { "Green" } else { "Red" })
Write-Host ""
Write-Host "Role Login Results:"
Write-Host "  - LEARNER:    $($learnerLogin.Success)" -ForegroundColor $(if ($learnerLogin.Success) { "Green" } else { "Red" })
Write-Host "  - INSTRUCTOR: $($instructorLogin.Success)" -ForegroundColor $(if ($instructorLogin.Success) { "Green" } else { "Red" })
Write-Host "  - EMPLOYER:   $($employerLogin.Success)" -ForegroundColor $(if ($employerLogin.Success) { "Green" } else { "Red" })
Write-Host ""
Write-Host "Token Validation:"
Write-Host "  - LEARNER role:    $($learnerPayload.role)" -ForegroundColor $(if ($learnerPayload.role -eq "LEARNER") { "Green" } else { "Red" })
Write-Host "  - INSTRUCTOR role: $($instructorPayload.role)" -ForegroundColor $(if ($instructorPayload.role -eq "INSTRUCTOR") { "Green" } else { "Red" })
Write-Host "  - EMPLOYER role:   $($employerPayload.role)" -ForegroundColor $(if ($employerPayload.role -eq "EMPLOYER") { "Green" } else { "Red" })
Write-Host ""
Write-Host "================================================"
