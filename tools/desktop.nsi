Unicode true
RequestExecutionLevel user
ManifestSupportedOS all
SetCompressor /SOLID lzma
!include "MUI2.nsh"
!include "x64.nsh"

Name "Postral · Local rehearsal"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\Postral Studio"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Postral Studio"
VIAddVersionKey "FileDescription" "Postral local rehearsal setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "AGPL-3.0-only · see LICENSE.txt"
!define MUI_ICON "..\native\icons\icon.ico"
!define MUI_UNICON "..\native\icons\icon.ico"
!define UNINSTALL "Software\Microsoft\Windows\CurrentVersion\Uninstall\PostralStudio"
!define WEBVIEW "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "..\LICENSE"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Arabic"

Function .onInit
  !insertmacro MUI_LANGDLL_DISPLAY
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "Postral needs 64-bit Windows." /SD IDOK
    Abort
  ${EndIf}
  ; Edge Update registers the machine runtime in the 32-bit registry view.
  SetRegView 32
  ReadRegStr $0 HKLM "${WEBVIEW}" "pv"
  ${If} $0 == ""
  ${OrIf} $0 == "0.0.0.0"
    ReadRegStr $0 HKCU "${WEBVIEW}" "pv"
  ${EndIf}
  ${If} $0 == ""
  ${OrIf} $0 == "0.0.0.0"
    MessageBox MB_ICONSTOP "Microsoft Edge WebView2 Runtime is required. Install the runtime, then run setup again." /SD IDOK
    Abort
  ${EndIf}
FunctionEnd

Section "Postral Studio"
  SetShellVarContext current
  SetRegView 64
  SetOutPath "$INSTDIR"
  File "/oname=postral-desktop.exe" "${EXE}"
  File "/oname=LICENSE.txt" "..\LICENSE"
  File "/oname=Studio-NOTICES.txt" "..\prototype\NOTICES.txt"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Postral Studio.lnk" "$INSTDIR\postral-desktop.exe"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayName" "Postral Studio (local rehearsal)"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayIcon" "$INSTDIR\postral-desktop.exe"
  WriteRegStr HKCU "${UNINSTALL}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNINSTALL}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  SetRegView 64
  ClearErrors
  Delete "$INSTDIR\postral-desktop.exe"
  IfErrors 0 +3
    MessageBox MB_ICONSTOP "Quit Postral from the system tray and retry." /SD IDOK
    Abort
  Delete "$SMPROGRAMS\Postral Studio.lnk"
  Delete "$INSTDIR\Studio-NOTICES.txt"
  Delete "$INSTDIR\LICENSE.txt"
  Delete "$INSTDIR\Uninstall.exe"
  DeleteRegKey HKCU "${UNINSTALL}"
  RMDir "$INSTDIR"
SectionEnd
