# SPDX-License-Identifier: MPL-2.0
param(
  [Parameter(Mandatory)][long]$OwnerHandle,
  [Parameter(Mandatory)][uint32]$OwnerProcessId,
  [Parameter(Mandatory)][string]$Selection
)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:AMBER_TEST_RUNNER -ne 'github-hosted' -or $env:RUNNER_OS -ne 'Windows') {
  throw 'A disposable hosted Windows desktop is required'
}
$stage = 'load UI Automation assemblies'
try {
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
  $stage = 'compile window lookup'
  Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class AmberFilePicker {
    private delegate bool Callback(IntPtr window, IntPtr value);
    [DllImport("user32.dll")] private static extern bool EnumWindows(Callback cb, IntPtr value);
    [DllImport("user32.dll")] private static extern bool EnumChildWindows(IntPtr parent, Callback cb, IntPtr value);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("user32.dll")] private static extern IntPtr GetAncestor(IntPtr window, uint flags);
    [DllImport("user32.dll")] private static extern IntPtr GetParent(IntPtr window);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] private static extern bool IsWindowEnabled(IntPtr window);
    [DllImport("user32.dll")] private static extern bool IsChild(IntPtr parent, IntPtr child);
    [DllImport("user32.dll")] private static extern int GetDlgCtrlID(IntPtr window);
    [DllImport("user32.dll")] private static extern IntPtr GetDlgItem(IntPtr parent, int id);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] private static extern int GetClassName(IntPtr window, StringBuilder value, int capacity);
    [DllImport("user32.dll", EntryPoint="SendMessageTimeoutW", CharSet=CharSet.Unicode)]
    private static extern IntPtr SetText(IntPtr window, uint msg, UIntPtr size, string value, uint flags, uint timeout, out UIntPtr result);
    [DllImport("user32.dll", EntryPoint="SendMessageTimeoutW", CharSet=CharSet.Unicode)]
    private static extern IntPtr GetText(IntPtr window, uint msg, UIntPtr size, StringBuilder value, uint flags, uint timeout, out UIntPtr result);
    [DllImport("user32.dll")] private static extern bool PostMessage(IntPtr window, uint msg, IntPtr command, IntPtr control);

    public static uint ProcessId(IntPtr window) {
        uint pid;
        GetWindowThreadProcessId(window, out pid);
        return pid;
    }

    private static string ClassName(IntPtr window) {
        var name = new StringBuilder(64);
        GetClassName(window, name, name.Capacity);
        return name.ToString();
    }

    public static bool IsOwnedDialog(IntPtr dialog, IntPtr owner, uint pid) {
        return dialog != owner && ProcessId(dialog) == pid && GetAncestor(dialog, 3) == owner
            && IsWindowVisible(dialog) && ClassName(dialog) == "#32770";
    }

    public static IntPtr[] VisibleDialogs(IntPtr owner, uint pid) {
        var dialogs = new List<IntPtr>();
        EnumWindows((window, unused) => {
            if (IsOwnedDialog(window, owner, pid)) dialogs.Add(window);
            return true;
        }, IntPtr.Zero);
        return dialogs.ToArray();
    }

    private static bool IsFileNameEdit(IntPtr window, IntPtr dialog, uint pid) {
        if (ProcessId(window) != pid || !IsChild(dialog, window) || !IsWindowVisible(window)
            || !IsWindowEnabled(window) || ClassName(window) != "Edit") return false;
        for (IntPtr parent = GetParent(window); parent != IntPtr.Zero && parent != dialog; parent = GetParent(parent)) {
            string type = ClassName(parent);
            // Common Item Dialog's file-name combo (cmb13 in dlgs.h).
            if (GetDlgCtrlID(parent) == 1148 && (type == "ComboBox" || type == "ComboBoxEx32")) return true;
        }
        return false;
    }

    public static IntPtr[] FileNameEdits(IntPtr dialog, uint pid) {
        var edits = new List<IntPtr>();
        EnumChildWindows(dialog, (window, unused) => {
            if (IsFileNameEdit(window, dialog, pid)) edits.Add(window);
            return true;
        }, IntPtr.Zero);
        return edits.ToArray();
    }

    public static bool SetFileName(IntPtr edit, IntPtr dialog, uint pid, string path) {
        if (!IsFileNameEdit(edit, dialog, pid)) return false;
        UIntPtr result;
        if (SetText(edit, 0x000C, UIntPtr.Zero, path, 0x0002, 2500, out result) == IntPtr.Zero || result == UIntPtr.Zero) return false;
        var readback = new StringBuilder(path.Length + 2);
        return GetText(edit, 0x000D, (UIntPtr)readback.Capacity, readback, 0x0002, 2500, out result) != IntPtr.Zero
            && string.Equals(path, readback.ToString(), StringComparison.Ordinal);
    }

    public static IntPtr OpenButton(IntPtr dialog, uint pid) {
        IntPtr button = GetDlgItem(dialog, 1);
        return button != IntPtr.Zero && GetParent(button) == dialog && ProcessId(button) == pid &&
            ClassName(button) == "Button" && IsWindowVisible(button) ? button : IntPtr.Zero;
    }

    public static bool ConfirmOpen(IntPtr dialog, IntPtr owner, uint pid, IntPtr button) {
        return IsOwnedDialog(dialog, owner, pid) && button == OpenButton(dialog, pid) &&
            button != IntPtr.Zero && IsWindowEnabled(button) &&
            PostMessage(dialog, 0x0111, (IntPtr)1, button);
    }
}
"@
  $stage = 'check native window process'
  $owner = [IntPtr]::new($OwnerHandle)
  if ([AmberFilePicker]::ProcessId($owner) -ne $OwnerProcessId) { throw 'Owner process mismatch' }
  $stage = 'check desktop session'
  if ((Get-Process -Id $OwnerProcessId).SessionId -ne (Get-Process -Id $PID).SessionId) { throw 'Picker session mismatch' }

  $stage = 'find owned modal dialog'
  $dialogHandle = [IntPtr]::Zero
  for ($i=0; $i -lt 45; $i++) {
    $dialogs = [AmberFilePicker]::VisibleDialogs($owner,$OwnerProcessId)
    if ($dialogs.Length -gt 1) { throw 'Ambiguous owned file dialogs' }
    if ($dialogs.Length -eq 1) { $dialogHandle = $dialogs[0]; break }
    Start-Sleep -Milliseconds 200
  }
  if ($dialogHandle -eq [IntPtr]::Zero) { throw 'Owned file dialog missing' }
  Write-Output 'NATIVE_PICKER_OWNED_DIALOG_OK'

  $stage = 'identify file name and Open controls'
  $dialog = [Windows.Automation.AutomationElement]::FromHandle($dialogHandle)
  $uia = [Windows.Automation.AutomationElement]
  $scope = [Windows.Automation.TreeScope]::Descendants
  $editType = [Windows.Automation.PropertyCondition]::new($uia::ControlTypeProperty,[Windows.Automation.ControlType]::Edit)
  $nativeEdits = [AmberFilePicker]::FileNameEdits($dialogHandle,$OwnerProcessId)
  $openHandle = [AmberFilePicker]::OpenButton($dialogHandle,$OwnerProcessId)
  if ($nativeEdits.Length -gt 1) { throw 'Ambiguous native file-name edits' }
  if ($openHandle -eq [IntPtr]::Zero) { throw 'Owned Open button is not identifiable' }
  $edit = $null
  if ($nativeEdits.Length -eq 1) {
    $edit = $uia::FromHandle($nativeEdits[0])
  } elseif ($dialog) {
    $hostId = [Windows.Automation.PropertyCondition]::new($uia::AutomationIdProperty,'FileNameControlHost')
    $hosts = $dialog.FindAll($scope,$hostId)
    if ($hosts.Count -eq 1) {
      $controls = $hosts[0].FindAll($scope,$editType)
      if ($controls.Count -eq 1) { $edit = $controls[0] }
    }
    if (!$edit) {
      $labeled = @($dialog.FindAll($scope,$editType) | Where-Object {
        $_.Current.ProcessId -eq $OwnerProcessId -and
          ($_.Current.Name -match '^File name:?$' -or ($_.Current.LabeledBy -and $_.Current.LabeledBy.Current.Name -match '^File name:?$'))
      })
      if ($labeled.Count -eq 1) { $edit = $labeled[0] }
    }
  }

  if (!$edit -and $nativeEdits.Length -ne 1) { throw 'File-name edit identity could not be proved' }
  if (![AmberFilePicker]::IsOwnedDialog($dialogHandle,$owner,$OwnerProcessId)) { throw 'Owned dialog changed' }
  $stage = 'set and read back identified file name'
  $pattern = $null
  if ($edit -and $edit.Current.ProcessId -eq $OwnerProcessId -and
      $edit.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern,[ref]$pattern) -and !$pattern.Current.IsReadOnly) {
    ([Windows.Automation.ValuePattern]$pattern).SetValue($Selection)
    if ($pattern.Current.Value -cne $Selection) { throw 'UIA file path readback mismatch' }
    Write-Output 'NATIVE_PICKER_VALUE_READBACK_OK'
  } elseif ($nativeEdits.Length -eq 1 -and [AmberFilePicker]::SetFileName($nativeEdits[0],$dialogHandle,$OwnerProcessId,$Selection)) {
    Write-Output 'NATIVE_PICKER_NATIVE_READBACK_OK'
  } else {
    throw 'No direct verified value operation for the file-name edit'
  }
  $stage = 'invoke Open on owned dialog'
  if (![AmberFilePicker]::ConfirmOpen($dialogHandle,$owner,$OwnerProcessId,$openHandle)) { throw 'Owned Open action failed' }
  Write-Output 'NATIVE_PICKER_INVOKED_OPEN'
} catch {
  Write-Output ('NATIVE_PICKER_STOPPED ' + $stage + ' ' + $_.Exception.GetType().Name)
  exit 1
}
