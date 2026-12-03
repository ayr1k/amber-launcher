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
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("user32.dll")] private static extern IntPtr GetAncestor(IntPtr window, uint flags);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] private static extern int GetClassName(IntPtr window, StringBuilder value, int capacity);

    public static uint ProcessId(IntPtr window) {
        uint pid;
        GetWindowThreadProcessId(window, out pid);
        return pid;
    }

    public static IntPtr[] VisibleDialogs(IntPtr owner, uint pid) {
        var dialogs = new List<IntPtr>();
        EnumWindows((window, unused) => {
            if (ProcessId(window) == pid && window != owner && GetAncestor(window, 3) == owner && IsWindowVisible(window)) {
                var name = new StringBuilder(64);
                GetClassName(window, name, name.Capacity);
                if (name.ToString() == "#32770") dialogs.Add(window);
            }
            return true;
        }, IntPtr.Zero);
        return dialogs.ToArray();
    }
}
"@
  $stage = 'check native window process'
  $owner = [IntPtr]::new($OwnerHandle)
  if ([AmberFilePicker]::ProcessId($owner) -ne $OwnerProcessId) { throw 'Owner process mismatch' }
  $stage = 'check desktop session'
  if ((Get-Process -Id $OwnerProcessId).SessionId -ne (Get-Process -Id $PID).SessionId) { throw 'Picker session mismatch' }
  $stage = 'find owned modal dialog'
  $dialog = $null
  for ($i = 0; $i -lt 45; $i++) {
    $dialogs = [AmberFilePicker]::VisibleDialogs($owner, $OwnerProcessId)
    if ($dialogs.Length -gt 1) { throw 'Ambiguous owned file dialogs' }
    if ($dialogs.Length -eq 1) {
      $dialog = [Windows.Automation.AutomationElement]::FromHandle($dialogs[0])
      if ($dialog) { break }
    }
    Start-Sleep -Milliseconds 200
  }
  if (!$dialog) { throw 'An owned file dialog was not accessible' }
  $dialogHandle = $dialogs[0]
  Write-Output 'NATIVE_PICKER_OWNED_DIALOG_OK'
  $stage = 'locate file name edit'
  $uia = [Windows.Automation.AutomationElement]
  $scope = [Windows.Automation.TreeScope]::Descendants
  $editType = [Windows.Automation.PropertyCondition]::new($uia::ControlTypeProperty,[Windows.Automation.ControlType]::Edit)
  $edit = $null
  foreach ($hostId in @('FileNameControlHost','1148','1001')) {
    $condition = [Windows.Automation.PropertyCondition]::new($uia::AutomationIdProperty,$hostId)
    $element = $dialog.FindFirst($scope,$condition)
    if (!$element) { continue }
    $edit = if ($element.Current.ControlType -eq [Windows.Automation.ControlType]::Edit) { $element } else { $element.FindFirst($scope,$editType) }
    if ($edit) { break }
  }
  if (!$edit) {
    $stage = 'focus file name on owned dialog'
    if ([AmberFilePicker]::GetForegroundWindow() -ne $dialogHandle) {
      [void][AmberFilePicker]::SetForegroundWindow($dialogHandle)
    }
    if ([AmberFilePicker]::GetForegroundWindow() -ne $dialogHandle) { throw 'The owned dialog was not in the foreground' }
    Add-Type -AssemblyName System.Windows.Forms
    [Windows.Forms.SendKeys]::SendWait('%n')
    $walker = [Windows.Automation.TreeWalker]::RawViewWalker
    if ([AmberFilePicker]::GetForegroundWindow() -ne $dialogHandle) { throw 'The dialog lost focus' }
    $field = $uia::FocusedElement
    $candidate = $field
    for ($depth=0; $candidate -and $depth -lt 8; $depth++) {
      if ($candidate.Equals($dialog)) {
        if ($field.Current.ProcessId -eq $OwnerProcessId -and
            $field.Current.ControlType -in @([Windows.Automation.ControlType]::Edit,[Windows.Automation.ControlType]::ComboBox)) {
          $edit = $field
        }
        break
      }
      $candidate = $walker.GetParent($candidate)
    }
  }
  if (!$edit) { throw 'File name edit missing' }
  $stage = 'set file name'
  $value = [Windows.Automation.ValuePattern]$edit.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern)
  $value.SetValue($Selection)
  $stage = 'invoke Open'
  $condition = [Windows.Automation.PropertyCondition]::new($uia::AutomationIdProperty,'1')
  $open = $dialog.FindFirst($scope,$condition)
  if (!$open) {
    $byName = [Windows.Automation.PropertyCondition]::new($uia::NameProperty,'Open')
    $isButton = [Windows.Automation.PropertyCondition]::new($uia::ControlTypeProperty,[Windows.Automation.ControlType]::Button)
    $open = $dialog.FindFirst($scope,[Windows.Automation.AndCondition]::new($byName,$isButton))
  }
  if (!$open -or !$open.Current.IsEnabled) { throw 'Open action not ready' }
  $invoke = [Windows.Automation.InvokePattern]$open.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern)
  $invoke.Invoke()
  Write-Output 'NATIVE_PICKER_INVOKED_OPEN'
} catch {
  Write-Output ('NATIVE_PICKER_STOPPED ' + $stage + ' ' + $_.Exception.GetType().Name)
  exit 1
}
