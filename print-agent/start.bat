@echo off
cd /d "%~dp0"
:loop
node agent.mjs
echo Agent stopped. Restarting in 10 seconds... (close this window to quit)
timeout /t 10 >nul
goto loop
