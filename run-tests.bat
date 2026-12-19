@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto missing_node

echo OBS Timer test suite
echo ====================
node --test test/server.test.js
set "TEST_EXIT_CODE=%ERRORLEVEL%"
if "%TEST_EXIT_CODE%"=="0" goto passed

echo.
echo Tests failed. Review the output above.
goto finish

:passed
echo.
echo All tests passed.

:finish
echo.
pause
exit /b %TEST_EXIT_CODE%

:missing_node
echo Node.js was not found. Install Node.js 18 or newer, then run this file again.
echo.
pause
exit /b 1
