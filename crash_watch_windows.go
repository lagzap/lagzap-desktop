//go:build windows

package main

import (
	"fmt"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"syscall"
	"time"
	"unsafe"

	"github.com/lagzap/lagzap-desktop/constant"
	"golang.org/x/sys/windows"
)

// The crash watcher: a small copy of LagZap started beside it that waits for
// it to exit. When LagZap crashed (a Go panic or fatal error, or a Windows
// exception), not when it quit or was ended from Task Manager, it shows a
// native box: LagZap has crashed and reopens in 10 seconds, with Reopen now
// and Cancel. Release builds only: dev rebuilds kill the app on purpose.

const (
	crashWatchArg      = "--crash-watch="
	crashReopenAfter   = 10
	crashWatchTitle    = "LagZap"
	mbOKCancel         = 0x00000001
	mbIconError        = 0x00000010
	mbTopMost          = 0x00040000
	mbSetForeground    = 0x00010000
	idOK               = 1
	idCancel           = 2
	dlgStaticText      = 0xFFFF
	wmCommand          = 0x0111
	createNoWindow     = 0x08000000
	detachedProcess    = 0x00000008
	newProcessGroup    = 0x00000200
	goPanicExitCode    = 2
	ntExceptionBase    = 0xC0000000
	stillActive        = 259
	processSynchronize = 0x00100000
)

var (
	crashUser32       = windows.NewLazySystemDLL("user32.dll")
	procMessageBoxW   = crashUser32.NewProc("MessageBoxW")
	procFindWindowW   = crashUser32.NewProc("FindWindowW")
	procSetDlgItemTxt = crashUser32.NewProc("SetDlgItemTextW")
	procPostMessageW  = crashUser32.NewProc("PostMessageW")
)

// startCrashWatcher starts the watcher for this process (release builds,
// not in the updater's helper mode).
func startCrashWatcher() {
	if !constant.UpdaterEnabled() || os.Getenv("WAILS_UPDATER_HELPER") == "1" {
		return
	}
	self, err := os.Executable()
	if err != nil {
		return
	}
	cmd := exec.Command(self, crashWatchArg+strconv.Itoa(os.Getpid()))
	cmd.SysProcAttr = &syscall.SysProcAttr{
		HideWindow:    true,
		CreationFlags: createNoWindow | detachedProcess | newProcessGroup,
	}
	if err := cmd.Start(); err != nil {
		fmt.Printf("crash watcher: %v\n", err)
		return
	}
	_ = cmd.Process.Release()
}

// runCrashWatcher is main for a watcher (true when this run was one).
func runCrashWatcher(args []string) bool {
	var pid int
	for _, arg := range args {
		if value, ok := strings.CutPrefix(arg, crashWatchArg); ok {
			pid, _ = strconv.Atoi(value)
		}
	}
	if pid <= 0 {
		return false
	}
	code, ok := waitExitCode(pid)
	if !ok || !crashed(code) {
		return true
	}
	if askReopen() {
		reopen()
	}
	return true
}

// crashed: Go exits 2 on an uncaught panic or fatal error; Windows exceptions
// (access violation, stack overflow, ...) are NTSTATUS codes. A normal quit
// is 0 and Task Manager's End task is 1.
func crashed(code uint32) bool {
	return code == goPanicExitCode || code >= ntExceptionBase
}

func waitExitCode(pid int) (uint32, bool) {
	h, err := windows.OpenProcess(processSynchronize|windows.PROCESS_QUERY_LIMITED_INFORMATION, false, uint32(pid))
	if err != nil {
		return 0, false
	}
	defer windows.CloseHandle(h)
	if _, err := windows.WaitForSingleObject(h, windows.INFINITE); err != nil {
		return 0, false
	}
	var code uint32
	if err := windows.GetExitCodeProcess(h, &code); err != nil || code == stillActive {
		return 0, false
	}
	return code, true
}

func crashMessage(left int) string {
	return fmt.Sprintf("LagZap ran into a fatal error and has crashed.\n\nIt reopens in %d seconds.", left)
}

// askReopen shows the box and counts down; true to reopen (Reopen now, or
// the countdown ran out), false on Cancel.
func askReopen() bool {
	title, _ := windows.UTF16PtrFromString(crashWatchTitle)
	text, _ := windows.UTF16PtrFromString(crashMessage(crashReopenAfter))
	done := make(chan struct{})
	go countDown(title, done)
	ret, _, _ := procMessageBoxW.Call(0, uintptr(unsafe.Pointer(text)), uintptr(unsafe.Pointer(title)),
		mbOKCancel|mbIconError|mbTopMost|mbSetForeground)
	close(done)
	return ret == idOK
}

// countDown finds the box once it is up, names its buttons, updates the
// seconds left, and presses Reopen when they run out.
func countDown(title *uint16, done <-chan struct{}) {
	class, _ := windows.UTF16PtrFromString("#32770")
	var hwnd uintptr
	for i := 0; i < 50 && hwnd == 0; i++ {
		select {
		case <-done:
			return
		case <-time.After(20 * time.Millisecond):
		}
		hwnd, _, _ = procFindWindowW.Call(uintptr(unsafe.Pointer(class)), uintptr(unsafe.Pointer(title)))
	}
	if hwnd == 0 {
		return
	}
	setText := func(id int, s string) {
		p, _ := windows.UTF16PtrFromString(s)
		procSetDlgItemTxt.Call(hwnd, uintptr(id), uintptr(unsafe.Pointer(p)))
	}
	setText(idOK, "Reopen now")
	setText(idCancel, "Cancel")
	for left := crashReopenAfter; left > 0; left-- {
		setText(dlgStaticText, crashMessage(left))
		select {
		case <-done:
			return
		case <-time.After(time.Second):
		}
	}
	procPostMessageW.Call(hwnd, wmCommand, idOK, 0)
}

func reopen() {
	self, err := os.Executable()
	if err != nil {
		return
	}
	cmd := exec.Command(self)
	cmd.SysProcAttr = &syscall.SysProcAttr{CreationFlags: detachedProcess | newProcessGroup}
	if err := cmd.Start(); err == nil {
		_ = cmd.Process.Release()
	}
}
