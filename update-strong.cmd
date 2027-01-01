@echo off
rem Builds your own Clearslip with Strong mode, an experiment (docs\YOUTUBE.md). It is off until you switch it on in the side
rem panel. To go back to the ordinary Clearslip, double-click update.cmd.
(goto) 2>nul & call "%~dp0update.cmd" strong
