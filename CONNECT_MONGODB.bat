@echo off
setlocal
cd /d "%~dp0"
echo SONAR - MongoDB Atlas
echo Stop the old SONAR server first. The URL will be saved privately in server\.env after a successful connection.
set "SONAR_SETUP=1"
call START.bat
