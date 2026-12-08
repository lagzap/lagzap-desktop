//go:build windows

package main

import (
	"os/exec"
	"syscall"
	"time"

	"golang.org/x/sys/windows"
)

func waitForProcessExit(pid int, limit time.Duration) {
	handle, err := windows.OpenProcess(windows.SYNCHRONIZE, false, uint32(pid))
	if err != nil {
		return // already gone
	}
	defer windows.CloseHandle(handle)
	_, _ = windows.WaitForSingleObject(handle, uint32(limit.Milliseconds()))
}

// hideRestartConsole: the new LagZap opens no console window. Not HideWindow:
// Windows applies it to the new LagZap's first window too, which then opened
// minimized.
func hideRestartConsole(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{CreationFlags: windows.CREATE_NO_WINDOW}
}

var procAllowSetForegroundWindow = windows.NewLazySystemDLL("user32.dll").NewProc("AllowSetForegroundWindow")

// allowRestartForeground lets the new LagZap bring its window to the front:
// this one has the foreground now (the user clicked Restart), the new one
// would otherwise only flash on the taskbar.
func allowRestartForeground(pid int) {
	_, _, _ = procAllowSetForegroundWindow.Call(uintptr(pid))
}
