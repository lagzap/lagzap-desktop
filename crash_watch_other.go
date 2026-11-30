//go:build !windows

package main

func startCrashWatcher() {}

func runCrashWatcher([]string) bool { return false }
