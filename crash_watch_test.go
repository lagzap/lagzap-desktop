//go:build windows

package main

import "testing"

func TestCrashedExitCodes(t *testing.T) {
	for code, want := range map[uint32]bool{
		0:          false, // quit
		1:          false, // Task Manager's End task
		2:          true,  // Go panic or fatal error
		0xC0000005: true,  // access violation
		0xC00000FD: true,  // stack overflow
	} {
		if got := crashed(code); got != want {
			t.Errorf("crashed(%#x) = %v, want %v", code, got, want)
		}
	}
}
