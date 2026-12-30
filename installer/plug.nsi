; Makes Plug-Browser-Setup.exe:  makensis -DVERSION=<x.y.z> -DFROM=<build/setup> -DENGINE=<electron version> -DSUM=<sha256 of its zip> -DOUT=<file> plug.nsi
Unicode true
Target amd64-unicode
!include MUI2.nsh
!include FileFunc.nsh
!include WinVer.nsh
ShowInstDetails show
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\PlugBrowser"
!define NOTES "Software\Classes\AppUserModelId\MikesModdingWorkshop.PlugBrowser"
Name "Plug Browser"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\Plug Browser"
InstallDirRegKey HKCU "${KEY}" InstallLocation
RequestExecutionLevel user   ; just for this person, so Windows does not ask for an administrator
SetCompressor /SOLID lzma
ManifestDPIAware true
BrandingText "Plug Browser ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey ProductName "Plug Browser"
VIAddVersionKey FileDescription "Plug Browser setup"
VIAddVersionKey FileVersion "${VERSION}"
VIAddVersionKey LegalCopyright "Mike's Modding Workshop"
!define MUI_ICON ../src/ui/plug.ico
!define MUI_UNICON ../src/ui/plug.ico
!define MUI_WELCOMEFINISHPAGE_BITMAP side.bmp
!define MUI_WELCOMEPAGE_TITLE "Install Plug Browser"
!define MUI_WELCOMEPAGE_TEXT "This puts Plug Browser on your PC, with an icon on your desktop. It gets the newest Chromium (about 160 MB) while it installs, so keep the internet on.$\r$\n$\r$\nPress Install to start."
!define MUI_FINISHPAGE_TITLE "Plug Browser is installed"
!define MUI_FINISHPAGE_TEXT "Open it, and it shows you how to plug in the AI you use."
!define MUI_FINISHPAGE_RUN "$INSTDIR\Plug Browser.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open Plug Browser now"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!define MUI_UNCONFIRMPAGE_TEXT_TOP "This removes Plug Browser from your PC and unplugs it from your AI apps. Your bookmarks and history are kept, so they are there if you install it again."
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE English

Var Update   ; 1 when Plug Browser itself started this setup, with /S /UPDATE

Function .onInit
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_ICONSTOP "Plug Browser needs Windows 10 or 11." /SD IDOK
    Quit
  ${EndIf}
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/UPDATE" $1
  IfErrors +2
  StrCpy $Update 1
FunctionEnd

; A program that is running can't be replaced, so the open one is asked to close first.
!macro CLOSED un
Function ${un}Closed
  ClearErrors
  FileOpen $2 "$INSTDIR\engine\current" r
  IfErrors done
  FileRead $2 $3
  FileClose $2
  StrCpy $4 "$INSTDIR\engine\$3\Plug Browser.exe"
  IfFileExists "$4" 0 done
  StrCpy $1 0
  again:
  ClearErrors
  FileOpen $0 "$4" a
  IfErrors 0 free
  StrCmp $1 0 0 +2
  Exec '"$4" --quit'
  IntOp $1 $1 + 1
  IntCmp $1 40 late 0 late
  Sleep 500
  Goto again
  late:
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Plug Browser is still open. Close it, then press Retry." /SD IDCANCEL IDRETRY retry
  SetErrorLevel 2
  Quit
  retry:
  StrCpy $1 1
  Goto again
  free:
  FileClose $0
  done:
FunctionEnd
!macroend
!insertmacro CLOSED ""
!insertmacro CLOSED "un."

Section
  Call Closed
  ; an AI app may be using the helper right now: a running one can be renamed, just not replaced
  Delete "$INSTDIR\plug-mcp.old"
  Rename "$INSTDIR\plug-mcp.exe" "$INSTDIR\plug-mcp.old"
  Delete "$INSTDIR\plug-mcp.old"
  SetOutPath "$INSTDIR"
  File /r "${FROM}\*.*"
  DetailPrint "Getting Chromium. This takes a minute or two."
  nsExec::ExecToLog '"$INSTDIR\get-chromium.exe" ${ENGINE} ${SUM} $Update'
  Pop $0
  Delete "$INSTDIR\get-chromium.exe"
  Delete "$INSTDIR\app.asar"
  Delete "$INSTDIR\plug.ico"
  StrCmp $0 0 got
  MessageBox MB_ICONEXCLAMATION "Chromium didn't arrive, so Plug Browser isn't installed yet. Check the internet is on, then run this setup again." /SD IDOK
  StrCmp $Update 1 0 +2
  Exec '"$INSTDIR\Plug Browser.exe"'   ; the one that was there still works
  SetErrorLevel 2
  Abort "Chromium didn't arrive. Run this setup again."
  got:
  CopyFiles /SILENT "$INSTDIR\Plug Browser.exe" "$INSTDIR\engine\Plug Browser.exe"   ; the Start menu entry is pointed here the first time a notification shows
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  StrCmp $Update 1 +3   ; icons the person took away stay away
  CreateShortcut "$DESKTOP\Plug Browser.lnk" "$INSTDIR\Plug Browser.exe"
  CreateShortcut "$SMPROGRAMS\Plug Browser.lnk" "$INSTDIR\Plug Browser.exe"
  ; the name and picture Windows puts on its notifications
  WriteRegExpandStr HKCU "${NOTES}" DisplayName "Plug Browser"
  WriteRegExpandStr HKCU "${NOTES}" IconUri "$INSTDIR\plug.png"
  WriteRegStr HKCU "${KEY}" DisplayName "Plug Browser"
  WriteRegStr HKCU "${KEY}" DisplayVersion "${VERSION}"
  WriteRegStr HKCU "${KEY}" Publisher "Mike's Modding Workshop"
  WriteRegStr HKCU "${KEY}" DisplayIcon "$INSTDIR\Plug Browser.exe"
  WriteRegStr HKCU "${KEY}" InstallLocation "$INSTDIR"
  WriteRegStr HKCU "${KEY}" UninstallString '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${KEY}" QuietUninstallString '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${KEY}" NoModify 1
  WriteRegDWORD HKCU "${KEY}" NoRepair 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${KEY}" EstimatedSize $0
  StrCmp $Update 1 0 +2
  Exec '"$INSTDIR\Plug Browser.exe"'
SectionEnd

Section Uninstall
  Call un.Closed
  IfFileExists "$4" 0 +2
  ExecWait '"$4" --unplug'
  Delete "$DESKTOP\Plug Browser.lnk"
  Delete "$SMPROGRAMS\Plug Browser.lnk"
  StrCpy $1 0   ; Chromium's helpers can hold a file for a few seconds after the window has closed
  clear:
  RMDir /r "$INSTDIR\engine"
  IfFileExists "$INSTDIR\engine\*.*" 0 cleared
  IntOp $1 $1 + 1
  IntCmp $1 20 cleared 0 cleared
  Sleep 500
  Goto clear
  cleared:
  Delete "$INSTDIR\plug-mcp.old"
  Rename "$INSTDIR\plug-mcp.exe" "$INSTDIR\plug-mcp.old"
  Delete /REBOOTOK "$INSTDIR\plug-mcp.old"
  Delete "$INSTDIR\Plug Browser.exe"
  Delete "$INSTDIR\Uninstall.exe"
  Delete "$INSTDIR\plug.png"
  Delete "$INSTDIR\plug-desk.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${KEY}"
  DeleteRegKey HKCU "${NOTES}"
  DeleteRegKey HKCU "Software\Classes\CLSID\{6C0B7B6E-5E0F-4B52-9D0B-3C7A51E2F8A4}"
SectionEnd
