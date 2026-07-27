!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "XiaoBenBen" '"$INSTDIR\xiaobenben.exe" --background'
  DetailPrint "Installing the XiaoBenBen Game Bar widget..."
  nsExec::ExecToStack 'powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "$INSTDIR\gamebar\install-gamebar.ps1"'
  Pop $0
  Pop $1
  StrCmp $0 "0" gamebar_install_done
    DetailPrint "Game Bar widget installation returned code $0. See %LOCALAPPDATA%\XiaoBenBen\gamebar-install.log."
  gamebar_install_done:
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "XiaoBenBen"
  DetailPrint "Removing the XiaoBenBen Game Bar widget..."
  nsExec::ExecToStack 'powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "$INSTDIR\gamebar\uninstall-gamebar.ps1"'
  Pop $0
  Pop $1
!macroend
