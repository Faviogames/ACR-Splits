#ifndef AppVersion
  #define AppVersion "0.8.8"
#endif
#ifndef PayloadDir
  #error PayloadDir is required
#endif
#ifndef OutputDir
  #error OutputDir is required
#endif
[Setup]
AppId=Faviogames.ACRSplits
AppName=ACR LAPS ONLINE
AppVersion={#AppVersion}
AppPublisher=Faviogames
AppPublisherURL=https://acrsplits.online/
DefaultDirName={localappdata}\ACRSplits
DefaultGroupName=ACR LAPS ONLINE
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir={#OutputDir}
OutputBaseFilename=ACR-Splits-Setup
SetupIconFile={#PayloadDir}\records\ui\assets\app.ico
UninstallDisplayIcon={app}\versions\{#AppVersion}\ACR LAPS ONLINE.exe
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
DisableProgramGroupPage=yes
AllowNoIcons=yes
UsePreviousAppDir=no
AppMutex=Local\ACR_MOD_RECORDS_DESKTOP
SetupMutex=Local\ACR_SPLITS_LIGHT_SETUP
CloseApplications=no
RestartApplications=no
CreateUninstallRegKey=NotTest
[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"
[Files]
Source: "{#PayloadDir}\*"; DestDir: "{app}\versions\{#AppVersion}"; Flags: ignoreversion recursesubdirs createallsubdirs
[Run]
Filename: "{app}\versions\{#AppVersion}\ACR LAPS ONLINE.exe"; Description: "Open ACR LAPS ONLINE"; Flags: postinstall nowait skipifsilent; Check: CanLaunch
Filename: "{app}\versions\{#AppVersion}\ACR LAPS ONLINE.exe"; Flags: nowait; Check: RestartRequested
[Code]
var InstallCommitted: Boolean;
function NotTest: Boolean;
begin
  Result := ExpandConstant('{param:TESTINSTALL|0}') <> '1';
end;
function ShortcutFolder: String;
begin
  if NotTest then Result := ExpandConstant('{userprograms}')
  else Result := ExpandConstant('{app}\test-shortcuts');
end;
function CanLaunch: Boolean;
begin
  Result := NotTest and InstallCommitted;
end;
function RestartRequested: Boolean;
begin
  Result := CanLaunch and WizardSilent and (ExpandConstant('{param:RESTARTAPP|0}') = '1');
end;
function OpenProcess(Access: LongWord; Inherit: Boolean; Id: LongWord): THandle;
  external 'OpenProcess@kernel32.dll stdcall';
function WaitForSingleObject(Handle: THandle; Milliseconds: LongWord): LongWord;
  external 'WaitForSingleObject@kernel32.dll stdcall';
function CloseHandle(Handle: THandle): Boolean;
  external 'CloseHandle@kernel32.dll stdcall';
function MoveFileEx(Existing, Destination: String; Flags: LongWord): Boolean;
  external 'MoveFileExW@kernel32.dll stdcall';
function InitializeSetup: Boolean;
var I, Id: Integer; Handle: THandle;
begin
  Result := True;
  for I := 1 to ParamCount - 1 do
    if ParamStr(I) = '--replace' then begin
      Id := StrToIntDef(ParamStr(I + 1), 0);
      if Id <= 0 then begin Result := False; Exit; end;
      Handle := OpenProcess($00100000, False, Id);
      if Handle <> 0 then begin
        Result := WaitForSingleObject(Handle, 30000) = 0;
        CloseHandle(Handle);
        if not Result then Exit;
      end;
    end;
end;
function PrepareToInstall(var NeedsRestart: Boolean): String;
var Current: AnsiString; Installed: String; ExistingVersion, NewVersion: Int64;
begin
  Result := '';
  if LoadStringFromFile(ExpandConstant('{app}\current.txt'), Current) then begin
    Installed := Trim(String(Current));
    if not StrToVersion(Installed, ExistingVersion) then begin
      Result := 'The existing version marker is invalid. No files were changed.'; Exit;
    end;
    StrToVersion('{#AppVersion}', NewVersion);
    if ComparePackedVersion(ExistingVersion, NewVersion) > 0 then
      Result := 'A newer version is already installed. Downgrade was not performed.';
  end;
end;
procedure PublishShortcuts;
var Folder, Target, Link: String; Names: TArrayOfString; I: Integer;
begin
  Folder := ShortcutFolder; ForceDirectories(Folder);
  Target := ExpandConstant('{app}\versions\{#AppVersion}\ACR LAPS ONLINE.exe');
  Names := ['ACR LAPS ONLINE.lnk', 'ACR Splits.lnk', 'ACR MOD RECORDS.lnk'];
  for I := 0 to GetArrayLength(Names) - 1 do begin
    Link := Folder + '\' + Names[I];
    if (I = 0) or FileExists(Link) then
      CreateShellLink(Link, 'ACR LAPS ONLINE', Target, '', ExtractFileDir(Target), Target, 0, SW_SHOWNORMAL);
  end;
end;
function GetCustomSetupExitCode: Integer;
begin
  if InstallCommitted then Result := 0 else Result := 8;
end;
procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then begin
    if not SaveStringToFile(ExpandConstant('{app}\current.txt.new'), '{#AppVersion}', False) then
      RaiseException('Could not save the installed version.');
    if not MoveFileEx(ExpandConstant('{app}\current.txt.new'), ExpandConstant('{app}\current.txt'), 9) then
      RaiseException('Could not publish the installed version.');
    DeleteFile(ExpandConstant('{app}\current.txt.new'));
    PublishShortcuts;
    InstallCommitted := True;
  end;
end;
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var Current: AnsiString; Shell, Shortcut: Variant; Names: TArrayOfString; I: Integer; Link, Target: String;
begin
  if CurUninstallStep = usPostUninstall then begin
    if LoadStringFromFile(ExpandConstant('{app}\current.txt'), Current) then
      if Trim(String(Current)) = '{#AppVersion}' then DeleteFile(ExpandConstant('{app}\current.txt'));
    Names := ['ACR LAPS ONLINE.lnk', 'ACR Splits.lnk', 'ACR MOD RECORDS.lnk'];
    Target := ExpandConstant('{app}\versions\{#AppVersion}\ACR LAPS ONLINE.exe');
    Shell := CreateOleObject('WScript.Shell');
    for I := 0 to GetArrayLength(Names) - 1 do begin
      Link := ShortcutFolder + '\' + Names[I];
      if FileExists(Link) then begin
        Shortcut := Shell.CreateShortcut(Link);
        if CompareText(String(Shortcut.TargetPath), Target) = 0 then DeleteFile(Link);
      end;
    end;
  end;
end;
